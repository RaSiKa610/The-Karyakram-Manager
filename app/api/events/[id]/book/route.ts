import { api, sessionFor, fail } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { bookEvent } from '@/lib/registrations/book';
import { command, BookingError } from '@/lib/registrations/rules';
import { managedEvents } from '@/lib/organizations/policy';
import type { Prisma } from '@prisma/client';
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(req, 'book', async () => {
    const session = await sessionFor(req);
    if (!session) return fail('Sign in to register', 401);
    const { id } = await ctx.params;
    const body = await req.text();
    const input = command.safeParse(body ? JSON.parse(body) : {});
    if (!input.success) return fail('Check registration details.', 400);
    const c = input.data;
    const admin = ['configure', 'approve', 'reject', 'revoke', 'cancelEvent'].includes(c.action);
    const allowed = async (tx: Prisma.TransactionClient) =>
      !admin ||
      !!(await tx.event.findFirst({ where: { id, ...managedEvents(session.user) }, select: { id: true } }));
    try {
      return await once(
        req,
        session.user.id,
        'book',
        { id, c },
        async (tx) => {
          if (!(await allowed(tx))) return fail('Organizer access required', 403);
          return Response.json(await bookEvent(tx, session.user.id, id, c, admin), {
            status: c.action === 'book' ? 201 : 200,
          });
        },
        allowed,
      );
    } catch (e) {
      if (e instanceof BookingError) return fail(e.message, e.status);
      throw e;
    }
  });
}
