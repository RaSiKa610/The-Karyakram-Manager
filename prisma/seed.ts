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
  [
    'CONCERTS',
    'Raag at Dusk',
    'Pune',
    'Bal Gandharva Rang Mandir',
    1,
    '18:00',
    '20:00',
    'An intimate evening of Hindustani music.',
  ],
  [
    'EXHIBITIONS',
    'Threads of India',
    'Delhi',
    'Crafts Museum',
    9,
    '11:00',
    '17:00',
    'Textiles, block prints and handwoven stories.',
  ],
  [
    'WORKSHOPS',
    'The Art of Kolam',
    'Chennai',
    'Garden Studio',
    12,
    '10:00',
    '12:00',
    'Learn traditional patterns with rice flour.',
  ],
  [
    'COMMUNITY',
    'Stories Across Cities',
    'Online',
    'Online',
    14,
    '19:00',
    '20:00',
    'An online storytelling circle.',
  ],
  [
    'SPORTS',
    'Yoga by the Lake',
    'Hyderabad',
    'Hussain Sagar',
    15,
    '07:00',
    '08:00',
    'Gentle movement and breath work by the lake.',
  ],
  [
    'PERFORMING_ARTS',
    'Theatre in the Round',
    'Kolkata',
    'Academy of Fine Arts',
    18,
    '18:30',
    '20:30',
    'A new play followed by a conversation.',
  ],
] as const;

async function seed() {
  const url = new URL(process.env.DATABASE_URL || '');
  const password = process.env.LOCAL_DEMO_PASSWORD;
  if (
    process.env.NODE_ENV === 'production' ||
    !(
      (process.env.APP_ENV === 'development' && url.port === '55488') ||
      (process.env.APP_ENV === 'testing' && url.port === '55489')
    ) ||
    url.username !== 'localdemo' ||
    url.pathname !== '/postgres' ||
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
            ...(['HOST', 'ADMIN'].includes(role)
              ? {
                  organizer: {
                    create: {
                      name: role === 'ADMIN' ? 'Karyakram Demo' : 'Host Demo',
                      kind: 'Individual',
                      city: 'Pune',
                      description: 'Local demo',
                      status: 'ACTIVE',
                    },
                  },
                }
              : {}),
            firstName: role.charAt(0) + role.slice(1).toLowerCase(),
            lastName: 'Demo',
            email: role.toLowerCase() + '@example.test',
            passwordHash,
          },
        }),
      ),
    );
    const day = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const workspace = await tx.organization.findUniqueOrThrow({ where: { userId: admin.id } });
    await tx.event.create({
      data: {
        name: 'Campus Tech Fest',
        organizationId: workspace.id,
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
            passId: randomBytes(16).toString('hex'),
            passState: 'ACTIVE',
          },
        },
      },
    });
  });
  // Add the gallery once to new and existing local demos without changing prior bookings.
  const admin = await prisma.user.findUnique({ where: { email: 'admin@example.test' } });
  if (admin?.role !== 'ADMIN') return;
  const workspace = await prisma.organization.findUniqueOrThrow({ where: { userId: admin.id } });
  const timeZone = 'Asia/Kolkata';
  // This local sample illustrates a custom poster alongside the default wallpapers.
  // A standalone demo so older bookings and organizer edits keep their dates.
  const showDate = formatInTimeZone(new Date(Date.now() + 14 * 86400000), timeZone, 'yyyy-MM-dd');
  const at = (time: string) => fromZonedTime(showDate + 'T' + time, timeZone).toISOString();
  const showId = 'local-demo-swaranjali';
  await prisma.event.upsert({
    where: { id: showId },
    update: {},
    create: {
      id: showId,
      creatorId: admin.id,
      organizationId: workspace.id,
      name: 'Swaranjali',
      category: 'CONCERTS',
      venueName: 'Bal Gandharva Rang Mandir',
      venueAddress: 'Jangali Maharaj Road, Shivajinagar, Pune',
      city: 'Pune',
      description:
        'An evening of Hindustani music in Pune. Join a guided listening session before the concert, then hear the sitar and tabla in conversation as the evening raags unfold.',
      timeZone,
      date: new Date(showDate),
      startTime: at('17:00'),
      endTime: at('21:00'),
      totalCapacity: 200,
      bannerImageUrl: '/covers/raag.svg',
      accessFeatures: ['Step-free entrance', 'Accessible seating'],
      zones: {
        create: [
          { name: 'Main hall', capacity: 170, type: 'SEATING', id: showId + '-hall' },
          { name: 'Balcony', capacity: 30, type: 'VIP', id: showId + '-balcony' },
        ],
      },
      bookingRules: {
        closes: at('18:00'),
        entry: 'multiple',
        options: [
          { id: 'general', label: 'Main hall', kind: 'pass', capacity: 170, zone: showId + '-hall' },
          {
            id: 'balcony',
            label: 'Balcony',
            kind: 'pass',
            capacity: 30,
            zone: showId + '-balcony',
            price: 45000,
            restricted: true,
          },
          {
            id: 'listening',
            label: 'Guided listening session',
            kind: 'activity',
            capacity: 32,
            start: at('17:00'),
            end: at('17:45'),
            attendance: true,
          },
        ],
      },
      schedules: {
        create: [
          { activityName: 'Sitar and tabla recital', startTime: at('18:00'), endTime: at('20:30') },
          { activityName: 'A conversation with the artists', startTime: at('20:30'), endTime: at('21:00') },
        ],
      },
    },
  });
  const musicId = 'local-demo-concerts-pune';
  const poster = '/covers/raag.svg';
  await prisma.event.updateMany({
    where: { id: musicId, creatorId: admin.id, bannerImageUrl: null, name: 'Raag at Dusk' },
    data: { bannerImageUrl: poster },
  });
  await prisma.$transaction(async (tx) => {
    const seen = new Set<string>();
    for (const [category, name, city, venueName, days, start, end, description] of demoEvents) {
      const date = formatInTimeZone(new Date(Date.now() + days * 86400000), timeZone, 'yyyy-MM-dd');
      const id =
        'local-demo-' + category.toLowerCase() + (seen.has(category) ? '-' + city.toLowerCase() : '');
      seen.add(category);
      await tx.event.upsert({
        where: { id },
        update: {},
        create: {
          id,
          city,
          bannerImageUrl: id === musicId ? poster : null,
          online: city === 'Online',
          accessFeatures:
            city === 'Online'
              ? ['Live captions', 'Online participation']
              : name === 'Raag at Dusk'
                ? ['Accessible seating', 'Wheelchair access', 'Step-free entrance']
                : [],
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
          organizationId: workspace.id,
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
