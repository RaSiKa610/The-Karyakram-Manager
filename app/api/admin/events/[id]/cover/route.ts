import { api, sessionFor } from '@/lib/api/http';
import { lockAsset, withCover } from '@/lib/media/assets';
import { QuotaError, usage, limits } from '@/lib/media/quota';
import { managedEvents } from '@/lib/organizations/policy';
import { prisma } from '@/lib/prisma';
import { CoverError, prepareCover, readCoverForm } from '@/lib/coverUpload';

async function handlePUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await sessionFor(req);
  if (!session) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  const { id } = await params;
  const scope = await prisma.event.findFirst({
    where: { ...managedEvents(session.user), id },
    select: { organizationId: true },
  });
  if (!scope)
    return Response.json(
      { error: 'Only the organizer or an administrator can change this cover.' },
      { status: 403 },
    );
  try {
    const cover = await prepareCover(await readCoverForm(req), true);
    return await withCover(
      prisma,
      cover.upload,
      { ownerId: session.user.id, organizationId: scope.organizationId, eventId: id },
      async (attach) => {
        const event = await prisma.$transaction(async (tx) => {
          await attach(tx, scope.organizationId);
          const updated = await tx.event.update({
            where: { ...managedEvents(session.user), id, organizationId: scope.organizationId },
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
            if (cover.upload) await tx.eventCover.create({ data: { eventId: id, id: cover.upload.id } });
          }
          return updated;
        });
        return Response.json({ event });
      },
    );
  } catch (error) {
    if (error instanceof QuotaError)
      return Response.json({ error: error.message, code: 'STORAGE_LIMIT' }, { status: 409 });
    if (error instanceof CoverError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'write', () => handlePUT(req, ctx));
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'browse', async () => {
    const session = await sessionFor(req);
    if (!session) return Response.json({ error: 'Sign in required.' }, { status: 401 });
    const { id } = await ctx.params;
    const event = await prisma.event.findFirst({
      where: { ...managedEvents(session.user), id },
      select: { organizationId: true, upload: { select: { asset: { select: { state: true } } } } },
    });
    if (!event) return Response.json({ error: 'Organizer access required.' }, { status: 403 });
    const { remaining, warning, blocked } = await usage(prisma, {
      organizationId: event.organizationId,
      eventId: id,
    });
    const previous = await prisma.mediaAsset.findFirst({
      where: {
        eventId: id,
        organizationId: event.organizationId,
        kind: 'cover',
        state: { not: 'staged' },
        deleteAt: { gt: new Date() },
        cover: null,
      },
      orderBy: { deleteAt: 'desc' },
      select: { id: true },
    });
    return Response.json(
      {
        previous: previous?.id ?? null,
        remaining,
        warning,
        blocked,
        imageLimit: limits().image,
        state: event.upload?.asset.state ?? null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'write', async () => {
    const session = await sessionFor(req);
    if (!session) return Response.json({ error: 'Sign in required.' }, { status: 401 });
    const previous = req.headers.get('X-Restore-Cover');
    if (!previous || !/^[a-zA-Z0-9_-]{1,100}$/.test(previous))
      return Response.json({ error: 'Choose a previous cover.' }, { status: 400 });
    const { id } = await ctx.params;
    return prisma.$transaction(async (tx) => {
      const scope = await tx.event.findFirst({
        where: { ...managedEvents(session.user), id },
        select: { organizationId: true },
      });
      if (!scope) return Response.json({ error: 'Organizer access required.' }, { status: 403 });
      await tx.$queryRaw`SELECT event_id FROM "Event" WHERE event_id=${id} FOR UPDATE`;
      await lockAsset(tx, previous);
      const asset = await tx.mediaAsset.findFirst({
        where: {
          id: previous,
          kind: 'cover',
          state: { not: 'staged' },
          eventId: id,
          organizationId: scope.organizationId,
          cover: null,
          deleteAt: { gt: new Date() },
        },
      });
      if (!asset) return Response.json({ error: 'This cover is no longer available.' }, { status: 409 });
      const event = await tx.event.update({
        where: { ...managedEvents(session.user), id, organizationId: scope.organizationId },
        data: {
          bannerImageUrl: '/api/covers/' + previous,
          coverX: 50,
          coverY: 50,
          coverZoom: 100,
          coverShade: 0,
        },
        select: {
          category: true,
          bannerImageUrl: true,
          coverX: true,
          coverY: true,
          coverZoom: true,
          coverShade: true,
        },
      });
      await tx.eventCover.deleteMany({ where: { eventId: id } });
      await tx.mediaAsset.update({ where: { id: previous }, data: { deleteAt: null } });
      await tx.eventCover.create({ data: { id: previous, eventId: id } });
      if (asset.state === 'processing' || asset.state === 'legacy') {
        await tx.outboxJob.updateMany({
          where: { dedupeKey: 'media:' + previous },
          data: { completedAt: null, failedAt: null, runAt: new Date(0), attempts: 0 },
        });
      }
      return Response.json({ event });
    });
  });
}
