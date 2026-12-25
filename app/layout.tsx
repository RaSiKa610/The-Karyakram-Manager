import './globals.css';
import type { Metadata } from 'next';
import Navbar from '@/components/Navbar';
import { Providers } from '@/components/Providers';
import RoyalDispatchListener from '@/components/RoyalDispatchListener';

export const metadata: Metadata = {
  title: 'The Karyakram Manager',
  description: 'Discover events, organize your team and welcome guests with Karyakram.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Navbar />
          <RoyalDispatchListener />
          <main className="app-main">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
