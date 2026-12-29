import type { Prisma, WorkspaceRole } from '@prisma/client';
import type { Session } from 'next-auth';
import { prisma } from '../prisma';
export type Actor = Session['user'];

// A personal profile owns one workspace. Delegates acquire no global role.
export function workspaceScope(
  id: string,
  permission: 'draft' | 'manage' | 'invite',
): Prisma.OrganizationWhereInput {
  if (permission === 'invite') return { userId: id, status: 'ACTIVE' };
  const roles: WorkspaceRole[] = permission === 'draft' ? ['MANAGER', 'EDITOR'] : ['MANAGER'];
  return {
    ...(permission === 'manage' ? { status: 'ACTIVE' } : {}),
    OR: [
      { userId: id },
      { status: 'ACTIVE', members: { some: { userId: id, status: 'ACTIVE', role: { in: roles } } } },
    ],
  };
}

export async function availableWorkspaces(id: string, draft = false) {
  return prisma.organization.findMany({
    where: workspaceScope(id, draft ? 'draft' : 'manage'),
    select: { id: true, name: true, userId: true },
    orderBy: { name: 'asc' },
  });
}

export function managedEvents(user: Actor): Prisma.EventWhereInput {
  // Retain existing platform administrator support for published events only.
  return {
    status: { not: 'DRAFT' },
    ...(user.role === 'ADMIN' ? {} : { organization: workspaceScope(user.id, 'manage') }),
  };
}
export async function destination(
  tx: Prisma.TransactionClient,
  user: Actor,
  organizationId: string | undefined,
  draft: boolean,
) {
  if (draft && !organizationId && ['BOTH', 'ORGANIZE'].includes(user.intent)) {
    const owner = await tx.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
    if (owner?.emailVerifiedAt)
      await tx.organization.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          name: '',
          city: '',
          kind: 'Individual',
          description: '',
          status: 'PENDING',
        },
      });
  }
  return tx.organization.findFirst({
    where: {
      ...workspaceScope(user.id, draft ? 'draft' : 'manage'),
      ...(organizationId ? { id: organizationId } : { userId: user.id }),
    },
    select: { id: true },
  });
}

export function audience(userId: string): Prisma.EventWhereInput {
  return {
    status: { not: 'DRAFT' },
    OR: [
      { registrations: { some: { userId, status: 'APPROVED' } } },
      { staffAssignments: { some: { staffId: userId, status: 'ACCEPTED' } } },
    ],
  };
}
