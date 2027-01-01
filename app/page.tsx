import Image from 'next/image';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getServerSession } from 'next-auth';
import { ArrowUpRight } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { isOrganizer } from '@/lib/access';
import { discover, discoveryQuery } from '@/lib/discovery/query';
import { accountLibrary } from '@/lib/upcomingEvents';
import { HomeHeader, Hero } from '@/components/home/Opening';
import Discovery from '@/components/home/Discovery';
import '@/components/home/home.css';

export const metadata = { title: 'Karyakram | Discover and organize events' };
export const dynamic = 'force-dynamic';

// Inline only the bundled illustration so the hero can pause its SVG animations in place.
const lamp = readFileSync(join(process.cwd(), 'public/covers/deepam.svg'), 'utf8');

export default async function Home() {
  const [session, page] = await Promise.all([
    getServerSession(authOptions),
    discover(discoveryQuery.parse({ limit: 6, off: true })),
  ]);
  const library = await accountLibrary(session?.user.id);
  const organizer = !!session && isOrganizer(session.user);
  return (
    <div id="k-home">
      <HomeHeader
        signedIn={!!session}
        organizer={organizer}
        duties={!!session?.user.hasDuties || session?.user.role === 'STAFF'}
      />
      <Hero>
        <div dangerouslySetInnerHTML={{ __html: lamp }} />
      </Hero>
      <Discovery
        events={page.events}
        locations={Object.keys(page.meta.cities).sort()}
        initial={session ? library.saved : null}
      >
        <section className="part dark closeup" id="km-organize" aria-labelledby="organize-heading">
          <div className="wrap invite">
            <div>
              <div className="cap">Organize your event</div>
              <h2 id="organize-heading">
                Every extraordinary event <em>begins with an idea.</em>
              </h2>
              <p>Bring yours to life with Karyakram.</p>
              {session && !organizer ? (
                <a className="action" href="/organizer">
                  Organizer workspace <ArrowUpRight className="pic" aria-hidden />
                </a>
              ) : (
                <a className="action" href={organizer ? '/events/new' : '/login?callbackUrl=/events/new'}>
                  Start Organizing <ArrowUpRight className="pic" aria-hidden />
                </a>
              )}
            </div>
            <Image
              loading="eager"
              src="/home/deepam.svg"
              width={310}
              height={300}
              className="deepam"
              alt=""
            />
          </div>
        </section>
      </Discovery>
    </div>
  );
}
