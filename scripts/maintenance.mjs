import { withDatabase } from './database.mjs';
import { scheduled, list, recover } from './backups.mjs';
import { migrate } from './prepare-local.mjs';

const [action, id] = process.argv.slice(2);
try {
  await withDatabase('demo', async (ctx) => {
    if (action === 'migrate') return migrate(ctx);
    if (action === 'backup') {
      await scheduled(ctx);
      console.log('Verified backups', list(ctx));
      return;
    }
    if (action === 'restore' || action === 'verify') {
      const keep = action === 'restore';
      const { database, tables } = await recover(ctx, id, keep);
      console.log('Validated', tables, 'tables.');
      if (keep)
        console.log(
          'Recovered copy on port 55488 in database',
          database,
          'with MEDIA_RECOVERY_DIR=' + database,
        );
      return;
    }
    throw Error('Choose backup, verify, restore or migrate.');
  });
} catch (error) {
  console.error(error.code === 'ECONNREFUSED' ? 'Start the local demo database first.' : error.message);
  process.exitCode = 1;
}
