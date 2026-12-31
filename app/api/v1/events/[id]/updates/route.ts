import { api, sessionFor, fail } from '@/lib/api/http';
import { updates } from '@/lib/api/live';
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const stream = !!req.headers.get('accept')?.includes('text/event-stream');
  return api(req, stream ? 'stream' : 'browse', async () => {
    const session = await sessionFor(req);
    if (!session) return fail('Sign in first.', 401);
    return updates(req, session.user, (await params).id, stream);
  });
}
