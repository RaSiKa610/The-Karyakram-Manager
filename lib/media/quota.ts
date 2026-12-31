import type { Prisma } from '@prisma/client';

export class QuotaError extends Error {}
export const MB = 1024 * 1024;
function bytes(key: string, fallback?: number) {
  const value = Math.floor(Number(process.env[key] || fallback) * MB);
  if (!Number.isSafeInteger(value) || value < 1) throw Error('Configure a positive ' + key);
  return value;
}
export function limits() {
  return {
    global: bytes('MEDIA_GLOBAL_MB', process.env.APP_ENV === 'production' ? undefined : 1024),
    organization: bytes('MEDIA_ORGANIZATION_MB', 50),
    event: bytes('MEDIA_EVENT_MB', 15),
    image: bytes('MEDIA_IMAGE_MB', 5),
    document: bytes('MEDIA_DOCUMENT_MB', 10),
  };
}
export type Scope = { organizationId: string | null; eventId: string | null };
export async function usage(tx: Prisma.TransactionClient, scope: Scope) {
  const [row] = await tx.$queryRaw<{ total: bigint; org: bigint | null; event: bigint | null }[]>`
 SELECT COALESCE(SUM(bytes),0) AS total,
 SUM(bytes) FILTER (WHERE "organizationId"=${scope.organizationId}) AS org,
 SUM(bytes) FILTER (WHERE "eventId"=${scope.eventId}) AS event FROM "MediaAsset"`;
  const cap = limits();
  const stop = Math.floor(cap.global * 0.9);
  const remaining = Math.max(
    0,
    Math.min(
      stop - Number(row.total),
      scope.organizationId ? cap.organization - Number(row.org) : Infinity,
      scope.eventId ? cap.event - Number(row.event) : Infinity,
    ),
  );
  return {
    used: Number(row.total),
    remaining,
    warning: Number(row.total) >= cap.global * 0.75,
    blocked: remaining === 0,
  };
}

// Reservations, retained files and live files share one ledger. Call inside a
// READ COMMITTED transaction and commit the new byte count before releasing it.
export async function reserve(tx: Prisma.TransactionClient, scope: Scope, additional: number) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(7201441)`;
  const current = await usage(tx, scope);
  if (additional > current.remaining)
    throw new QuotaError('Storage limit reached. Choose a smaller file or use a built-in theme.');
  if (current.used + additional >= limits().global * 0.75)
    console.warn('Media storage has reached 75% of capacity.');
}
