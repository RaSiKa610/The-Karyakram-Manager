import { api, sessionFor } from '@/lib/api/http';
export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

async function handleGET(req: Request) {
  try {
    const session = await sessionFor(req);
    if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!session.user.hasWorkspace && session.user.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';

    if (query.trim().length < 2) return NextResponse.json({ staffMembers: [] });
    const staffMembers = await prisma.user.findMany({
      where: {
        email: query.trim().toLowerCase(),
        role: { not: 'ADMIN' },
        OR: [{ emailVerifiedAt: { not: null } }, { role: 'STAFF' }],
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
      },
      take: 10,
    });

    return NextResponse.json({ staffMembers });
  } catch (error) {
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return api(req, 'browse', () => handleGET(req));
}
