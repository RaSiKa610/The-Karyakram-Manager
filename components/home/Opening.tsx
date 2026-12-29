'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState, useRef } from 'react';
import { ArrowRight, ArrowUpRight, Menu, X, Pause, Play } from 'lucide-react';

const sections = [
  ['km-top', 'Home'],
  ['km-events', 'Explore Events'],
  ['km-how', 'How It Works'],
  ['km-about', 'About Us'],
];

export function HomeHeader({
  signedIn,
  organizer,
  duties,
}: {
  signedIn: boolean;
  organizer: boolean;
  duties: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [active, setActive] = useState('km-top');
  const menu = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open) header.current?.querySelector<HTMLAnchorElement>('nav a')?.focus({ preventScroll: true });
  }, [open]);
  const [workspace, title] = organizer
    ? ['/dashboard', 'Dashboard']
    : duties
      ? ['/staff/duties', 'My Duties']
      : ['/tickets', 'My Tickets'];
  useEffect(() => {
    const anchors = ['km-spot', 'km-about', 'km-how'].map((id) => document.getElementById(id));
    function scroll() {
      setPinned(window.scrollY > 24);
      const current = anchors.filter((el) => el && el.getBoundingClientRect().top < 150).at(-1);
      setActive(current?.id === 'km-spot' ? 'km-events' : (current?.id ?? 'km-top'));
    }
    function dismiss(e: PointerEvent) {
      if (!header.current?.contains(e.target as Node)) setOpen(false);
    }
    scroll();
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('pointerdown', dismiss);
    return () => {
      window.removeEventListener('scroll', scroll);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, []);
  return (
    <header
      className="top"
      ref={header}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false);
          menu.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <div className={'bar' + (pinned ? ' pinned' : '') + (open ? ' opened' : '')}>
        <div className="wrap flex barin">
          <a href="#km-top" className="brand" onClick={() => setOpen(false)}>
            <Image
              src={pinned || open ? '/home/logo.svg' : '/home/logo-light.svg'}
              width={746}
              height={192}
              alt="Karyakram home"
              loading="eager"
            />
          </a>
          <nav
            id="home-menu"
            className={open ? 'flex shown' : 'flex'}
            aria-label="Main navigation"
            onClick={() => setOpen(false)}
          >
            {sections.map(([id, label]) => (
              <a
                key={id}
                className={active === id ? 'current' : ''}
                href={id === 'km-events' ? '/events' : '#' + id}
                aria-current={active === id ? 'location' : undefined}
              >
                {label}
              </a>
            ))}
            <Link className="mobileOnly" href={signedIn ? '/alerts' : '/register'}>
              {signedIn ? 'Alerts' : 'Get Started'}
            </Link>
          </nav>
          <div className="flex account">
            <Link className="signin" href={signedIn ? workspace : '/login?callbackUrl=/'}>
              {signedIn ? title : 'Sign In'}
            </Link>
            <Link className="action" href={signedIn ? '/alerts' : '/register'}>
              {signedIn ? 'Alerts' : 'Get Started'}
            </Link>
            <button
              className="hamb"
              ref={menu}
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="home-menu"
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

export function Hero({ children }: { children: React.ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState(true);
  const hero = useRef<HTMLElement>(null);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const preference = () => setPlaying(!motion.matches);
    preference();
    motion.addEventListener('change', preference);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (hero.current) observer.observe(hero.current);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', preference);
    };
  }, []);
  return (
    <section ref={hero} className="hero" id="km-top" aria-label="Karyakram">
      <div className="textile" aria-hidden />
      <div className="lampArt" data-paused={!playing || !visible} aria-hidden>
        {children}
      </div>
      <div className="wrap">
        <h1>
          From the first spark
          <br />
          to the <em>final applause.</em>
        </h1>
        <p className="intro">Discover, organize and experience events that bring people together.</p>
        <div className="actions">
          <Link href="/events" className="action">
            Explore Events <ArrowRight className="pic" aria-hidden />
          </Link>
          <a href="#km-organize" className="action ghost">
            Organize an Event <ArrowUpRight className="pic" aria-hidden />
          </a>
        </div>
      </div>
      <div className="reel flex">
        <button
          className="round"
          aria-label={playing ? 'Pause animation' : 'Play animation'}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause className="pic" /> : <Play className="pic" />}
        </button>
      </div>
    </section>
  );
}
