import { api, sessionFor } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { bookEvent } from '@/lib/registrations/book';
import { NextResponse } from 'next/server';

async function handlePOST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionFor(req);
  if (!session) return NextResponse.json({ error: 'Log in to book tickets' }, { status: 401 });
  const { id } = await params;
  return once(req, session.user.id, 'book', { id }, async (tx) => {
    const { body, status } = await bookEvent(tx, session.user.id, id);
    return NextResponse.json(body, { status });
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'book', () => handlePOST(req, ctx));
}
