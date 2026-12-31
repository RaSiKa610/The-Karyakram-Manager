import { api } from '@/lib/api/http';
import { manifest, readObject } from '@/lib/media/store';
import { prisma } from '@/lib/prisma';

async function handleGET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const size = new URL(req.url).searchParams.get('size');
  const row = await prisma.eventCover.findUnique({
    where: { id, event: { status: { not: 'DRAFT' } }, asset: { kind: 'cover', deleteAt: null } },
    select: { asset: { select: { state: true, files: true, legacy: true } } },
  });
  if (!row) return new Response(null, { status: 404 });
  const { legacy, state } = row.asset;
  const files = manifest.parse(row.asset.files);
  const requested = size === 'mobile' || size === 'desktop' ? size : 'desktop';
  const variant = size === 'thumb' ? 'thumb' : state === 'ready' && files[requested] ? requested : 'master';
  const bytes = legacy
    ? size === 'thumb'
      ? legacy.thumbnail
      : legacy.image
    : await readObject(id, variant, files);
  return new Response(new Uint8Array(bytes), {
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
