import { requireOrganizer } from '@/lib/access';
import Hub from './Hub';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireOrganizer((await params).id);
  return <Hub />;
}
