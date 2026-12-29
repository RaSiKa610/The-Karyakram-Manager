import { bookEvent } from '@/lib/registrations/book';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Log in to book tickets' }, { status: 401 });
  const { body, status } = await bookEvent(session.user.id, (await params).id);
  return NextResponse.json(body, { status });
}
