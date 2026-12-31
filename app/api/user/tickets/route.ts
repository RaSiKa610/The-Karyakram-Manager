import { api, sessionFor } from '@/lib/api/http';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

async function handleGET(req: Request) {
  try {
    const session = await sessionFor(req);

    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = (session.user as any).id;

    const registrations = await prisma.registration.findMany({
      where: {
        userId,
        status: 'APPROVED',
      },
      include: {
        event: true,
      },
      orderBy: {
        registrationDate: 'desc',
      },
    });

    return NextResponse.json({ registrations });
  } catch (error) {
    console.error('Error fetching tickets:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return api(req, 'browse', () => handleGET(req));
}
