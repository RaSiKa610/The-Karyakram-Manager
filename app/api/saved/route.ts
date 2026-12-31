import { api, sessionFor } from '@/lib/api/http';
import { prisma } from '@/lib/prisma';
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
  if (remove) await prisma.savedEvent.deleteMany({ where: key });
  else {
    const e = await prisma.event.findFirst({
      where: { id: eventId, status: { not: 'DRAFT' } },
      select: { startTime: true },
    });
    if (!e) return new Response(null, { status: 404 });
    await prisma.savedEvent.upsert({
      where: { userId_eventId: key },
      create: { ...key, startAtSave: e.startTime, collections, remind },
      update: { collections, remind },
    });
  }
  return new Response(null, { status: 204 });
}

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
