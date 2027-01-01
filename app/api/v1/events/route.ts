import { api, fail, page, sessionFor } from '@/lib/api/http';
import { discover, discoveryQuery, QueryError } from '@/lib/discovery/query';
import { parse } from '@/components/events/model';

function search(req: Request) {
  return api(req, 'browse', async () => {
    const params = new URL(req.url).searchParams;
    if (params.has('page')) return fail('Use a cursor to load more events.');
    if (req.method === 'POST' && !req.headers.get('content-type')?.startsWith('application/json'))
      return fail('Expected JSON.', 415);
    const body =
      req.method === 'POST'
        ? await req.json()
        : { filters: parse(params), limit: Number(params.get('limit') ?? 24), cursor: params.get('cursor') };
    const query = discoveryQuery.safeParse(body);
    if (!query.success) return fail('Check your filters, location or search length.');
    try {
      const { meta, ...data } = await discover(query.data, (await sessionFor(req))?.user.id);
      return page(data, meta);
    } catch (error) {
      if (error instanceof QueryError) return fail(error.message);
      throw error;
    }
  });
}
export const GET = search;
export const POST = search;
