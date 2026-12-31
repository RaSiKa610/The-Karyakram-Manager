import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { allowed, consume } from './challenge';

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
        code: { label: 'Email code', type: 'text' },
        remember: { label: 'Remember me', type: 'text' },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        if (!credentials || !email || email.length > 254) return null;
        if (!(await allowed('sign-in:' + email, 12, 300))) throw Error('TooManyAttempts');
        const user = await prisma.user.findFirst({
          where: { email: { equals: email, mode: 'insensitive' } },
        });
        if (!user) return null;
        if (credentials.code) {
          if (!(await consume(email, 'login', credentials.code))) return null;
          if (!user.emailVerifiedAt)
            await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
        } else if (
          !credentials.password ||
          Buffer.byteLength(credentials.password) > 72 ||
          !(await bcrypt.compare(credentials.password, user.passwordHash))
        )
          return null;

        return {
          id: user.id,
          email: user.email,
          name: `${user.firstName} ${user.lastName}`,
          role: user.role,
          intent: user.intent,
          sessionVersion: user.sessionVersion,
          remember: credentials.remember === 'true',
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt',
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.id = user.id;
        token.intent = user.intent;
        token.sessionVersion = user.sessionVersion;
        token.validUntil = Date.now() + (user.remember ? 30 * 24 : 12) * 3600000;
      }
      // Never retain an elevated role after it is revoked in the database.
      if (!user) {
        const current =
          token.id &&
          (await prisma.user.findUnique({
            where: { id: token.id },
            select: { role: true, sessionVersion: true, intent: true },
          }));
        if (
          !current ||
          current.sessionVersion !== token.sessionVersion ||
          !token.validUntil ||
          Date.now() >= token.validUntil
        )
          throw new Error('Session expired');
        token.role = current.role;
        token.intent = current.intent;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        // Snapshot for navigation only. Resource permissions are evaluated at the operation.
        const actor = await prisma.user.findUniqueOrThrow({
          where: { id: token.id },
          select: {
            organizer: { select: { status: true } },
            memberships: {
              where: { status: 'ACTIVE', role: 'MANAGER', organization: { status: 'ACTIVE' } },
              take: 1,
              select: { userId: true },
            },
            staffAssignments: { where: { status: 'ACCEPTED' }, select: { eventId: true }, take: 1 },
          },
        });
        session.user.hasWorkspace = actor.organizer?.status === 'ACTIVE' || actor.memberships.length > 0;
        session.user.hasDuties = actor.staffAssignments.length > 0;
        session.user.sessionVersion = token.sessionVersion;
        session.user.validUntil = token.validUntil;
        session.user.role = token.role;
        session.user.id = token.id;
        session.user.intent = token.intent;
        session.expires = new Date(token.validUntil).toISOString();
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
  },
  secret: process.env.NEXTAUTH_SECRET,
};
