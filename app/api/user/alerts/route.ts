import { audience } from '@/lib/organizations/policy';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = session.user.id;
    const confirmations = await prisma.registration.findMany({
      where: {
        userId,
        event: { status: { notIn: ['CANCELLED', 'DRAFT'] } },
        status: 'APPROVED',
        confirmationReadyAt: { not: null },
      },
      select: { id: true, event: { select: { name: true } } },
      orderBy: { confirmationReadyAt: 'desc' },
      take: 10,
    });
    const dispatches = await prisma.broadcast.findMany({
      where: { event: audience(userId) },
      include: {
        event: {
          select: { name: true },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return NextResponse.json({ dispatches, confirmations });
  } catch (error) {
    console.error('Error fetching royal inbox:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
