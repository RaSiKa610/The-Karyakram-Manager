import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
const booking = z.strictObject({ registrationId: z.string().min(1) });
const kind = 'registration.confirmed';

export async function enqueueConfirmation(tx: Prisma.TransactionClient, registrationId: string) {
  await tx.outboxJob.create({
    data: { kind, payload: booking.parse({ registrationId }), dedupeKey: kind + ':' + registrationId },
  });
}

// Keep this consumer database-only. The notification and acknowledgement commit together.
export async function processJobs(db: PrismaClient, limit = 20) {
  for (let i = 0; i < limit; i++) {
    const found = await db.$transaction(async (tx) => {
      const [job] = await tx.$queryRaw<{ id: string; kind: string; payload: unknown; attempts: number }[]>`
 SELECT id,kind,payload,attempts FROM "OutboxJob"
 WHERE kind<>'media.optimize' AND "completedAt" IS NULL AND "failedAt" IS NULL AND "runAt"<=CURRENT_TIMESTAMP
 ORDER BY "runAt",id LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!job) return false;
      const parsed = booking.safeParse(job.payload);
      if (job.kind !== kind || !parsed.success) {
        await tx.outboxJob.update({
          where: { id: job.id },
          data: { failedAt: new Date(), attempts: { increment: 1 } },
        });
        return true;
      }
      const now = new Date();
      await tx.registration.updateMany({
        where: { id: parsed.data.registrationId, status: 'APPROVED', confirmationReadyAt: null },
        data: { confirmationReadyAt: now },
      });
      await tx.outboxJob.update({
        where: { id: job.id },
        data: { completedAt: now, attempts: { increment: 1 } },
      });
      return true;
    });
    if (!found) break;
  }
}
