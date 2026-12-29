import { layout, migrations, prisma, version } from './database.mjs';
import { backup } from './backups.mjs';

export async function migrate(ctx) {
  const tables = await layout(ctx.db);
  const { applied, baseline } = await version(ctx.db, tables);
  if (applied === migrations.length) return;
  // The first install has no application data. Every other transition must
  // successfully restore the current schema and data before Prisma may write.
  if (tables.length) await backup(ctx, 'pre');
  for (const m of migrations.slice(0, baseline)) prisma(ctx, ctx.db.database, 'resolve', '--applied', m.name);
  prisma(ctx, ctx.db.database, 'deploy');
  const current = await version(ctx.db, await layout(ctx.db));
  if (current.applied !== migrations.length) throw Error('Database migration did not finish');
}
