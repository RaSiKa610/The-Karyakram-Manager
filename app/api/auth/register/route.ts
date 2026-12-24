import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';

const registration = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254).toLowerCase(),
  phone: z.string().trim().max(30).nullish(),
  password: z
    .string()
    .min(8)
    .refine((p) => Buffer.byteLength(p) <= 72),
  role: z.literal('ATTENDEE').optional(),
});

export async function POST(req: Request) {
  const result = registration.safeParse(await req.json().catch(() => null));
  if (!result.success)
    return NextResponse.json(
      {
        error:
          'Enter valid contact details and a password of at least 8 characters. Public signup is for attendees only.',
      },
      { status: 400 },
    );
  const { firstName, lastName, email, phone, password } = result.data;
  try {
    const user = await prisma.user.create({
      data: {
        firstName,
        lastName,
        email,
        phone: phone || null,
        passwordHash: await bcrypt.hash(password, 12),
        role: 'ATTENDEE',
      },
      select: { id: true, email: true, role: true },
    });
    return NextResponse.json({ user }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'Email or phone number already registered.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Could not create account.' }, { status: 500 });
  }
}
