import { getServerSession, type Session } from 'next-auth';
import { authOptions } from '../auth';
import { policies, takeToken, type Policy } from './limits';

const errors: Record<number, string> = {
  400: 'INVALID_REQUEST',
  401: 'SIGN_IN_REQUIRED',
  403: 'ACCESS_DENIED',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA',
  429: 'RATE_LIMITED',
  500: 'SERVER_ERROR',
  503: 'UNAVAILABLE',
};
export function versioned(req: Request) {
  return new URL(req.url).pathname.startsWith('/api/v1/');
}
export function page(data: object, meta: object) {
  return Response.json({ data, meta }, { headers: { 'X-Page-Result': '1' } });
}
export function fail(message: string, status = 400, code?: string) {
  return Response.json({ error: message, code }, { status });
}
const sessions = new WeakMap<Request, Promise<Session | null>>();
export function sessionFor(req: Request) {
  let session = sessions.get(req);
  if (!session) {
    session = getServerSession(authOptions);
    sessions.set(req, session);
  }
  return session;
}
async function format(req: Request, res: Response) {
  if (!versioned(req)) return res;
  if (res.ok && res.body && !res.headers.get('content-type')?.includes('json')) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', 'private, no-store');
  const paged = headers.get('X-Page-Result');
  headers.delete('X-Page-Result');
  const value = res.body ? await res.json() : null;
  const status = res.status === 204 ? 200 : res.status;
  if (status === 429 && !headers.has('Retry-After')) headers.set('Retry-After', '30');
  const body = res.ok
    ? { success: true, ...(paged ? value : { data: value }) }
    : {
        success: false,
        error: {
          code: value?.code ?? errors[status] ?? 'REQUEST_FAILED',
          message:
            status >= 500
              ? 'Service unavailable. Please try again.'
              : (value?.error ?? errors[status] ?? 'Request failed.'),
          ...(status === 429 ? { retryAfter: Number(headers.get('Retry-After')) } : {}),
        },
      };
  return Response.json(body, { status, headers });
}
export async function api(req: Request, policy: Policy, handler: () => Promise<Response>) {
  try {
    const session = policy === 'account' ? null : await sessionFor(req);
    // Forwarded IPs are usable only behind a proxy that replaces this header.
    const source = process.env.TRUST_PROXY === '1' ? req.headers.get('x-real-ip')?.slice(0, 64) : null;
    const actor = session?.user.id ?? 'anonymous:' + (source || 'local');
    const [capacity, seconds] = policies[policy];
    const retry = await takeToken(policy + ':' + actor, capacity, seconds);
    if (retry)
      return format(
        req,
        Response.json(
          { error: 'Too many requests. Please wait before retrying.' },
          { status: 429, headers: { 'Retry-After': String(retry) } },
        ),
      );
    return await format(req, await handler());
  } catch (e) {
    if (e instanceof SyntaxError) return format(req, fail('Invalid JSON.'));
    console.error('API request failed', policy, e instanceof Error ? e.name : 'Unknown error');
    return format(req, fail('Request failed.', 500));
  }
}
