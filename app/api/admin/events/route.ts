import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { destination } from '@/lib/organizations/policy';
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
    .min(1)
    .max(500),
});

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });
  const draft = new URL(req.url).searchParams.get('draft') === '1';
  if (!session.user.hasWorkspace && !draft)
    return NextResponse.json({ error: 'Organizer access required' }, { status: 403 });
  try {
    const payload = await readCreation(req);
    const parsed = eventInput.safeParse(payload.event);
    if (!parsed.success)
      return NextResponse.json(
        { error: 'Check event fields and include at least one zone with positive capacity.' },
        { status: 400 },
      );
    const { organizationId, date, startTime, endTime, zones, ...data } = parsed.data;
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
    const event = await prisma.$transaction(async (tx) => {
      const workspace = await destination(tx, session.user, organizationId, draft);
      if (!workspace) return null;
      return tx.event.create({
        data: {
          organizationId: workspace.id,
          ...data,
          ...cover.data,
          ...(cover.upload ? { upload: { create: cover.upload } } : {}),
          creatorId: session.user.id,
          status: draft ? 'DRAFT' : 'UPCOMING',
          date: new Date(date + 'T00:00:00Z'),
          startTime: start,
          endTime: end,
          zones: { create: zones },
        },
      });
    });
    if (!event)
      return NextResponse.json({ error: 'Select a workspace where you have permission.' }, { status: 403 });
    return NextResponse.json({ event }, { status: 201 });
  } catch (error) {
    if (error instanceof CoverError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
