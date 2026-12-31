import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync, appendFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { layout, migrations, scratch, version } from '../scripts/database.mjs';
import { backup, due, expired, list, recover, scheduled } from '../scripts/backups.mjs';
import { migrate } from '../scripts/prepare-local.mjs';

async function fixture(ctx, run) {
  await scratch(ctx, async (db) => {
    const root = mkdtempSync(join(ctx.root, 'trial-'));
    try {
      await run({ ...ctx, db, root });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

export async function checkReliability(ctx) {
  assert.equal(ctx.options.port, 55490);
  await fixture(ctx, async (sample) => {
    const { db } = sample;
    await db.query(migrations[0].sql);
    await db.query(`INSERT INTO "User" (user_id,email,password_hash,first_name,last_name,role,updated_at)
 VALUES ('host','host@example.test','fixture','Ash','Example','HOST',now());
 INSERT INTO "Event" (event_id,event_name,event_category,venue_name,venue_address,event_date,event_start_time,event_end_time,total_capacity,created_by,updated_at)
 VALUES ('one','उत्सव, "Test"','SPORTS','College','Pune',now(),now(),now(),12,'host',now());
 INSERT INTO "EventCover" (id,event_id,image,thumbnail) VALUES ('cover','one',decode('00ff000d0a','hex'),decode('ff01','hex'));`);
    await migrate(sample);
    assert.equal(
      (
        await db.query(
          'SELECT count(*) FROM "Event" e JOIN "OrganizerProfile" o ON o.id=e.organization_id WHERE o."userId"=e.created_by',
        )
      ).rows[0].count,
      '1',
    );
    assert.equal(
      (await db.query('SELECT image FROM "LegacyCover"')).rows[0].image.toString('hex'),
      '00ff000d0a',
    );
    assert.equal((await db.query('SELECT bytes FROM "MediaAsset"')).rows[0].bytes, 7);
    assert.equal(list(sample).length, 1);
    const pre = list(sample)[0];
    assert.match(pre, /^pre-/);
    const restored = await recover(sample, pre, true);
    const copy = new Client({ ...ctx.options, database: restored.database });
    try {
      await copy.connect();
      assert.equal((await copy.query('SELECT event_name FROM "Event"')).rows[0].event_name, 'उत्सव, "Test"');
      assert.equal(
        (await copy.query('SELECT image FROM "EventCover"')).rows[0].image.toString('hex'),
        '00ff000d0a',
      );
      assert.equal((await version(copy, await layout(copy))).applied, 1);
    } finally {
      await copy.end();
      assert.match(restored.database, /^recovered_[a-f0-9]{32}$/);
      await ctx.db.query('DROP DATABASE "' + restored.database + '"');
    }
    await migrate(sample);
    assert.equal(list(sample).length, 1);
    console.log('PASS legacy upgrade, pre-migration recovery and repeat startup');
  });

  await fixture(ctx, async (sample) => {
    const { db } = sample;
    await db.query(migrations[0].sql);
    await db.query('ALTER TABLE "User" ADD COLUMN unexpected text');
    await assert.rejects(migrate(sample), /schema differs/);
    assert.equal(list(sample).length, 0);
    assert.equal(
      (await db.query("SELECT to_regclass('public._prisma_migrations') AS tracked")).rows[0].tracked,
      null,
    );
    console.log('PASS failed restore blocks migration before any schema writes');
  });

  await fixture(ctx, async (sample) => {
    const { db } = sample;
    await migrate(sample);
    assert.equal((await version(db, await layout(db))).applied, migrations.length);
    assert.equal(list(sample).length, 0);
    await db.query(
      `INSERT INTO "OutboxJob" (id,kind,payload,"dedupeKey") VALUES ('one','test','{"name":"a,b"}','id-1')`,
    );
    const media = Buffer.from('private document');
    const key = 'fixture-original.bin';
    mkdirSync(join(sample.root, 'media'));
    writeFileSync(join(sample.root, 'media', key), media);
    await db.query(
      `INSERT INTO "MediaAsset"(id,"ownerId",kind,state,files,bytes) VALUES ('fixture','host','document','ready',$1,$2)`,
      [
        { original: { sha256: createHash('sha256').update(media).digest('hex'), size: media.length } },
        media.length,
      ],
    );
    const day = (i) => new Date(Date.UTC(2026, 0, 5 + i, 10));
    await scheduled(sample, day(0));
    await scheduled(sample, day(0));
    assert.equal(list(sample).length, 2);
    assert.deepEqual(due(list(sample), day(1)), ['daily']);
    assert.deepEqual(due(list(sample), day(7)), ['daily', 'weekly']);
    for (let i = 1; i < 8; i++) await scheduled(sample, day(i));
    for (let i = 2; i <= 4; i++) await scheduled(sample, day(7 * i));
    for (let i = 0; i < 4; i++) await backup(sample, 'pre', day(i));
    const names = list(sample);
    assert.equal(names.length, 14);
    for (const [kind, n] of Object.entries({ daily: 7, weekly: 4, pre: 3 })) {
      const ids = names.filter((id) => id.startsWith(kind + '-'));
      assert.equal(ids.length, n);
      assert.ok(!ids[0].includes('2026-01-05'));
    }
    assert.deepEqual(expired([...names, 'my-private-folder', 'daily-old']), []);
    const id = names[0];
    await recover(sample, id);
    const copy = await recover(sample, id, true);
    assert.match(copy.database, /^recovered_[a-f0-9]{32}$/);
    const restored = join(ctx.root, copy.database);
    assert.deepEqual(readFileSync(join(restored, 'media', key)), media);
    await ctx.db.query('DROP DATABASE "' + copy.database + '"');
    rmSync(restored, { recursive: true });
    appendFileSync(join(sample.root, 'backups', id, 'media', key), 'bad');
    await assert.rejects(recover(sample, id), /damaged media/);
    appendFileSync(join(sample.root, 'backups', id, 'OutboxJob.csv'), 'corruption');
    await assert.rejects(recover(sample, id), /file mismatch/);
    assert.equal((await db.query('SELECT count(*) FROM "OutboxJob"')).rows[0].count, '1');
    assert.equal(
      (
        await db.query(
          "SELECT datname FROM pg_database WHERE datname LIKE 'verify_%' AND datname<>current_database()",
        )
      ).rowCount,
      0,
    );
    console.log('PASS empty install, scheduling, retention 7/4/3, checksum failure and cleanup');
  });
}
