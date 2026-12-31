import { createHmac } from 'node:crypto';
import { prisma } from '../prisma';

// [burst capacity, seconds to fully refill]. Use one bucket across API versions.
export const policies = {
  browse: [180, 60],
  write: [45, 60],
  book: [6, 60],
  scan: [120, 60],
  stream: [8, 60],
  account: [40, 60],
} as const;
export type Policy = keyof typeof policies;
export async function takeToken(subject: string, capacity: number, seconds: number) {
  const key = createHmac('sha256', process.env.NEXTAUTH_SECRET!).update(subject).digest('hex');
  const refill = capacity / seconds;
  // A conflicting writer waits for the row lock, then calculates credit from the latest row.
  const [bucket] = await prisma.$queryRaw<{ tokens: number; consumed: boolean }[]>`
 INSERT INTO "ApiBucket" AS b(key,tokens,touched,consumed)
 VALUES (${key},${capacity - 1},clock_timestamp(),TRUE)
 ON CONFLICT(key) DO UPDATE SET (tokens,touched,consumed)=(
 SELECT credit-CASE WHEN credit>=1 THEN 1 ELSE 0 END,instant,credit>=1
 FROM (SELECT LEAST(${capacity}::float8,b.tokens+EXTRACT(EPOCH FROM (instant-b.touched))*${refill}::float8) AS credit,instant
 FROM (SELECT greatest(b.touched,date_trunc('milliseconds',clock_timestamp())) AS instant) AS t) AS balance)
 RETURNING tokens,consumed`;
  return bucket.consumed ? 0 : Math.max(1, Math.ceil((1 - bucket.tokens) / refill));
}
