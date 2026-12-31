import { api, sessionFor, fail } from '@/lib/api/http';
import { workspaceScope } from '@/lib/organizations/policy';
import { prisma } from '@/lib/prisma';
import { limits, usage } from '@/lib/media/quota';

export async function GET(req: Request) {
  return api(req, 'browse', async () => {
    const session = await sessionFor(req);
    if (!session) return fail('Sign in required.', 401);
    const id = new URL(req.url).searchParams.get('organizationId');
    const org = await prisma.organization.findFirst({
      where: { ...workspaceScope(session.user.id, 'draft'), ...(id ? { id } : { userId: session.user.id }) },
      select: { id: true },
    });
    if (id && !org) return fail('Workspace access required.', 403);
    const { warning, remaining, blocked } = await usage(prisma, {
      organizationId: org?.id ?? null,
      eventId: null,
    });
    return Response.json(
      { warning, remaining: Math.min(limits().event, remaining), blocked, imageLimit: limits().image },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  });
}
