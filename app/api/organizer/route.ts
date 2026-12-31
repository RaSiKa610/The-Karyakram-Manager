import { api, sessionFor } from '@/lib/api/http';
import { prisma } from '@/lib/prisma';
import { workspaceScope } from '@/lib/organizations/policy';
import { input, submitProfile } from '@/lib/organizations/onboarding';
const error = (error: string, status = 400) => Response.json({ error }, { status });
async function handlePOST(req: Request) {
  const session = await sessionFor(req);
  if (!session) return error('Please sign in.', 401);
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return error('Invalid request.');
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error('Check your profile details and website URL.');
  const data = parsed.data,
    { id, role } = session.user;
  if (data.action === 'review') {
    if (role !== 'ADMIN' || data.userId === id)
      return error('Independent administrator review required.', 403);
    const result = await prisma.organization.updateMany({
      where: { userId: data.userId, status: 'REVIEW', user: { emailVerifiedAt: { not: null } } },
      data: { status: data.approve ? 'ACTIVE' : 'CHANGES', reviewReason: null },
    });
    return result.count ? Response.json({ ok: true }) : error('Already reviewed or unavailable.', 409);
  }
  if (data.action === 'publish') {
    if (!session.user.hasWorkspace) return error('Finish verification first.', 403);
    const result = await prisma.event.updateMany({
      where: {
        id: data.eventId,
        organization: workspaceScope(id, 'manage'),
        status: 'DRAFT',
        endTime: { gt: new Date() },
      },
      data: { status: 'UPCOMING' },
    });
    return result.count ? Response.json({ ok: true }) : error('This draft is unavailable or has ended.', 409);
  }
  if (role === 'ADMIN') return error('Use your existing workspace.', 403);
  const status = await submitProfile(id, data);
  return status === 'UNVERIFIED'
    ? error('Sign in with an email code to verify this account.', 403)
    : Response.json({ status });
}

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
