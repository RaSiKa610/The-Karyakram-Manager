import { createHash, randomUUID } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { escapeIdentifier as quote, escapeLiteral } from 'pg';
import { digest, history, layout, migrations, prisma, scratch, version } from './database.mjs';

const limits = { daily: 7, weekly: 4, pre: 3 };
const pattern = /^(daily|weekly|pre)-(\d{4}-\d\d-\d\d)T\d{2}-\d{2}-\d{2}-\d{3}Z-[a-f0-9]{8}$/;
const folder = (ctx) => join(ctx.root, 'backups');
const dateKey = (date) => date.toISOString().slice(0, 10);
function week(date) {
  const monday = new Date(date);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return dateKey(monday);
}
export function due(names, now) {
  const days = names.filter((n) => pattern.test(n));
  return ['daily', 'weekly'].filter(
    (kind) =>
      !days.some(
        (n) =>
          n.startsWith(kind + '-') &&
          (kind === 'daily' ? n.slice(6, 16) === dateKey(now) : week(n.slice(7, 17)) === week(now)),
      ),
  );
}
export function expired(names) {
  return Object.entries(limits).flatMap(([kind, count]) =>
    names
      .filter((n) => pattern.test(n) && n.startsWith(kind + '-'))
      .sort()
      .reverse()
      .slice(count),
  );
}
export function list(ctx) {
  const dir = folder(ctx);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (lstatSync(dir).isSymbolicLink()) throw Error('Use a private local backup directory');
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && pattern.test(d.name) && existsSync(join(dir, d.name, 'verified.json')))
    .map((d) => d.name)
    .sort();
}

async function fingerprint(path) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}
const file = (dir, table) => join(dir, table.name + '.csv');
const literal = (path) => escapeLiteral(path.replaceAll('\\', '/'));
const columns = (t) => t.columns.map(quote).join(',');

// The embedded server and launcher share the same local OS account. COPY streams
// data directly to disk, including bytea, JSONB, arrays and embedded newlines.
async function dump(db, t, dir) {
  const path = file(dir, t);
  const result = await db.query(
    'COPY (SELECT ' +
      columns(t) +
      ' FROM public.' +
      quote(t.name) +
      ' ORDER BY ' +
      t.ordering +
      ') TO ' +
      literal(path) +
      " WITH (FORMAT csv, HEADER, ENCODING 'UTF8')",
  );
  return { name: t.name, rows: result.rowCount, sha256: await fingerprint(path) };
}

// Only committed objects are needed for a restore. Staged uploads expire,
// pending variants can be regenerated and legacy bytes remain in SQL.
async function copyMedia(db, tables, source, destination) {
  if (!tables.some((t) => t.name === 'MediaAsset')) return;
  const { rows } = await db.query(
    `SELECT id,files,state FROM "MediaAsset" WHERE state NOT IN ('legacy','staged')`,
  );
  for (const { id, files, state } of rows) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw Error('Invalid media id');
    for (const [variant, entry] of Object.entries(files)) {
      if (!['master', 'thumb', 'mobile', 'desktop', 'original'].includes(variant))
        throw Error('Invalid variant');
      if (state !== 'ready' && ['mobile', 'desktop'].includes(variant)) continue;
      const key = id + '-' + variant + '.bin';
      const input = join(source, 'media', key);
      if (!lstatSync(input).isFile() || lstatSync(input).size !== entry.size)
        throw Error('Missing or damaged media: ' + key);
      let target = input;
      if (destination) {
        mkdirSync(join(destination, 'media'), { recursive: true, mode: 0o700 });
        target = join(destination, 'media', key);
        copyFileSync(input, target);
      }
      if ((await fingerprint(target)) !== entry.sha256) throw Error('Media checksum mismatch: ' + key);
    }
  }
}

