import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

const prisma = new PrismaClient();

async function seed() {
  const url = new URL(process.env.DATABASE_URL || '');
  const password = process.env.LOCAL_DEMO_PASSWORD;
  if (
    process.env.NODE_ENV === 'production' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    !password ||
    password.length < 12
  )
    throw new Error('Use npm run local to seed an isolated demo database.');
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.$transaction(async (tx) => {
    if ((await tx.user.count()) !== 0) return;
    const accounts = ['ADMIN', 'HOST', 'STAFF', 'ATTENDEE'];
    const [admin, , , attendee] = await Promise.all(
      accounts.map((role) =>
        tx.user.create({
          data: {
            role,
            firstName: role.charAt(0) + role.slice(1).toLowerCase(),
            lastName: 'Demo',
            email: role.toLowerCase() + '@example.test',
            passwordHash,
          },
        }),
      ),
    );
    const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    await tx.event.create({
      data: {
        name: 'Campus Tech Fest',
        category: 'CONFERENCES',
        creatorId: admin.id,
        venueName: 'College Auditorium',
        venueAddress: 'Pune, India',
        description: 'Student projects, workshops and a closing showcase.',
        date: new Date(day),
        timeZone: 'Asia/Kolkata',
        startTime: new Date(day + 'T10:00:00+05:30'),
        endTime: new Date(day + 'T17:30:00+05:30'),
        totalCapacity: 300,
        currentAttendance: 1,
        zones: {
          create: [
            { name: 'Main hall', capacity: 200, type: 'SEATING' },
            { name: 'Workshop room', capacity: 100, type: 'STANDING' },
          ],
        },
        registrations: {
          create: {
            userId: attendee.id,
            ticketType: 'GENERAL',
            totalPrice: 0,
            status: 'APPROVED',
            qrCodeUrl: 'TKT-' + randomBytes(16).toString('hex').toUpperCase(),
          },
        },
      },
    });
  });
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
