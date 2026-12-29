import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from './auth';
import { prisma } from './prisma';
import { managedEvents, type Actor } from './organizations/policy';

export function isOrganizer(user: Actor) {
  return user.role === 'ADMIN' || user.hasWorkspace;
}

export async function canManage(user: Actor, eventId: string) {
  return (
    !!eventId &&
    !!(await prisma.event.findFirst({ where: { id: eventId, ...managedEvents(user) }, select: { id: true } }))
  );
}

// View assigned gates before a shift. Authorize an actual scan only during [start,end).
export async function gateScope(user: Actor, eventId: string, scanAt?: Date) {
  if (await canManage(user, eventId)) return {};
  const duties = await prisma.staffDuty.findMany({
    where: {
      eventId,
      assignment: { staffId: user.id, eventId, status: 'ACCEPTED', event: { status: { not: 'DRAFT' } } },
      ...(scanAt ? { startTime: { lte: scanAt }, endTime: { gt: scanAt } } : {}),
    },
    select: { zoneId: true },
  });
  return duties.length ? { id: { in: duties.map((d) => d.zoneId) } } : null;
}

export async function requireOrganizer(eventId?: string) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');
  if (!isOrganizer(session.user)) redirect(session.user.hasDuties ? '/staff/duties' : '/organizer');
  if (eventId && !(await canManage(session.user, eventId))) redirect('/dashboard');
  return session;
}
