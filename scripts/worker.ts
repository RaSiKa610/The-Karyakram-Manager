import { PrismaClient } from '@prisma/client';
import { processJobs } from '../lib/jobs/outbox';
import { setTimeout as wait } from 'node:timers/promises';
const db = new PrismaClient();
async function run() {
  let nextCleanup = 0;
  let delay = 2000;
  do {
    try {
      await processJobs(db, 100);
      if (Date.now() >= nextCleanup) {
        await db.apiReceipt.deleteMany({ where: { expires: { lt: new Date() } } });
        await db.apiBucket.deleteMany({ where: { touched: { lt: new Date(Date.now() - 86400000) } } });
        nextCleanup = Date.now() + 3600000;
      }
      delay = 2000;
    } catch (error) {
      if (process.argv.includes('--once')) throw error;
      console.error('Notification processing paused. Retrying.');
      delay = Math.min(60000, delay * 2);
    }
    if (process.argv.includes('--once')) return;
    await wait(delay);
  } while (true);
}
run()
  .catch(() => {
    console.error('Unable to process notifications');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
