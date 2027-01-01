import { z } from 'zod';

const key = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const text = z.string().trim().min(1).max(160);
const time = z.iso.datetime({ offset: true });
export const rulesSchema = z.strictObject({
  closes: time.optional(),
  refundUntil: time.optional(),
  prompt: text.optional(),
  approval: z.boolean().default(false),
  entry: z.enum(['single', 'multiple', 'daily']).optional(),
  travel: z.number().int().min(0).max(180).default(10),
  options: z
    .array(
      z.strictObject({
        id: key,
        label: text,
        kind: z.enum(['pass', 'activity']),
        capacity: z.number().int().positive(),
        price: z.number().int().min(0).max(100000000).default(0), // paise
        zone: key.optional(),
        required: z.boolean().default(false),
        recorded: z.boolean().default(false),
        attendance: z.boolean().default(false),
        start: time.optional(),
        end: time.optional(),
        restricted: z.boolean().default(false),
        competition: z.boolean().default(false),
        dedicated: z.boolean().default(false),
      }),
    )
    .max(40)
    .default([]),
});
export type Rules = z.infer<typeof rulesSchema>;
export type Option = Rules['options'][number];
export const command = z.strictObject({
  action: z
    .enum([
      'book',
      'team',
      'join',
      'submit',
      'confirm',
      'cancel',
      'drop',
      'approve',
      'reject',
      'regenerate',
      'accept',
      'decline',
      'revoke',
      'cancelEvent',
      'configure',
    ])
    .default('book'),
  picks: z.array(key).max(40).default([]),
  team: key.optional(),
  zone: key.optional(),
  registrationId: key.optional(),
  answer: z.string().trim().max(500).optional(),
  wait: z.boolean().default(false),
  auto: z.boolean().default(false),
  acknowledge: z.boolean().default(false),
  simulate: z.boolean().default(false),
  activity: key.optional(),
  rules: rulesSchema.optional(),
});
export type Command = z.infer<typeof command>;
export class BookingError extends Error {
  constructor(
    message: string,
    readonly status = 409,
  ) {
    super(message);
  }
}
export function check(value: unknown, message: string, status = 409): asserts value {
  if (!value) throw new BookingError(message, status);
}
export function schedule(items: Option[], travel: number) {
  const warnings: string[] = [];
  const sorted = items
    .filter((x) => x.start && x.end && !x.recorded)
    .sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!));
  for (const [i, a] of sorted.entries())
    for (const b of sorted.slice(i + 1)) {
      const gap = (Date.parse(b.start!) - Date.parse(a.end!)) / 60000;
      if (gap < 0) {
        const mandatory = (x: Option) => x.competition || x.attendance || x.required;
        check(
          !mandatory(a) || !mandatory(b),
          a.label + ' and ' + b.label + ' require attendance at the same time.',
        );
        warnings.push(a.label + ' overlaps ' + b.label);
      } else if (gap < travel && a.zone && b.zone && a.zone !== b.zone)
        warnings.push('Allow ' + travel + ' minutes between ' + a.label + ' and ' + b.label);
    }
  return warnings;
}
export const amount = (items: Option[]) => items.reduce((n, x) => n + x.price, 0);
export const selection = (rules: Rules, ids: string[]) => rules.options.filter((x) => ids.includes(x.id));
export const money = (paise: number) =>
  paise ? '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : 'Free';
