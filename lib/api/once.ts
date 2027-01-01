import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { fail, versioned } from './http';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
type Write = (tx: Prisma.TransactionClient) => Promise<Response>;

// The receipt and the domain write share a transaction. Only successes are replayable.
export async function once(
  req: Request,
  actor: string,
  operation: string,
  payload: unknown,
  write: Write,
  canReplay?: (tx: Prisma.TransactionClient) => Promise<boolean>,
) {
  const raw = req.headers.get('idempotency-key');
  if (!raw && !versioned(req)) return prisma.$transaction(write, { timeout: 30000 });
  if (!raw || !/^[-a-zA-Z0-9_.:]{1,128}$/.test(raw))
    return fail('Supply an Idempotency-Key for this operation.', 400, 'INVALID_IDEMPOTENCY_KEY');
  const key = hash(JSON.stringify([actor, operation, raw]));
  const fingerprint = hash(JSON.stringify(payload));
  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key},0))`;
      const receipt = await tx.apiReceipt.findUnique({ where: { key } });
      if (receipt && receipt.expires.getTime() > Date.now()) {
        if (receipt.fingerprint !== fingerprint)
          return fail('This key was used for different input.', 409, 'KEY_REUSED');
        if (canReplay && !(await canReplay(tx))) return fail('Workspace access required.', 403);
        return Response.json(receipt.body, {
          status: receipt.status,
          headers: { 'Idempotency-Replayed': 'true' },
        });
      }
      const response = await write(tx);
      if (!response.ok) return response;
      const data = {
        body: await response.clone().json(),
        status: response.status,
        fingerprint,
        expires: new Date(Date.now() + 86400000),
      };
      await tx.apiReceipt.upsert({ where: { key }, create: { ...data, key }, update: data });
      return response;
    },
    { timeout: 30000 },
  );
}
