import { api, sessionFor, fail } from '@/lib/api/http';
import { prisma } from '@/lib/prisma';
import { record } from '@/lib/discovery/signals';
import { z } from 'zod';

const activity = z.strictObject({
  id: z.string().min(1).max(100),
  kind: z.enum(['view', 'share']),
  visitor: z.string().uuid(),
});
export function POST(req: Request) {
  return api(req, 'browse', async () => {
    if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('Expected JSON.', 415);
    const parsed = activity.safeParse(await req.json());
    if (!parsed.success) return fail('Invalid event activity.');
    const user = (await sessionFor(req))?.user;
    const { id, kind, visitor } = parsed.data;
    return prisma.$transaction(async (tx) => {
      const e = await tx.event.findFirst({
        where: { id, status: 'UPCOMING', endTime: { gt: new Date() } },
        select: { creatorId: true },
      });
      if (!e) return fail('Event unavailable.', 404);
      if (user?.id !== e.creatorId) await record(tx, id, kind, user ? 'user:' + user.id : 'guest:' + visitor);
      return Response.json({ ok: true });
    });
  });
}
export function PUT(req: Request) {
  return api(req, 'write', async () => {
    const user = (await sessionFor(req))?.user;
    if (!user) return fail('Sign in required.', 401);
    if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('Expected JSON.', 415);
    const body = z.strictObject({ enabled: z.boolean() }).safeParse(await req.json());
    if (!body.success) return fail('Choose personalization on or off.');
    const data = { enabled: body.data.enabled, peers: [], refreshed: null };
    await prisma.discoveryProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });
    return Response.json({ enabled: data.enabled });
  });
}
