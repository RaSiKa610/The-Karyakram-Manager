import { Overview } from '@/components/dashboard/Overview';
export const metadata = { title: 'Organizer dashboard | Karyakram' };
export default async function Page({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  return <Overview org={(await searchParams).org} view="dashboard" />;
}
