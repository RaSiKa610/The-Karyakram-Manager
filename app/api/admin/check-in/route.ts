import { api, sessionFor, fail } from '@/lib/api/http';
import { once } from '@/lib/api/once';
import { gateScope } from '@/lib/access';
import { scan, admission } from '@/lib/registrations/gate';
import { BookingError } from '@/lib/registrations/rules';
export async function POST(req: Request) {
  return api(req, 'scan', async () => {
    const session = await sessionFor(req);
    if (!session) return fail('Unauthorized', 401);
    const parsed = admission.safeParse(await req.json());
    if (!parsed.success) return fail('Select a zone and enter a ticket code.', 400);
    const { eventId, zoneId } = parsed.data;
    const allowed = async () => {
      const scope = await gateScope(session.user, eventId, new Date());
      return !!scope && (!scope.id || scope.id.in.includes(zoneId));
    };
    if (!(await allowed()))
      return fail('Check-in requires organizer access or an active shift in this zone.', 403);
    try {
      return await once(
        req,
        session.user.id,
        'scan',
        parsed.data,
        async (tx) => Response.json(await scan(tx, session.user.id, parsed.data)),
        allowed,
      );
    } catch (e) {
      if (e instanceof BookingError) return fail(e.message, e.status);
      throw e;
    }
  });
}
