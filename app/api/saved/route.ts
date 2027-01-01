import { api, sessionFor } from '@/lib/api/http';
import { prisma } from '@/lib/prisma';
import { record, invalidate } from '@/lib/discovery/signals';
import { z } from 'zod';

const change = z.object({
  id: z.string().min(1).max(100),
  remove: z.boolean().default(false),
  collections: z.array(z.string().trim().min(1).max(48)).max(20).optional(),
  remind: z.boolean().optional(),
});
async function handlePOST(req: Request) {
  const session = await sessionFor(req);
  if (!session) return new Response(null, { status: 401 });
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return new Response(null, { status: 415 });
  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const { id: eventId, remove, collections, remind } = parsed.data;
  const key = { eventId, userId: session.user.id };
  return prisma.$transaction(async (tx) => {
    if (remove) await tx.savedEvent.deleteMany({ where: key });
    else {
      const e = await tx.event.findFirst({
        where: { id: eventId, status: { not: 'DRAFT' } },
        select: { startTime: true },
      });
      if (!e) return new Response(null, { status: 404 });
      const existing = await tx.savedEvent.findUnique({ where: { userId_eventId: key } });
      await tx.savedEvent.upsert({
        where: { userId_eventId: key },
        create: { ...key, startAtSave: e.startTime, collections, remind },
        update: { collections, remind },
      });
      if (!existing) await record(tx, eventId, 'save', 'user:' + key.userId);
    }
    await invalidate(tx, key.userId);
    return new Response(null, { status: 204 });
  });
}

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
