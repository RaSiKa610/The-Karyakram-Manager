import { requireOrganizer } from '@/lib/access';

export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  await requireOrganizer((await params).id);
  return children;
}
