import { prisma } from '../prisma';
import { managedEvents, type Actor } from '../organizations/policy';
import { subscribe } from './notifications';
import { fail } from './http';
import { z } from 'zod';
const viewSchema = z.enum(['operations', 'staff', 'attendee']);
type View = z.infer<typeof viewSchema>;
const openStreams = new Map<string, number>();
const minutes = (name: string, defaultMinutes: number) => {
  const n = Number(process.env[name] ?? defaultMinutes);
  return (Number.isFinite(n) && n >= 0 && n <= 1440 ? n : defaultMinutes) * 60000;
};
async function access(user: Actor, id: string, view: View) {
  if (Date.now() >= user.validUntil) return null;
  const scope =
    view === 'operations'
      ? managedEvents(user)
      : view === 'staff'
        ? { staffAssignments: { some: { staffId: user.id, status: 'ACCEPTED' } } }
        : { registrations: { some: { userId: user.id, status: 'APPROVED' } } };
  const [account, event] = await Promise.all([
    prisma.user.findFirst({
      where: { id: user.id, sessionVersion: user.sessionVersion, role: user.role },
      select: { id: true },
    }),
    prisma.event.findFirst({
      where: { id, AND: [scope], status: { in: ['UPCOMING', 'ONGOING'] } },
      select: { startTime: true, endTime: true },
    }),
  ]);
  if (!account || !event) return null;
  const begin = +event.startTime - (view === 'attendee' ? 0 : minutes('LIVE_SETUP_MINUTES', 60));
  const end = +event.endTime + minutes('LIVE_CLOSE_MINUTES', 30);
  const now = Date.now();
  return {
    active: now >= begin && now < end,
    begin,
    end: Math.min(end, user.validUntil),
    streaming: process.env.LIVE_SSE !== 'off',
  };
}
export async function updates(req: Request, user: Actor, id: string, stream: boolean) {
  const p = new URL(req.url).searchParams;
  const parsed = viewSchema.safeParse(p.get('view'));
  if (!parsed.success) return fail('Choose an event view.');
  const view = parsed.data;
  const state = await access(user, id, view);
  if (!state) return fail('This event feed is unavailable.', 403);
  if (!stream) {
    const latest = await prisma.broadcast.findFirst({
      where: { eventId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, type: true, message: true, createdAt: true },
    });
    return Response.json({ ...state, latest });
  }
  if (!state.streaming) return fail('Use polling.', 503, 'STREAM_DISABLED');
  if (!state.active) return fail('Outside the live window.', 409, 'OUTSIDE_LIVE_WINDOW');
  const count = openStreams.get(user.id) ?? 0;
  if (count >= 3) return fail('Too many active event views.', 429);
  openStreams.set(user.id, count + 1);
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false,
        checking = false,
        pending = false,
        alerts = true;
      let heartbeat: ReturnType<typeof setInterval> | undefined,
        flush: ReturnType<typeof setTimeout> | undefined,
        end: ReturnType<typeof setTimeout> | undefined;
      let release: (() => void) | undefined;
      const encoder = new TextEncoder();
      function close() {
        if (closed) return;
        closed = true;
        req.signal.removeEventListener('abort', close);
        clearInterval(heartbeat);
        clearTimeout(flush);
        clearTimeout(end);
        release?.();
        const left = (openStreams.get(user.id) ?? 1) - 1;
        if (left > 0) openStreams.set(user.id, left);
        else openStreams.delete(user.id);
        try {
          controller.close();
        } catch {
          /* cancelled */
        }
      }
      stop = close;
      function send(data: string) {
        if (closed) return;
        if ((controller.desiredSize ?? 0) <= 0) {
          close();
          return;
        }
        controller.enqueue(encoder.encode(data));
      }
      async function refresh() {
        if (closed || checking) return;
        checking = true;
        try {
          const current = await access(user, id, view);
          if (!current?.active || !current.streaming) {
            close();
            return;
          }
          if (pending) {
            pending = false;
            send('event: change\ndata: ' + JSON.stringify({ refresh: true, alerts }) + '\n\n');
            alerts = false;
          } else send(': keepalive\n\n');
        } catch {
          close();
        } finally {
          checking = false;
        }
      }
      function hint(kind: string) {
        if (kind === 'disconnect') {
          close();
          return;
        }
        if (view === 'attendee' && !['Event', 'Broadcast'].includes(kind)) return;
        if (kind === 'Broadcast' || kind === 'StaffDuty') alerts = true;
        pending = true;
        if (!flush)
          flush = setTimeout(() => {
            flush = undefined;
            void refresh();
          }, 1000);
      }
      req.signal.addEventListener('abort', close, { once: true });
      if (req.signal.aborted) {
        close();
        return;
      }
      try {
        release = await subscribe(id, hint);
        if (closed) {
          release();
          return;
        }
        end = setTimeout(close, Math.max(0, state.end - Date.now()));
        heartbeat = setInterval(() => void refresh(), 15000);
        // Re-read on connection and reconnection, including changes during subscription.
        pending = true;
        await refresh();
      } catch {
        close();
      }
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
