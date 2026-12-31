import { api, sessionFor } from '@/lib/api/http';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { workspaceScope } from '@/lib/organizations/policy';
const id = z.string().min(1).max(100);
const request = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('invite'),
    email: z.email().max(254),
    role: z.enum(['MANAGER', 'EDITOR']),
  }),
  z.strictObject({ action: z.literal('respond'), organizationId: id, accept: z.boolean() }),
  z.strictObject({ action: z.literal('revoke'), userId: id }),
]);
const fail = (error: string, status = 400) => Response.json({ error }, { status });
async function handlePOST(req: Request) {
  const s = await sessionFor(req);
  if (!s) return fail('Sign in first.', 401);
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return fail('Send JSON.');
  const input = request.safeParse(await req.json().catch(() => null));
  if (!input.success) return fail('Check the membership details.');
  const { id } = s.user;
  const action = input.data;
  if (action.action === 'respond') {
    const row = await prisma.organizationMember.updateMany({
      where: {
        userId: id,
        organizationId: action.organizationId,
        status: 'PENDING',
        organization: { status: 'ACTIVE' },
        user: { emailVerifiedAt: { not: null } },
      },
      data: { status: action.accept ? 'ACTIVE' : 'DECLINED' },
    });
    return row.count ? Response.json({ ok: true }) : fail('Invitation unavailable.', 409);
  }
  const organization = await prisma.organization.findFirst({
    where: workspaceScope(id, 'invite'),
    select: { id: true },
  });
  if (!organization) return fail('Only active workspace owners can manage members.', 403);
  const organizationId = organization.id;
  if (action.action === 'revoke') {
    const row = await prisma.organizationMember.updateMany({
      where: { organizationId, userId: action.userId, status: { in: ['ACTIVE', 'PENDING'] } },
      data: { status: 'REVOKED' },
    });
    return row.count ? Response.json({ ok: true }) : fail('Membership unavailable.', 404);
  }
  const target = await prisma.user.findFirst({
    where: {
      email: action.email.toLowerCase(),
      emailVerifiedAt: { not: null },
      id: { not: id },
      role: { not: 'ADMIN' },
    },
    select: { id: true },
  });
  if (!target) return fail('Enter another verified member’s account email.');
  const key = { organizationId, userId: target.id };
  try {
    const reopened = await prisma.organizationMember.updateMany({
      where: { ...key, status: { in: ['REVOKED', 'DECLINED'] } },
      data: { role: action.role, status: 'PENDING' },
    });
    if (!reopened.count) await prisma.organizationMember.create({ data: { ...key, role: action.role } });
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      return fail('Already invited or active.', 409);
    throw e;
  }
}

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
