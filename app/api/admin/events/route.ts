import { api, sessionFor } from '@/lib/api/http';
import { withCover } from '@/lib/media/assets';
import { QuotaError } from '@/lib/media/quota';
import { createHash, randomUUID } from 'node:crypto';
import { once } from '@/lib/api/once';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { destination, workspaceScope } from '@/lib/organizations/policy';
import { prisma } from '@/lib/prisma';
import { venueInstant } from '@/lib/time';
import { features } from '@/lib/features';
import { CoverError, prepareCover, readCreation } from '@/lib/coverUpload';

const text = z.string().trim().min(1).max(300);
const capacity = z.number().int().positive().max(2147483647);
const eventInput = z.object({
  organizationId: z.string().trim().min(1).max(100).optional(),
  name: text,
  category: text,
  description: z.string().trim().max(5000).optional(),
  venueName: text,
  venueAddress: text,
  city: z.string().trim().max(100).optional(),
  online: z.boolean().optional(),
  accessFeatures: z.array(z.enum(features)).max(features.length).optional(),
  unavailable: z.array(z.enum(features)).max(features.length).optional(),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  date: text,
  startTime: text,
  endTime: text,
  timeZone: text.default('UTC'),
  totalCapacity: capacity,
  zones: z
    .array(z.object({ name: text, capacity, type: text }))
    .max(500)
    .optional(),
});

async function handlePOST(req: Request) {
  const session = await sessionFor(req);
  if (!session) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const draft = new URL(req.url).searchParams.get('draft') === '1';
  if (!session.user.hasWorkspace && !draft)
    return NextResponse.json({ error: 'Organizer access required' }, { status: 403 });
  try {
    const payload = await readCreation(req);
    const parsed = eventInput.safeParse(payload.event);
    if (!parsed.success)
      return NextResponse.json(
        { error: 'Check the event details and enter a positive total capacity.' },
        { status: 400 },
      );
    const { organizationId, date, startTime, endTime, zones: supplied, ...data } = parsed.data;
    // A single admission checkpoint keeps shift and scan permissions scoped to this event.
    // Older clients can still supply explicit checkpoints.
    const zones = supplied?.length
      ? supplied
      : [{ name: 'General admission', type: 'GENERAL', capacity: data.totalCapacity }];
    if (
      (data.latitude == null) !== (data.longitude == null) ||
      data.unavailable?.some((x) => data.accessFeatures?.includes(x))
    ) {
      return NextResponse.json(
        { error: 'Check the venue coordinates and accessibility information.' },
        { status: 400 },
      );
    }
    const start = venueInstant(date + 'T' + startTime, data.timeZone);
    const end = venueInstant(date + 'T' + endTime, data.timeZone);
    if (!start || !end || end <= start || end.getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'Enter a valid time zone and a future end time after the start.' },
        { status: 400 },
      );
    }
    if (
      zones.reduce((n, z) => n + z.capacity, 0) !== data.totalCapacity ||
      new Set(zones.map((z) => z.name.toLowerCase())).size !== zones.length
    ) {
      return NextResponse.json(
        { error: 'Zone names must be unique and their capacities must add up to the event capacity.' },
        { status: 400 },
      );
    }
    const cover = await prepareCover(payload);
    const image = cover.upload ? createHash('sha256').update(cover.upload.image).digest('hex') : null;
    const eventId = randomUUID();
    const scope = cover.upload
      ? await prisma.$transaction((tx) => destination(tx, session.user, organizationId, draft))
      : null;
    if (cover.upload && !scope)
      return NextResponse.json({ error: 'Select a workspace where you have permission.' }, { status: 403 });
    return await withCover(
      prisma,
      cover.upload,
      { ownerId: session.user.id, eventId, organizationId: scope?.id ?? null },
      (attach) =>
        once(
          req,
          session.user.id,
          'create-event',
          { draft, event: parsed.data, cover: payload.cover, image },
          async (tx) => {
            const workspace = await destination(tx, session.user, organizationId, draft);
            if (!workspace)
              return NextResponse.json(
                { error: 'Select a workspace where you have permission.' },
                { status: 403 },
              );
            await attach(tx, workspace.id);
            const event = await tx.event.create({
              data: {
                id: eventId,
                organizationId: workspace.id,
                ...data,
                ...cover.data,
                ...(cover.upload
                  ? { upload: { create: { asset: { connect: { id: cover.upload.id } } } } }
                  : {}),
                creatorId: session.user.id,
                status: draft ? 'DRAFT' : 'UPCOMING',
                date: new Date(date + 'T00:00:00Z'),
                startTime: start,
                endTime: end,
                zones: { create: zones },
              },
            });
            return NextResponse.json({ event }, { status: 201 });
          },
          async (tx) =>
            !!(await tx.organization.findFirst({
              where: {
                ...workspaceScope(session.user.id, draft ? 'draft' : 'manage'),
                ...(organizationId ? { id: organizationId } : { userId: session.user.id }),
              },
              select: { id: true },
            })),
        ),
    );
  } catch (error) {
    if (error instanceof QuotaError)
      return NextResponse.json({ error: error.message, code: 'STORAGE_LIMIT' }, { status: 409 });
    if (error instanceof CoverError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

export async function POST(req: Request) {
  return api(req, 'write', () => handlePOST(req));
}
