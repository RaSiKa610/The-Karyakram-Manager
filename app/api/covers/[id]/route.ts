import { api } from '@/lib/api/http';
import { prisma } from '@/lib/prisma';

async function handleGET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const field = new URL(req.url).searchParams.get('size') === 'thumb' ? 'thumbnail' : 'image';
  const row = await prisma.eventCover.findUnique({
    where: { id, event: { status: { not: 'DRAFT' } } },
    select: { [field]: true },
  });
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row[field]), {
    headers: {
      'Content-Type': 'image/webp',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'browse', () => handleGET(req, ctx));
}
