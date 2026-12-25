import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import Account from '@/components/auth/Account';
import Workspace from './Workspace';

export default async function Organizer() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login?callbackUrl=/organizer');
  const { id, role, intent } = session.user;
  const [profile, drafts, queue] = await Promise.all([
    prisma.organizerProfile.findUnique({ where: { userId: id } }),
    prisma.event.findMany({ where: { creatorId: id, status: 'DRAFT' }, select: { id: true, name: true } }),
    role === 'ADMIN' ? prisma.organizerProfile.findMany({ where: { status: 'REVIEW' } }) : [],
  ]);
  return (
    <Account>
      <Workspace role={role} intent={intent} profile={profile} drafts={drafts} queue={queue} />
    </Account>
  );
}
