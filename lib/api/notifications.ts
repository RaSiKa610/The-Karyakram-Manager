import { Client } from 'pg';
type Handler = (kind: string) => void;
type Bus = {
  idle?: ReturnType<typeof setTimeout>;
  shutdown: () => void;
  ready: Promise<unknown>;
  subscribers: Map<string, Set<Handler>>;
};
const root = globalThis as typeof globalThis & { karyakramBus?: Bus };
// One PostgreSQL connection per web process. Cross-process changes arrive after commit.
function connect() {
  const client = new Client({ connectionString: process.env.DATABASE_URL!, connectionTimeoutMillis: 3500 });
  const bus: Bus = { shutdown: reset, ready: Promise.resolve(), subscribers: new Map() };
  root.karyakramBus = bus;
  function reset() {
    if (root.karyakramBus !== bus) return;
    clearTimeout(bus.idle);
    delete root.karyakramBus;
    for (const listeners of bus.subscribers.values())
      for (const listener of listeners) listener('disconnect');
    void client.end().catch(() => {});
  }
  client.on('error', reset).on('end', reset);
  client.on('notification', (msg) => {
    try {
      const [id, kind] = JSON.parse(msg.payload || '');
      bus.subscribers.get(id)?.forEach((fn) => fn(kind));
    } catch {
      /* Ignore malformed hints. */
    }
  });
  bus.ready = client
    .connect()
    .then(() => client.query('LISTEN karyakram_changes'))
    .catch((e) => {
      reset();
      throw e;
    });
  return bus;
}
export async function subscribe(id: string, handler: Handler) {
  const bus = root.karyakramBus ?? connect();
  await bus.ready;
  if (bus !== root.karyakramBus) throw Error('Listener unavailable');
  clearTimeout(bus.idle);
  const group = bus.subscribers.get(id) ?? new Set<Handler>();
  group.add(handler);
  bus.subscribers.set(id, group);
  return () => {
    group.delete(handler);
    if (!group.size) bus.subscribers.delete(id);
    if (!bus.subscribers.size && root.karyakramBus === bus) bus.idle = setTimeout(bus.shutdown, 15000);
  };
}
