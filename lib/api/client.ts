// JSON endpoints share one decoder. Image downloads, NextAuth and SSE use their own protocols.
const keys = new Map<string, { key: string; until: number }>();
function signature(url: string, body: BodyInit | null | undefined) {
  if (body instanceof FormData)
    return (
      url +
      JSON.stringify(
        [...body.entries()].map(([k, v]) => [
          k,
          typeof v === 'string' ? v : [v.name, v.size, v.lastModified],
        ]),
      )
    );
  return url + String(body ?? '');
}
export async function apiFetch(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  const protectedWrite =
    init.method === 'POST' &&
    (/\/book$/.test(url) ||
      /^\/api\/v1\/admin\/(events|check-in|staff\/invite|staff\/duty|broadcast)(\?|$)/.test(url));
  const intent = protectedWrite ? signature(url, init.body) : null;
  if (intent) {
    const now = Date.now();
    for (const [k, v] of keys) if (v.until < now) keys.delete(k);
    const key = keys.get(intent)?.key ?? crypto.randomUUID();
    keys.set(intent, { key, until: now + 300000 });
    headers.set('Idempotency-Key', key);
  }
  const send = async () => {
    const response = await fetch(url, { ...init, headers });
    const envelope = await response.json();
    if (typeof envelope.success !== 'boolean') throw Error('Unexpected response. Please refresh.');
    if (
      intent &&
      keys.get(intent)?.key === headers.get('Idempotency-Key') &&
      response.status < 500 &&
      response.status !== 429
    )
      keys.delete(intent);
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      meta: envelope.meta,
      json: async () => (response.ok ? envelope.data : { ...envelope.error, error: envelope.error.message }),
    };
  };
  try {
    return await send();
  } catch (error) {
    if (!protectedWrite || init.signal?.aborted || !navigator.onLine) throw error;
    // The server may already have committed the first request.
    return send();
  }
}
