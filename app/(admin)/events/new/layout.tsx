import { requireOrganizer } from '@/lib/access';

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireOrganizer();
  return children;
}
