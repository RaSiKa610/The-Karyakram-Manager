import { PrismaClient } from '@prisma/client';
import { runJobs } from '../lib/jobs/run';
import { checkEnvironment } from '../lib/environment';
const db = new PrismaClient();
checkEnvironment(db)
  .then(() => runJobs(db, process.argv.includes('--once')))
  .catch(() => {
    console.error('Unable to process jobs');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
