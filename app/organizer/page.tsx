import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { workspaceScope } from '@/lib/organizations/policy';
import Account from '@/components/auth/Account';
import Workspace from './Workspace';
import Memberships from './Memberships';

export default async function Organizer() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login?callbackUrl=/organizer');
  const { id, role, intent, hasDuties } = session.user;
  const [profile, drafts, queue, invites, delegates] = await Promise.all([
    prisma.organization.findUnique({ where: { userId: id } }),
    prisma.event.findMany({
      where: { status: 'DRAFT', organization: workspaceScope(id, 'draft') },
      select: {
        id: true,
        name: true,
        organization: {
          select: {
            name: true,
            userId: true,
            status: true,
            members: { where: { userId: id, status: 'ACTIVE' }, select: { role: true } },
          },
        },
      },
    }),
    role === 'ADMIN' ? prisma.organization.findMany({ where: { status: 'REVIEW' } }) : [],
    prisma.organizationMember.findMany({
      where: { userId: id, status: { in: ['ACTIVE', 'PENDING'] }, organization: { status: 'ACTIVE' } },
      select: { role: true, status: true, organization: { select: { id: true, name: true } } },
    }),
    prisma.organizationMember.findMany({
      where: { organization: { userId: id }, status: { in: ['ACTIVE', 'PENDING'] } },
      select: { userId: true, role: true, status: true, user: { select: { email: true } } },
    }),
  ]);
  const canDraft =
    intent !== 'ATTEND' || profile?.status === 'ACTIVE' || invites.some((i) => i.status === 'ACTIVE');
  return (
    <Account>
      <Memberships
        owner={profile?.status === 'ACTIVE' ? profile.name : null}
        invites={invites}
        delegates={delegates}
        duties={hasDuties}
      />
      <Workspace
        role={role}
        intent={intent}
        profile={profile}
        canDraft={canDraft}
        drafts={drafts.map(({ organization, ...d }) => ({
          ...d,
          workspace: organization.name,
          canPublish:
            organization.status === 'ACTIVE' &&
            (organization.userId === id || organization.members[0]?.role === 'MANAGER'),
        }))}
        queue={queue}
      />
    </Account>
  );
}
