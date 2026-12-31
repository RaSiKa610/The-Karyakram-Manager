import type { PrismaClient } from '@prisma/client';
import { limits } from './media/quota';
import { storeConfig } from './media/store';

export async function checkEnvironment(db: PrismaClient) {
  const name = process.env.APP_ENV || 'development';
  storeConfig();
  limits();
  if (name === 'production') {
    if (
      process.env.LOCAL_DEMO_PASSWORD ||
      process.env.AUTH_MAIL === 'mailpit' ||
      !process.env.NEXTAUTH_URL?.startsWith('https://') ||
      !process.env.NEXTAUTH_SECRET ||
      process.env.NEXTAUTH_SECRET.length < 32 ||
      new URL(process.env.DATABASE_URL || '').username === 'localdemo'
    )
      throw Error('Use dedicated production credentials, HTTPS and a separate database.');
    if (
      await db.user.findFirst({
        where: {
          email: {
            in: ['admin@example.test', 'host@example.test', 'staff@example.test', 'attendee@example.test'],
          },
        },
        select: { id: true },
      })
    )
      throw Error('Refusing production startup with demo accounts');
  }
  const binding = await db.environmentBinding.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, name },
  });
  if (binding.name !== name) throw Error('Database belongs to another environment');
}
