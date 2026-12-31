import { api } from '@/lib/api/http';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { consume, invalidCode } from '@/lib/challenge';

const registration = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^(?:[+]?[0-9 ()-]{7,30})?$/)
    .nullish(),
  password: z
    .string()
    .min(8)
    .refine((s) => Buffer.byteLength(s) <= 72),
  code: z.string().regex(/^\d{6}$/),
  intent: z.enum(['ATTEND', 'ORGANIZE', 'BOTH']).default('ATTEND'),
  role: z.literal('ATTENDEE').optional(),
});
async function handlePOST(req: Request) {
  const parsed = registration.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: 'Check your account details and verification code.' }, { status: 400 });
  const { password, code, phone, ...data } = parsed.data;
  try {
    const user = await prisma.$transaction(async (tx) => {
      if (!(await consume(data.email, 'register', code, tx))) return null;
      return tx.user.create({
        data: {
          ...data,
          phone: phone || null,
          passwordHash: await bcrypt.hash(password, 12),
          emailVerifiedAt: new Date(),
          role: 'ATTENDEE',
        },
        select: { id: true, email: true, role: true },
      });
    });
    if (!user) return Response.json({ error: invalidCode }, { status: 400 });
    return Response.json({ user }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      return Response.json({ error: 'Email or phone number already registered.' }, { status: 409 });
    return Response.json({ error: 'Could not create account.' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  return api(req, 'account', () => handlePOST(req));
}
