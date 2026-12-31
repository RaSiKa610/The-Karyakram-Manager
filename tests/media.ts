import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { encode } from '../lib/coverUpload';
import { checkEnvironment } from '../lib/environment';
import { MB, QuotaError, usage } from '../lib/media/quota';
import { activate, purge, retire, stageImage, stageOriginal, sweep } from '../lib/media/assets';
import { processMedia } from '../lib/media/process';
import { entries, manifest, readObject, removeObjects, putVerified, describeParts } from '../lib/media/store';

const url = new URL(process.env.DATABASE_URL!);
assert.equal(url.host, '127.0.0.1:55490');
assert.match(url.pathname, /^\/verify_[a-f0-9]{32}$/);
assert.equal(process.env.APP_ENV, 'testing');
const db = new PrismaClient();
const owner = { organizationId: 'one', eventId: 'event', ownerId: 'actor' };
async function run() {
  await checkEnvironment(db);
  process.env.APP_ENV = 'staging';
  await assert.rejects(checkEnvironment(db), /another environment/);
  process.env.APP_ENV = 'production';
  await assert.rejects(checkEnvironment(db), /private S3/);
  process.env.APP_ENV = 'testing';
  console.log('PASS environment binding and production guard');
  const setCap = (type: string, value: number) => {
    process.env['MEDIA_' + type + '_MB'] = String(value / MB);
  };
  setCap('GLOBAL', 1000);
  setCap('ORGANIZATION', 1000);
  setCap('EVENT', 1000);
  const first = await stageOriginal(db, owner, 'document', Buffer.alloc(750));
  assert.equal((await usage(db, owner)).warning, true);
  const race = await Promise.allSettled(
    ['a', 'b'].map((org) =>
      stageOriginal(db, { ...owner, organizationId: org, eventId: org }, 'document', Buffer.alloc(150)),
    ),
  );
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1);
  assert.ok(race.some((x) => x.status === 'rejected' && x.reason instanceof QuotaError));
  assert.equal((await usage(db, owner)).blocked, true);
  await db.$transaction((tx) => activate(tx, first, owner, 'document'));
  await db.$transaction((tx) => retire(tx, first));
  assert.equal((await usage(db, owner)).used, 900);
  assert.equal(await purge(db, first), false);
  setCap('GLOBAL', 10 * MB);
  setCap('ORGANIZATION', 800);
  setCap('EVENT', 760);
  await assert.rejects(stageOriginal(db, owner, 'document', Buffer.alloc(11)), QuotaError);
  await assert.rejects(
    stageOriginal(db, { ...owner, eventId: 'other' }, 'document', Buffer.alloc(51)),
    QuotaError,
  );
  await db.mediaAsset.updateMany({ data: { deleteAt: new Date(0) } });
  await sweep(db);
  assert.equal((await usage(db, owner)).used, 0);
  console.log('PASS concurrent global cutoff, retention, organization and event limits, abandoned uploads');
  setCap('EVENT', 15 * MB);
  setCap('ORGANIZATION', 50 * MB);
  const png = await sharp({ create: { width: 2800, height: 1400, channels: 3, background: '#a03033' } })
    .png()
    .toBuffer();
  const pic = await encode(new File([new Uint8Array(png)], 'event.png', { type: 'image/png' }));
  await stageImage(db, owner, 'cover', pic);
  await db.$transaction((tx) => activate(tx, pic.id, owner, 'cover'));
  const where = { id: pic.id };
  const original = manifest.parse((await db.mediaAsset.findUniqueOrThrow({ where })).files);
  await removeObjects(pic.id, { master: original.master });
  await processMedia(db);
  const job = { dedupeKey: 'media:' + pic.id };
  const failed = await db.outboxJob.findUniqueOrThrow({ where: job });
  assert.equal(failed.attempts, 1);
  assert.ok(!failed.failedAt && !failed.completedAt);
  await putVerified(pic.id, { master: pic.image });
  await db.outboxJob.update({ where: job, data: { runAt: new Date(0) } });
  await processMedia(db);
  const ready = await db.mediaAsset.findUniqueOrThrow({ where });
  assert.equal(ready.state, 'ready');
  const files = manifest.parse(ready.files);
  const sizes = { master: 2560, thumb: 480, mobile: 960, desktop: 1920 } as const;
  assert.equal(entries(files).length, 4);
  let bytes = 0;
  for (const [size] of entries(files)) {
    assert.ok(size !== 'original');
    const data = await readObject(pic.id, size, files);
    bytes += data.length;
    assert.equal((await sharp(data).metadata()).width, sizes[size]);
  }
  assert.equal(ready.bytes, bytes);
  const id = randomUUID();
  await db.mediaAsset.create({
    data: {
      id,
      ...owner,
      kind: 'cover',
      state: 'legacy',
      files: {},
      bytes: pic.image.length + pic.thumbnail.length,
      legacy: { create: { image: pic.image, thumbnail: pic.thumbnail } },
    },
  });
  await db.outboxJob.create({ data: { kind: 'media.optimize', dedupeKey: 'media:' + id, payload: { id } } });
  await processMedia(db);
  assert.equal(await db.legacyCover.count(), 0);
  const migrated = await db.mediaAsset.findUniqueOrThrow({ where: { id } });
  assert.deepEqual(await readObject(id, 'master', manifest.parse(migrated.files)), pic.image);
  await db.mediaAsset.updateMany({ data: { deleteAt: new Date(0) } });
  await sweep(db);
  assert.equal(await db.mediaAsset.count(), 0);
  console.log('PASS image retry, verified legacy migration, sizes, quota accounting and cleanup');

  // Exercise signed requests against a memory-only provider. No external access.
  const saved = globalThis.fetch;
  const objects = new Map<string, Uint8Array>();
  Object.assign(process.env, {
    MEDIA_DRIVER: 's3',
    MEDIA_BUCKET_URL: 'https://store.invalid/demo',
    MEDIA_ACCESS_KEY: 'sample',
    MEDIA_SECRET_KEY: 'sample',
    MEDIA_REGION: 'auto',
  });
  globalThis.fetch = async (input) => {
    assert.ok(input instanceof Request);
    assert.ok(input.headers.has('authorization'));
    assert.ok(input.url.startsWith('https://store.invalid/demo/testing/'));
    if (input.method === 'PUT') objects.set(input.url, new Uint8Array(await input.arrayBuffer()));
    if (input.method === 'DELETE') objects.delete(input.url);
    return new Response(input.method === 'GET' ? new Uint8Array(objects.get(input.url)!) : null);
  };
  try {
    const parts = { original: Buffer.from('private') };
    await putVerified(id, parts);
    assert.equal(objects.size, 1);
    await removeObjects(id, describeParts(parts));
    assert.equal(objects.size, 0);
  } finally {
    globalThis.fetch = saved;
  }
  console.log('PASS signed object requests against mock storage');
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
