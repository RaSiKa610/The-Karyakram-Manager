import { Client, escapeIdentifier } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';

export const migrations = readdirSync('prisma/migrations', { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()
  .map((name) => {
    if (!/^\d+_[a-z0-9_]+$/.test(name)) throw Error('Unexpected migration name');
    const sql = readFileSync('prisma/migrations/' + name + '/migration.sql', 'utf8');
    return { name, sql, checksum: digest(sql) };
  });

export function digest(data) {
  return createHash('sha256').update(data).digest('hex');
}
export function history(count) {
  return migrations.slice(0, count).map(({ name, checksum }) => ({ name, checksum }));
}

export function config(mode = 'demo') {
  const ports = { demo: 55488, test: 55489, reliability: 55490, staging: 55491 };
  if (!Object.hasOwn(ports, mode)) throw Error('Unknown local database');
  const root = resolve('.local', mode);
  const { db: password } = JSON.parse(readFileSync(resolve(root, 'credentials.json'), 'utf8'));
  return {
    root,
    options: {
      host: '127.0.0.1',
      port: ports[mode],
      user: 'localdemo',
      password,
      database: 'postgres',
      connectionTimeoutMillis: 5000,
    },
  };
}

export async function withDatabase(mode, fn) {
  const ctx = config(mode);
  const db = new Client(ctx.options);
  await db.connect();
  try {
    const {
      rows: [row],
    } = await db.query(
      "SELECT current_setting('data_directory') AS dir,pg_try_advisory_lock(7201440) AS locked",
    );
    if (realpathSync(row.dir) !== realpathSync(resolve(ctx.root, 'data')))
      throw Error('Unexpected database directory');
    if (!row.locked) throw Error('Database maintenance already running');
    return await fn({ ...ctx, db });
  } finally {
    await db.end();
  }
}

// Only locally generated database names can be created or dropped here.
export async function scratch(ctx, fn, keep = false) {
  const name = (keep ? 'recovered_' : 'verify_') + randomUUID().replaceAll('-', '');
  const db = new Client({ ...ctx.options, database: name });
  await ctx.db.query('CREATE DATABASE ' + escapeIdentifier(name) + ' TEMPLATE template0');
  let success = false;
  try {
    await db.connect();
    const result = await fn(db, name);
    success = true;
    return result;
  } finally {
    await db.end();
    if (!keep || !success) await ctx.db.query('DROP DATABASE ' + escapeIdentifier(name));
  }
}

export function prisma(ctx, database, ...args) {
  const { user, password, port } = ctx.options;
  const url =
    'postgresql://' + user + ':' + encodeURIComponent(password) + '@127.0.0.1:' + port + '/' + database;
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', ...args], {
    windowsHide: true,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
}

export async function layout(db) {
  const { rows } = await db.query(`
 SELECT c.relname AS name,
 array_agg(a.attname::text ORDER BY a.attname) AS columns,
 array_agg(format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull||':'||coalesce(pg_get_expr(d.adbin,d.adrelid),'') ORDER BY a.attname) AS types,
 ARRAY(SELECT DISTINCT r.confrelid::regclass::text FROM pg_constraint r WHERE r.conrelid=c.oid AND r.contype='f') AS parents,
 ARRAY(SELECT pg_get_constraintdef(r.oid) FROM pg_constraint r WHERE r.conrelid=c.oid ORDER BY 1) AS constraints,
 ARRAY(SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i WHERE i.indrelid=c.oid ORDER BY 1) AS indexes,
 (SELECT string_agg(quote_ident(a2.attname),',' ORDER BY a2.attname) FROM pg_index i JOIN pg_attribute a2 ON a2.attrelid=i.indrelid AND a2.attnum=ANY(i.indkey) WHERE i.indrelid=c.oid AND i.indisprimary) AS ordering
 FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid
 LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
 WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relname<>'_prisma_migrations' AND a.attnum>0 AND NOT a.attisdropped
 GROUP BY c.oid ORDER BY c.relname`);
  const sorted = [];
  while (rows.length) {
    const n = rows.findIndex((t) =>
      t.parents.every((p) => sorted.some((x) => escapeIdentifier(x.name) === p || x.name === p)),
    );
    if (n === -1) throw Error('Backup requires acyclic table dependencies');
    const [t] = rows.splice(n, 1);
    if (!/^[A-Za-z][A-Za-z_0-9]*$/.test(t.name) || !t.ordering)
      throw Error('Unsupported table in local schema');
    delete t.parents;
    sorted.push(t);
  }
  return sorted;
}

export async function version(db, tables) {
  const {
    rows: [{ tracked }],
  } = await db.query(`SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS tracked`);
  if (!tracked) {
    if (!tables.length) return { applied: 0, baseline: 0 };
    const event = tables.find((t) => t.name === 'Event');
    if (!event) throw Error('Unrecognized local schema');
    const workspace = event.columns.includes('organization_id');
    const partial = tables.some((t) => t.indexes.some((i) => i.includes('Registration_active_per_user')));
    return { applied: 0, baseline: workspace ? (partial ? 3 : 2) : 1 };
  }
  const { rows } = await db.query(
    'SELECT migration_name AS name,checksum,finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL ORDER BY migration_name',
  );
  if (
    rows.some(
      ({ name, checksum, finished_at }, i) =>
        !finished_at || migrations[i]?.name !== name || migrations[i].checksum !== checksum,
    )
  )
    throw Error('Incomplete or changed migration history. Inspect before continuing.');
  if (!rows.length && tables.length) throw Error('Incomplete migration baseline');
  return { applied: rows.length, baseline: 0 };
}
