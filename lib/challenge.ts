import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { prisma } from './prisma';
import { sendAccountMail } from './accountMail';
import type { Prisma } from '@prisma/client';

export type Purpose = 'register' | 'login' | 'code' | 'link' | 'reset';
function digest(key: string, value: string) {
  if (!process.env.NEXTAUTH_SECRET) throw Error('Missing session secret');
  return createHmac('sha256', process.env.NEXTAUTH_SECRET)
    .update(key + '|' + value)
    .digest('hex');
}
export async function allowed(key: string, limit: number, seconds: number) {
  const id = digest('limit', key);
  await prisma.authLimit.deleteMany({ where: { until: { lte: new Date() } } });
  const row = await prisma.authLimit.upsert({
    where: { key: id },
    update: { count: { increment: 1 } },
    create: { key: id, until: new Date(Date.now() + seconds * 1000) },
  });
  return row.count <= limit;
}
export async function issue(email: string, purpose: Purpose) {
  const token =
    purpose === 'link' || purpose === 'reset'
      ? randomBytes(32).toString('hex')
      : randomInt(100000, 1000000).toString();
  const key = purpose + ':' + email;
  const values = {
    digest: digest(key, token),
    attempts: 0,
    issuedAt: new Date(),
    expiresAt: new Date(Date.now() + 600000),
  };
  await prisma.authChallenge.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await prisma.authChallenge.upsert({ where: { key }, create: { key, email, ...values }, update: values });
  if (purpose === 'reset') return token;
  const action =
    purpose === 'register' ? 'verify your email' : purpose === 'login' ? 'sign in' : 'reset your password';
  const content =
    purpose === 'link'
      ? 'Open this link to reset your password: ' +
        new URL('/forgot-password#' + new URLSearchParams({ email, token }), process.env.NEXTAUTH_URL).href
      : 'Use ' + token + ' to ' + action + '.';
  await sendAccountMail(
    email,
    purpose === 'link' ? 'Karyakram password reset' : 'Your Karyakram verification code',
    content + '\n\nThis expires in 10 minutes and works once. If you did not request it, ignore this email.',
  );
  return null;
}
// The conditional delete is the single-use check, including concurrent requests.
export async function consume(
  email: string,
  purpose: Purpose,
  value: string,
  tx: Prisma.TransactionClient = prisma,
) {
  const key = purpose + ':' + email;
  const where = { key, attempts: { lt: 5 }, expiresAt: { gt: new Date() } };
  const used = await tx.authChallenge.deleteMany({ where: { ...where, digest: digest(key, value) } });
  if (!used.count) await tx.authChallenge.updateMany({ where, data: { attempts: { increment: 1 } } });
  return used.count === 1;
}
export const invalidCode = 'This code or link is incorrect or expired. Request a new one if needed.';
