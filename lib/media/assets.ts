import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeParts, entries, manifest, putVerified, removeObjects, type Parts } from './store';
import { limits, QuotaError, reserve, type Scope } from './quota';

const day = 86400000;
export type Kind = 'cover' | 'profile' | 'logo' | 'gallery' | 'document' | 'certificate';
type Owner = Scope & { ownerId: string };
type Upload = { id: string; image: Buffer; thumbnail: Buffer };
type Tx = Prisma.TransactionClient;

export async function lockAsset(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "MediaAsset" WHERE id=${id} FOR UPDATE`;
}

export async function purge(db: PrismaClient, id: string, aborted = false) {
  return db.$transaction(
    async (tx) => {
      await lockAsset(tx, id);
      const asset = await tx.mediaAsset.findUnique({ where: { id }, include: { cover: true } });
      if (!asset || asset.cover || !asset.deleteAt) return false;
      if (aborted ? asset.state !== 'staged' : asset.deleteAt.getTime() > Date.now()) return false;
      if (asset.state !== 'staged' && asset.kind === 'certificate') return false;
      if (await tx.event.findFirst({ where: { bannerImageUrl: '/api/covers/' + id }, select: { id: true } }))
        return false;
      if (await tx.user.findFirst({ where: { profilePictureUrl: '/api/media/' + id }, select: { id: true } }))
        return false;
      if (asset.state === 'legacy') {
        const legacy = await tx.legacyCover.findUnique({ where: { id } });
        if (legacy) await removeObjects(id, describeParts({ master: legacy.image, thumb: legacy.thumbnail }));
      } else await removeObjects(id, manifest.parse(asset.files));
      await tx.mediaAsset.delete({ where: { id } });
      return true;
    },
    { timeout: 90000 },
  );
}
export async function sweep(db: PrismaClient) {
  const expired = await db.mediaAsset.findMany({
    where: { deleteAt: { lte: new Date() }, cover: null },
    orderBy: { deleteAt: 'asc' },
    select: { id: true },
    take: 100,
  });
  for (const { id } of expired) {
    try {
      await purge(db, id);
    } catch {
      console.error('Media cleanup will retry', id);
    }
  }
}

// Persist the reservation before object I/O. A crash leaves a discoverable
// staged record even if only the first object reached the provider.
async function stage(db: PrismaClient, owner: Owner, kind: Kind, id: string, parts: Parts) {
  const bytes = entries(parts).reduce((sum, [, b]) => sum + b.length, 0);
  await db.$transaction(async (tx) => {
    await reserve(tx, owner, bytes);
    await tx.mediaAsset.create({
      data: {
        ...owner,
        kind,
        id,
        bytes,
        files: describeParts(parts),
        state: 'staged',
        deleteAt: new Date(Date.now() + day),
      },
    });
  });
  try {
    await putVerified(id, parts);
  } catch (error) {
    await discard(db, id);
    throw error;
  }
}
async function discard(db: PrismaClient, id: string) {
  try {
    await purge(db, id, true);
  } catch {
    console.error('Staged upload cleanup will retry', id);
  }
}

export async function activate(tx: Tx, id: string, scope: Scope, kind: Kind) {
  const image = kind !== 'document' && kind !== 'certificate';
  await tx.mediaAsset.update({
    where: { id, kind, state: 'staged', organizationId: scope.organizationId, eventId: scope.eventId },
    data: { state: image ? 'processing' : 'ready', deleteAt: null },
  });
  if (image)
    await tx.outboxJob.create({
      data: { kind: 'media.optimize', payload: { id }, dedupeKey: 'media:' + id },
    });
}

// Internal entry points for future profile, gallery and private document flows.
// No generic public upload or download endpoint.
export async function stageOriginal(
  db: PrismaClient,
  owner: Owner,
  kind: 'document' | 'certificate',
  data: Buffer,
) {
  if (!data.length || data.length > limits().document) throw new QuotaError('Document size limit exceeded.');
  const id = randomUUID();
  await stage(db, owner, kind, id, { original: data });
  return id;
}
export async function stageImage(
  db: PrismaClient,
  owner: Owner,
  kind: 'cover' | 'profile' | 'logo' | 'gallery',
  upload: Upload,
) {
  await stage(db, owner, kind, upload.id, { master: upload.image, thumb: upload.thumbnail });
}
export async function retire(tx: Tx, id: string) {
  const asset = await tx.mediaAsset.findUniqueOrThrow({ where: { id } });
  if (asset.kind === 'certificate') throw Error('Issued certificates require separate retention');
  const days = asset.kind === 'profile' ? 1 : asset.kind === 'cover' || asset.kind === 'logo' ? 7 : 30;
  await tx.mediaAsset.update({ where: { id }, data: { deleteAt: new Date(Date.now() + days * day) } });
}

export async function withCover(
  db: PrismaClient,
  upload: Upload | null,
  owner: Owner,
  run: (attach: (tx: Tx, organizationId: string) => Promise<void>) => Promise<Response>,
) {
  if (!upload) return run(async () => {});
  try {
    await stageImage(db, owner, 'cover', upload);
  } catch (error) {
    // Let an idempotent replay read its prior receipt even when the pool is full.
    if (error instanceof QuotaError)
      return run(async () => {
        throw error;
      });
    throw error;
  }
  try {
    const result = await run(async (tx, organizationId) => {
      if (owner.organizationId !== organizationId) throw Error('Workspace changed during upload');
      await activate(tx, upload.id, owner, 'cover');
    });
    if (!result.ok || result.headers.has('Idempotency-Replayed')) await discard(db, upload.id);
    return result;
  } catch (error) {
    await discard(db, upload.id);
    throw error;
  }
}
