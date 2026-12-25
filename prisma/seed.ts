import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

const prisma = new PrismaClient();

const demoEvents = [
  [
    'PERFORMING_ARTS',
    'Rang • An Evening of Kathak',
    'Jaipur',
    'Jawahar Kala Kendra',
    1,
    '19:00',
    '21:00',
    'An evening of storytelling through Kathak and live tabla.',
  ],
  [
    'CONCERTS',
    'Indie Under the Stars',
    'Mumbai',
    'Jio World Garden',
    2,
    '18:30',
    '22:00',
    'Independent bands and singer-songwriters on the garden stage.',
  ],
  [
    'CONFERENCES',
    'Design Futures Summit',
    'Bengaluru',
    'Bangalore International Centre',
    3,
    '10:00',
    '16:00',
    'Talks about cities, technology and design.',
  ],
  [
    'WORKSHOPS',
    'Earth & Form',
    'Pune',
    'The Clay Studio',
    4,
    '16:00',
    '18:00',
    'Learn to shape a bowl at the pottery wheel.',
  ],
  [
    'SPORTS',
    'Sunrise 10K',
    'Pune',
    'Pashan Lake',
    5,
    '06:00',
    '09:00',
    'Run the lakeside route with the local running community.',
  ],
  [
    'EXHIBITIONS',
    'Beyond the Canvas',
    'Mumbai',
    'Kala Ghoda',
    6,
    '17:00',
    '20:00',
    'Meet emerging artists at a contemporary painting exhibition.',
  ],
  [
    'COLLEGE',
    'Utsav Campus Fest',
    'Pune',
    'Fergusson College',
    8,
    '11:00',
    '18:00',
    'Student performances, creative stalls and intercollegiate showcases.',
  ],
  [
    'COMMUNITY',
    'The Courtyard Social',
    'Jaipur',
    'Civil Lines',
    10,
    '19:30',
    '21:30',
    'A courtyard evening with local makers, neighbours and storytellers.',
  ],
] as const;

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
  // Add the gallery once to new and existing local demos without changing prior bookings.
  const admin = await prisma.user.findUnique({ where: { email: 'admin@example.test' } });
  if (admin?.role !== 'ADMIN') return;
  const timeZone = 'Asia/Kolkata';
  await prisma.$transaction(async (tx) => {
    for (const [category, name, city, venueName, days, start, end, description] of demoEvents) {
      const date = formatInTimeZone(new Date(Date.now() + days * 86400000), timeZone, 'yyyy-MM-dd');
      const id = 'local-demo-' + category.toLowerCase();
      await tx.event.upsert({
        where: { id },
        update: {},
        create: {
          id,
          category,
          name,
          venueName,
          venueAddress: city + ', India',
          description,
          date: new Date(date),
          timeZone,
          startTime: fromZonedTime(date + 'T' + start, timeZone),
          endTime: fromZonedTime(date + 'T' + end, timeZone),
          creatorId: admin.id,
          totalCapacity: 200,
          zones: { create: [{ name: 'Main area', capacity: 200, type: 'STANDING' }] },
        },
      });
    }
  });
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
