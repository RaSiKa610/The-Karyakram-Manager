import { getServerSession } from 'next-auth';
import type { Session } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from './auth';
import { prisma } from './prisma';

type Actor = Session['user'];

export function isOrganizer(user: Actor) {
  return user.role === 'ADMIN' || user.role === 'HOST';
}

export async function canManage(user: Actor, eventId: string) {
  if (!eventId || !isOrganizer(user)) return false;
  return !!(await prisma.event.findFirst({
    where: { id: eventId, status: { not: 'DRAFT' }, ...(user.role === 'HOST' ? { creatorId: user.id } : {}) },
    select: { id: true },
  }));
}

// A staff assignment alone does not grant admission privileges to other zones.
export async function gateScope(user: Actor, eventId: string) {
  if (user.role !== 'STAFF') return (await canManage(user, eventId)) ? {} : null;
  const duties = await prisma.staffDuty.findMany({
    where: { assignment: { staffId: user.id, eventId, status: 'ACCEPTED' }, zone: { eventId } },
    select: { zoneId: true },
  });
  return duties.length ? { id: { in: duties.map((d) => d.zoneId) } } : null;
}

export async function requireOrganizer(eventId?: string) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');
  if (!isOrganizer(session.user)) redirect(session.user.role === 'STAFF' ? '/staff/duties' : '/events');
  if (eventId && !(await canManage(session.user, eventId))) redirect('/dashboard');
  return session;
}
