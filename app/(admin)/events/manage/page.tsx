import { Overview } from '@/components/dashboard/Overview';
export const metadata = { title: 'My events | Karyakram' };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ org?: string; page?: string }>;
}) {
  const { org, page } = await searchParams;
  return <Overview org={org} view="events" page={Number(page) || 1} />;
}
