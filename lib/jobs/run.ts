import { refreshDiscovery } from '../discovery/refresh';
import { sweep } from '../media/assets';
import { processMedia } from '../media/process';
import type { PrismaClient } from '@prisma/client';
import { processJobs } from './outbox';
import { setTimeout as wait } from 'node:timers/promises';

async function loop(task: () => Promise<void>, interval: number, once: boolean) {
  let delay = interval;
  do {
    try {
      await task();
      delay = interval;
    } catch (error) {
      if (once) throw error;
      console.error('Job processing paused. Retrying.');
      delay = Math.min(60000, delay * 2);
    }
    if (once) return;
    await wait(delay);
  } while (true);
}

// An unavailable object store must never hold up registration confirmations.
export async function runJobs(db: PrismaClient, once = false) {
  await Promise.all([
    loop(() => processJobs(db, 100), 2000, once),
    loop(() => processMedia(db), 2000, once),
    loop(() => refreshDiscovery(db), 15 * 60000, once),
    loop(
      async () => {
        await db.apiReceipt.deleteMany({ where: { expires: { lt: new Date() } } });
        await db.apiBucket.deleteMany({ where: { touched: { lt: new Date(Date.now() - 86400000) } } });
        await sweep(db);
      },
      3600000,
      once,
    ),
  ]);
}
