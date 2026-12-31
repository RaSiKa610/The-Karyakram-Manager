import { api } from '@/lib/api/http';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { takeToken } from '@/lib/api/limits';
import { consume, issue, invalidCode } from '@/lib/challenge';
import { sendAccountMail } from '@/lib/accountMail';

const schema = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  action: z.enum(['register', 'login', 'code', 'link', 'verify', 'reset']),
  token: z.string().max(100).optional(),
  password: z.string().max(72).optional(),
  method: z.enum(['link', 'code']).optional(),
});
const fail = (error: string, status = 400) => Response.json({ error }, { status });
async function handlePOST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return fail('Use JSON.');
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Enter a valid email address.');
  const { action, email, token, password, method } = parsed.data;
  if (action === 'verify') {
    if (!token || !(await consume(email, 'code', token))) return fail(invalidCode);
    return Response.json(
      { token: await issue(email, 'reset') },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (action === 'reset') {
    if (!token || !password || password.length < 8 || Buffer.byteLength(password) > 72)
      return fail('Choose a password of at least 8 characters and at most 72 bytes.');
    const done = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (!user) return false;
      await tx.$queryRaw`SELECT user_id FROM "User" WHERE user_id = ${user.id} FOR UPDATE`;
      if (!(await consume(email, method === 'link' ? 'link' : 'reset', token, tx))) return false;
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await bcrypt.hash(password, 12),
          sessionVersion: { increment: 1 },
          emailVerifiedAt: new Date(),
        },
      });
      await tx.authChallenge.deleteMany({ where: { email } });
      return true;
    });
    if (!done) return fail(invalidCode);
    await sendAccountMail(
      email,
      'Your Karyakram password changed',
      'Your password was reset. Previous sessions have been signed out.',
    ).catch(() => {});
    return Response.json({ ok: true });
  }
  const wait =
    (await takeToken('auth:resend:' + email + ':' + action, 1, 30)) ||
    (await takeToken('auth:send:' + email, 12, 3600)) ||
    (await takeToken('auth:total-sends', 100, 3600));
  if (wait)
    return Response.json(
      { error: 'Please wait before requesting another email.' },
      { status: 429, headers: { 'Retry-After': String(wait) } },
    );
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true },
  });
  try {
    if (action === 'register' && existing)
      await sendAccountMail(
        email,
        'Your Karyakram account',
        'You already have an account. Sign in or choose Forgot password to recover it.',
      );
    else if (existing || action === 'register') await issue(email, action);
  } catch {
    return fail('Could not send email. Check the mail service and try again shortly.', 503);
  }
  return Response.json({ ok: true });
}

export async function POST(req: Request) {
  return api(req, 'account', () => handlePOST(req));
}
