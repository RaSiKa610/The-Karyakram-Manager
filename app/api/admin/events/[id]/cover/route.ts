import { api, sessionFor } from '@/lib/api/http';
import { canManage } from '@/lib/access';
import { managedEvents } from '@/lib/organizations/policy';
import { prisma } from '@/lib/prisma';
import { CoverError, prepareCover, readCoverForm } from '@/lib/coverUpload';

async function handlePUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionFor(req);
  if (!session) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const { id } = await params;
  if (!(await canManage(session.user, id)))
    return Response.json(
      { error: 'Only the organizer or an administrator can change this cover.' },
      { status: 403 },
    );
  try {
    const cover = await prepareCover(await readCoverForm(req), true);
    const event = await prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({
        where: { ...managedEvents(session.user), id },
        data: cover.data,
        select: {
          category: true,
          bannerImageUrl: true,
          coverX: true,
          coverY: true,
          coverZoom: true,
          coverShade: true,
        },
      });
      if (!cover.keep) {
        await tx.eventCover.deleteMany({ where: { eventId: id } });
        if (cover.upload) await tx.eventCover.create({ data: { eventId: id, ...cover.upload } });
      }
      return updated;
    });
    return Response.json({ event });
  } catch (error) {
    if (error instanceof CoverError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'write', () => handlePUT(req, ctx));
}
