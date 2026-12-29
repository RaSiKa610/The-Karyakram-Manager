import { prisma } from '../prisma';
import { z } from 'zod';
const str = z.string().trim().min(1).max(100);
export const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('profile'),
    name: str,
    kind: z.enum(['Individual', 'Company', 'College', 'Community', 'Other']),
    city: str,
    description: z.string().trim().min(5).max(500),
    website: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(250)]),
    intent: z.enum(['BOTH', 'ORGANIZE']),
    submit: z.boolean(),
  }),
  z.object({ action: z.literal('review'), userId: str, approve: z.boolean() }),
  z.object({ action: z.literal('publish'), eventId: str }),
]);
type Profile = Extract<z.infer<typeof input>, { action: 'profile' }>;
export function submitProfile(id: string, data: Profile) {
  return prisma.$transaction(async (tx) => {
    // Serialize infrequent evaluations, including concurrent submissions of the same name.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(7201438)`;
    const user = await tx.user.findUnique({ where: { id }, include: { organizer: true } });
    if (!user?.emailVerifiedAt) return 'UNVERIFIED';
    if (user.organizer?.status === 'ACTIVE') return 'ACTIVE';
    if (user.organizer?.status === 'REVIEW') return 'REVIEW';
    const { name, kind, city, description, website, intent, submit } = data;
    const canonical = name.normalize('NFKC').replace(/\s+/g, ' ');
    const duplicate = await tx.organization.findFirst({
      where: {
        name: { equals: canonical, mode: 'insensitive' },
        userId: { not: id },
        status: { in: ['ACTIVE', 'REVIEW'] },
      },
      select: { id: true },
    });
    const reason = duplicate
      ? 'Similar organizer name'
      : user.organizer?.status === 'CHANGES'
        ? 'Resubmission'
        : /\b(karyakram|official|government)\b/i.test(canonical)
          ? 'Identity claim needs review'
          : null;
    const status = submit
      ? reason
        ? 'REVIEW'
        : 'ACTIVE'
      : user.organizer?.status === 'CHANGES'
        ? 'CHANGES'
        : 'PENDING';
    const values = {
      name: canonical,
      kind,
      city,
      description,
      website,
      status,
      reviewReason: submit ? reason : null,
    };
    await tx.organization.upsert({
      where: { userId: id },
      create: { ...values, userId: id },
      update: values,
    });
    await tx.user.update({ where: { id }, data: { intent } });
    return status;
  });
}