async function replay(ctx, dir, keep) {
  const meta = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const n = meta.history.length;
  if (meta.format !== 1 || !n || JSON.stringify(meta.history) !== JSON.stringify(history(n)))
    throw Error('Backup requires its original migration files');
  return scratch(
    ctx,
    async (db, name) => {
      await db.query("SET TIME ZONE 'UTC'");
      for (const m of migrations.slice(0, n)) await db.query(m.sql);
      const tables = await layout(db);
      if (meta.schema !== digest(JSON.stringify(tables)) || tables.length !== meta.files.length)
        throw Error('Database schema differs from migration history. Backup rejected.');
      const check = join(folder(ctx), '.compare-' + randomUUID());
      mkdirSync(check, { mode: 0o700 });
      try {
        for (const [i, t] of tables.entries()) {
          const path = file(dir, t);
          const expected = meta.files[i];
          if (
            t.name !== expected.name ||
            !lstatSync(path).isFile() ||
            (await fingerprint(path)) !== expected.sha256
          )
            throw Error('Backup file mismatch for ' + t.name);
          const result = await db.query(
            'COPY public.' +
              quote(t.name) +
              ' (' +
              columns(t) +
              ') FROM ' +
              literal(path) +
              " WITH (FORMAT csv, HEADER MATCH, ENCODING 'UTF8')",
          );
          if (result.rowCount !== expected.rows) throw Error('Restored row count differs for ' + t.name);
        }
        for (const [i, t] of tables.entries()) {
          if ((await dump(db, t, check)).sha256 !== meta.files[i].sha256)
            throw Error('Restored contents differ for ' + t.name);
        }
        if (keep) for (const m of meta.history) prisma(ctx, name, 'resolve', '--applied', m.name);
        const recovered = keep ? join(ctx.root, '..', name) : undefined;
        try {
          await copyMedia(db, tables, dir, recovered);
        } catch (error) {
          if (recovered) rmSync(recovered, { recursive: true, force: true });
          throw error;
        }
        return { database: name, tables: tables.length };
      } finally {
        rmSync(check, { recursive: true, force: true });
      }
    },
    keep,
  );
}

export async function recover(ctx, id, keep = false) {
  if (!list(ctx).includes(id)) throw Error('Choose a verified backup ID from db:backup');
  const dir = join(folder(ctx), id);
  const seal = JSON.parse(readFileSync(join(dir, 'verified.json'), 'utf8'));
  if (seal.manifest !== (await fingerprint(join(dir, 'manifest.json'))))
    throw Error('Backup manifest changed');
  return replay(ctx, dir, keep);
}

export async function backup(ctx, kind, now = new Date()) {
  if (!Object.hasOwn(limits, kind)) throw Error('Invalid retention class');
  list(ctx);
  const date = now.toISOString();
  const id = kind + '-' + date.replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8);
  const stage = join(folder(ctx), '.pending-' + randomUUID());
  mkdirSync(stage, { mode: 0o700 });
  const { db } = ctx;
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const files = [];
    try {
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      const tables = await layout(db);
      const { applied, baseline } = await version(db, tables);
      if (!tables.length) throw Error('No application tables to back up');
      for (const t of tables) files.push(await dump(db, t, stage));
      await copyMedia(db, tables, ctx.root, stage);
      const meta = {
        format: 1,
        date,
        history: history(applied || baseline),
        schema: digest(JSON.stringify(tables)),
        files,
      };
      writeFileSync(join(stage, 'manifest.json'), JSON.stringify(meta, null, 2), { mode: 0o600 });
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
    await replay(ctx, stage, false);
    writeFileSync(
      join(stage, 'verified.json'),
      JSON.stringify({ manifest: await fingerprint(join(stage, 'manifest.json')) }),
      { mode: 0o600 },
    );
    renameSync(stage, join(folder(ctx), id));
    console.log('Restored and verified', id, files.length, 'tables');
    // Rotate only this class after its replacement has passed a complete restore.
    for (const old of expired(list(ctx)).filter((n) => n.startsWith(kind + '-'))) {
      const p = join(folder(ctx), old);
      if (!lstatSync(p).isDirectory()) throw Error('Unexpected backup path');
      rmSync(p, { recursive: true });
    }
    return id;
  } catch (error) {
    rmSync(stage, { recursive: true, force: true });
    throw error;
  }
}
export async function scheduled(ctx, now = new Date()) {
  for (const kind of due(list(ctx), now)) await backup(ctx, kind, now);
}
