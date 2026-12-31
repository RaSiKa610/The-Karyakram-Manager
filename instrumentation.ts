export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { prisma } = await import('./lib/prisma');
  const { checkEnvironment } = await import('./lib/environment');
  await checkEnvironment(prisma);
  if (process.env.APP_ENV === 'staging' || process.env.APP_ENV === 'production') {
    const { runJobs } = await import('./lib/jobs/run');
    void runJobs(prisma);
  }
}
