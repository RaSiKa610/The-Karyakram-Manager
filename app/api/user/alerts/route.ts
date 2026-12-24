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

    const userId = (session.user as any).id;

    const dispatches = await prisma.broadcast.findMany({
      where: {
        event: {
          OR: [
            { registrations: { some: { userId, status: 'APPROVED' } } },
            ...(session.user.role === 'STAFF'
              ? [{ staffAssignments: { some: { staffId: userId, status: 'ACCEPTED' } } }]
              : []),
          ],
        },
      },
      include: {
        event: {
          select: { name: true },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return NextResponse.json({ dispatches });
  } catch (error) {
    console.error('Error fetching royal inbox:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
