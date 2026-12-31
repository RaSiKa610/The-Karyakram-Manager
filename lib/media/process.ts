import type { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { z } from 'zod';
import { lockAsset } from './assets';
import { reserve, QuotaError } from './quota';
import { manifest, describeParts, entries, readObject, putVerified, type Parts } from './store';

// Copy existing optimized bytes unchanged. Keep serving LegacyCover on any failure.
async function migrateLegacy(db: PrismaClient, id: string) {
  await db.$transaction(
    async (tx) => {
      await lockAsset(tx, id);
      const legacy = await tx.legacyCover.findUnique({ where: { id } });
      if (!legacy) return;
      const parts = { master: Buffer.from(legacy.image), thumb: Buffer.from(legacy.thumbnail) };
      await putVerified(id, parts);
      await tx.mediaAsset.update({
        where: { id },
        data: { state: 'processing', files: describeParts(parts) },
      });
      await tx.legacyCover.delete({ where: { id } });
    },
    { timeout: 65000 },
  );
}

async function optimize(db: PrismaClient, id: string) {
  const row = await db.mediaAsset.findUnique({ where: { id } });
  if (!row) return;
  if (row.state === 'legacy') await migrateLegacy(db, id);
  const asset = await db.mediaAsset.findUnique({ where: { id } });
  if (!asset || asset.deleteAt || asset.state !== 'processing') return;
  const files = manifest.parse(asset.files);
  const source = await readObject(id, 'master', files);
  const { width = 0, height = 0 } = await sharp(source).metadata();
  const parts: Parts = {};
  for (const [key, edge, quality] of [
    ['mobile', 960, 80],
    ['desktop', 1920, 84],
  ] as const) {
    if (Math.max(width, height) <= edge) continue;
    const buffer = await sharp(source)
      .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
    if (buffer.length < source.length) parts[key] = buffer;
  }
  // Reserve derived sizes once, including across a crash before publication.
  // Only ready assets serve these sizes. The verified master stays available.
  const planned = { master: files.master!, thumb: files.thumb!, ...describeParts(parts) };
  const bytes = entries(planned).reduce((n, [, entry]) => n + entry.size, 0);
  try {
    const pending = await db.$transaction(async (tx) => {
      await lockAsset(tx, id);
      const current = await tx.mediaAsset.findUnique({ where: { id } });
      if (!current || current.deleteAt || current.state !== 'processing') return false;
      if (bytes > current.bytes) await reserve(tx, current, bytes - current.bytes);
      await tx.mediaAsset.update({ where: { id }, data: { files: planned, bytes } });
      return true;
    });
    if (!pending) return;
  } catch (error) {
    if (!(error instanceof QuotaError)) throw error;
    await db.mediaAsset.updateMany({ where: { id, state: 'processing' }, data: { state: 'partial' } });
    return;
  }
  await db.$transaction(
    async (tx) => {
      await lockAsset(tx, id);
      const current = await tx.mediaAsset.findUnique({ where: { id } });
      if (!current || current.deleteAt || current.state !== 'processing') return;
      await putVerified(id, parts);
      await tx.mediaAsset.update({ where: { id }, data: { state: 'ready' } });
    },
    { timeout: 65000 },
  );
}

const payload = z.strictObject({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/) });
export async function processMedia(db: PrismaClient, limit = 5) {
  for (let i = 0; i < limit; i++) {
    const [job] = await db.$queryRaw<{ id: string; payload: unknown; attempts: number }[]>`
  UPDATE "OutboxJob" SET "runAt"=CURRENT_TIMESTAMP+interval '5 minutes',attempts=attempts+1
  WHERE id=(SELECT id FROM "OutboxJob" WHERE kind='media.optimize' AND "completedAt" IS NULL
  AND "failedAt" IS NULL AND "runAt"<=CURRENT_TIMESTAMP ORDER BY "runAt",id
  LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,payload,attempts`;
    if (!job) break;
    const task = payload.safeParse(job.payload);
    const where = { id: job.id, attempts: job.attempts };
    try {
      if (!task.success) throw Error('Invalid payload');
      await optimize(db, task.data.id);
      await db.outboxJob.updateMany({ where, data: { completedAt: new Date() } });
    } catch {
      const final = !task.success || job.attempts >= 5;
      await db.$transaction(async (tx) => {
        if (!final) {
          const seconds = 5 * 2 ** (job.attempts - 1);
          await tx.$executeRaw`UPDATE "OutboxJob" SET "runAt"=CURRENT_TIMESTAMP+${seconds}*interval '1 second' WHERE id=${job.id} AND attempts=${job.attempts}`;
          return;
        }
        const changed = await tx.outboxJob.updateMany({ where, data: { failedAt: new Date() } });
        if (changed.count && task.success && final)
          await tx.mediaAsset.updateMany({
            where: { id: task.data.id, state: 'processing' },
            data: { state: 'partial' },
          });
      });
      console.error('Media job', job.id, final ? 'requires review' : 'will retry');
    }
  }
}
