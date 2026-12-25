import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
const str = z.string().trim().min(1).max(100);
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('profile'),
    name: str,
    kind: z.enum(['Individual', 'Company', 'College', 'Community', 'Other']),
    city: str,
    description: z.string().trim().min(5).max(500),
    website: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(250)]),
    intent: z.enum(['BOTH', 'ORGANIZE']),
    submit: z.boolean(),
  }),
  z.object({ action: z.literal('review'), userId: str, approve: z.boolean() }),
  z.object({ action: z.literal('publish'), eventId: str }),
]);
const error = (error: string, status = 400) => Response.json({ error }, { status });
export async function POST(req: Request) {
  const s = await getServerSession(authOptions);
  if (!s) return error('Please sign in.', 401);
  if (!req.headers.get('content-type')?.startsWith('application/json')) return error('Invalid request.');
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error('Check your profile details and website URL.');
  const data = parsed.data;
  const { id, role } = s.user;
  if (data.action === 'review') {
    if (role !== 'ADMIN') return error('Administrator access required.', 403);
    const changed = await prisma.$transaction(async (tx) => {
      const row = await tx.organizerProfile.updateMany({
        where: { userId: data.userId, status: 'REVIEW' },
        data: { status: data.approve ? 'ACTIVE' : 'CHANGES' },
      });
      if (row.count && data.approve)
        await tx.user.updateMany({
          where: { id: data.userId, role: 'ATTENDEE', emailVerifiedAt: { not: null } },
          data: { role: 'HOST' },
        });
      return row.count;
    });
    return changed ? Response.json({ ok: true }) : error('Already reviewed.', 409);
  }
  if (data.action === 'publish') {
    if (role !== 'HOST') return error('Finish verification first.', 403);
    const result = await prisma.event.updateMany({
      where: { id: data.eventId, creatorId: id, status: 'DRAFT', endTime: { gt: new Date() } },
      data: { status: 'UPCOMING' },
    });
    return result.count ? Response.json({ ok: true }) : error('This draft is unavailable or has ended.', 409);
  }
  if (role !== 'ATTENDEE') return error('Use your existing workspace.', 403);
  const { intent, name, kind, city, description, website, submit } = data;
  const status = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id }, include: { organizer: true } });
    if (!user?.emailVerifiedAt || user.role !== 'ATTENDEE') return 'UNVERIFIED';
    if (user.organizer?.status === 'REVIEW') return 'REVIEW';
    const duplicate = await tx.organizerProfile.findFirst({
      where: { name: { equals: name, mode: 'insensitive' }, userId: { not: id } },
    });
    const status = !submit
      ? user.organizer?.status === 'CHANGES'
        ? 'CHANGES'
        : 'PENDING'
      : duplicate || user.organizer?.status === 'CHANGES'
        ? 'REVIEW'
        : 'ACTIVE';
    const values = { name, kind, city, description, website, status };
    await tx.organizerProfile.upsert({
      where: { userId: id },
      create: { ...values, userId: id },
      update: values,
    });
    await tx.user.update({
      where: { id },
      data: { intent, ...(status === 'ACTIVE' ? { role: 'HOST' } : {}) },
    });
    return status;
  });
  return status === 'UNVERIFIED'
    ? error('Sign in with an email code to verify this account.', 403)
    : Response.json({ status });
}
