import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { redirect } from 'next/navigation';
import Shell from '@/components/dashboard/Shell';
import './organizer.css';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login?callbackUrl=/dashboard');
  const { hasDuties, hasWorkspace, role, id, name } = session.user;
  const manage = role === 'ADMIN' || hasWorkspace;
  if (!manage && !hasDuties && role !== 'STAFF') redirect('/events');
  return (
    <Shell
      name={name || 'My account'}
      id={id}
      manage={manage}
      duties={hasDuties || role === 'STAFF'}
      admin={role === 'ADMIN'}
    >
      {children}
    </Shell>
  );
}
