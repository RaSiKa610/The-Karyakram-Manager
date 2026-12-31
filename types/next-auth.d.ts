import NextAuth, { DefaultSession, DefaultUser } from 'next-auth';

declare module 'next-auth' {
  interface Session {
    user: {
      sessionVersion: number;
      validUntil: number;
      hasDuties: boolean;
      hasWorkspace: boolean;
      id: string;
      intent: string;
      role: string;
    } & DefaultSession['user'];
  }

  interface User extends DefaultUser {
    role: string;
    intent: string;
    sessionVersion: number;
    remember: boolean;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    sessionVersion: number;
    validUntil: number;
    intent: string;
    id: string;
    role: string;
  }
}
