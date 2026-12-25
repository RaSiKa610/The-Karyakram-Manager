import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!['STAFF', 'ATTENDEE'].includes(session.user.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const userId = session.user.id;
    const { assignmentId, status } = await req.json();

    if (!assignmentId || !status) {
      return NextResponse.json({ error: 'Missing response data' }, { status: 400 });
    }

    if (status !== 'ACCEPTED' && status !== 'DECLINED') {
      return NextResponse.json({ error: 'Invalid response status' }, { status: 400 });
    }

    if (typeof assignmentId !== 'string')
      return NextResponse.json({ error: 'Invalid assignment' }, { status: 400 });
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.staffAssignment.updateMany({
        where: { id: assignmentId, staffId: userId, status: 'PENDING' },
        data: { status, respondedAt: new Date() },
      });
      if (result.count && status === 'ACCEPTED' && session.user.role === 'ATTENDEE') {
        await tx.user.update({
          where: { id: userId, role: 'ATTENDEE', intent: 'ATTEND', emailVerifiedAt: { not: null } },
          data: { role: 'STAFF' },
        });
      }
      return result;
    });
    if (!updated.count)
      return NextResponse.json({ error: 'Invitation unavailable or already answered' }, { status: 409 });
    return NextResponse.json({ status });
  } catch (error) {
    return NextResponse.json({ error: 'Response failed' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!['STAFF', 'ATTENDEE'].includes(session.user.role))
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const userId = session.user.id;

    const invitations = await prisma.staffAssignment.findMany({
      where: {
        staffId: userId,
        status: 'PENDING',
      },
      include: {
        event: {
          select: { name: true, date: true, venueName: true, startTime: true, timeZone: true },
        },
      },
    });

    return NextResponse.json({ invitations });
  } catch (error) {
    return NextResponse.json({ error: 'Fetch failed' }, { status: 500 });
  }
}
