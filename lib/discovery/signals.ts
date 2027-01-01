import type { Prisma } from '@prisma/client';
import { createHmac } from 'node:crypto';

type Tx = Prisma.TransactionClient;
export async function record(
  tx: Tx,
  eventId: string,
  kind: 'registration' | 'save' | 'view' | 'share',
  actor: string,
  now = new Date(),
) {
  const hour = new Date(Math.floor(+now / 3600000) * 3600000);
  const day = hour.toISOString().slice(0, 10);
  const key = createHmac('sha256', process.env.NEXTAUTH_SECRET!)
    .update(JSON.stringify([day, eventId, kind, actor]))
    .digest('hex');
  const fresh = await tx.discoveryDedup.createMany({
    data: [{ key, expires: new Date(Date.parse(day) + 86400000) }],
    skipDuplicates: true,
  });
  if (!fresh.count) return;
  await tx.$executeRaw`INSERT INTO "DiscoverySignal" ("eventId",hour,kind) VALUES (${eventId},${hour},${kind})
 ON CONFLICT ("eventId",hour,kind) DO UPDATE SET count="DiscoverySignal".count+1`;
}
export async function invalidate(tx: Tx, userId: string) {
  await tx.discoveryProfile.updateMany({
    where: { userId, enabled: true },
    data: { refreshed: null, peers: [] },
  });
}
