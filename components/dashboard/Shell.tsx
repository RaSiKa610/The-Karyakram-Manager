'use client';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useSearchParams } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  Plus,
  Building2,
  ClipboardCheck,
  Compass,
  Ticket,
  Bell,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  ChevronDown,
  ChevronRight,
  Menu,
  ChartNoAxesCombined,
  Flower2,
  X,
} from 'lucide-react';

function subscribe(fn: () => void) {
  window.addEventListener('storage', fn);
  window.addEventListener('km-preference', fn);
  return () => {
    window.removeEventListener('storage', fn);
    window.removeEventListener('km-preference', fn);
  };
}
const memory = new Map<string, string>();
export function usePreference(key: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return memory.get(key) ?? localStorage.getItem(key) ?? '';
      } catch {
        return memory.get(key) ?? '';
      }
    },
    () => '',
  );
  function persist(next: string) {
    try {
      localStorage.setItem(key, next);
      memory.delete(key);
    } catch {
      memory.set(key, next);
    }
    window.dispatchEvent(new Event('km-preference'));
  }
  return [value, persist] as const;
}
type Props = {
  name: string;
  id: string;
  manage: boolean;
  admin: boolean;
  duties: boolean;
  children: ReactNode;
};
export default function Shell({ name, id, manage, admin, duties, children }: Props) {
  const path = usePathname();
  const org = useSearchParams().get('org');
  const scoped = (href: string) =>
    org && primary.some((item) => item.href === href) ? href + '?org=' + encodeURIComponent(org) : href;
  const [collapsed, save] = usePreference('km.side.' + id);
  const compact = collapsed === '1';
  const [account, toggle] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    function close(e: PointerEvent) {
      if (!menu.current?.contains(e.target as Node)) toggle(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && account) {
        toggle(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [account]);
  const primary = manage
    ? [
        { name: 'Dashboard', href: '/dashboard', Icon: LayoutDashboard },
        { name: 'My events', href: '/events/manage', Icon: CalendarDays },
        { name: 'Create event', href: '/events/new', Icon: Plus },
        { name: 'Analytics', href: '/dashboard/analytics', Icon: ChartNoAxesCombined },
      ]
    : [];
  const team = [
    ...(manage ? [{ name: 'Workspaces', href: '/organizer', Icon: Building2 }] : []),
    ...(duties ? [{ name: 'My duties', href: '/staff/duties', Icon: ClipboardCheck }] : []),
  ];
  const personal = [
    { name: 'Explore events', href: '/events', Icon: Compass },
    { name: 'My tickets', href: '/tickets', Icon: Ticket },
    { name: 'Alerts', href: '/alerts', Icon: Bell },
  ];
  const current = path.startsWith('/events/manage/') || path.endsWith('/map') ? '/events/manage' : path;
  const title = [...primary, ...team].find((x) => x.href === current)?.name ?? 'Staff';
  function links(list: typeof personal) {
    return list.map(({ href, name, Icon }) => (
      <Link
        key={href}
        aria-label={name}
        title={name}
        aria-current={current === href ? 'page' : undefined}
        href={scoped(href)}
        onClick={() => {
          drawer.current?.close();
          toggle(false);
        }}
      >
        <Icon />
        <span>{name}</span>
      </Link>
    ));
  }
  const navigation = (
    <>
      <div className="od-group">
        <small>Overview</small>
        {links(primary.concat(team))}
      </div>
      <div className="od-group">
        <small>Personal</small>
        {links(personal)}
      </div>
    </>
  );
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();
  const role = admin ? 'Administrator' : manage ? 'Organizer' : 'Staff';
  const logo = (
    <Link href="/" className="od-brand" aria-label="Karyakram home">
      <Image priority src="/home/logo.svg" alt="Karyakram" width={746} height={192} />
      <Flower2 />
    </Link>
  );
  const logout = (
    <button onClick={() => signOut({ callbackUrl: '/' })} title="Sign out" aria-label="Sign out">
      <LogOut />
      <span>Sign out</span>
    </button>
  );
  return (
    <div id="ko" data-compact={compact}>
      <a href="#od-content" className="od-skip">
        Skip to content
      </a>
      <aside className="od-side">
        {logo}
        <nav aria-label="Workspace navigation">{navigation}</nav>
        <div className="od-bottom">{logout}</div>
      </aside>
      <div className="od-main">
        <header className="od-top">
          <div className="od-route">
            <button
              className="od-icon"
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!compact}
              onClick={() => save(compact ? '0' : '1')}
            >
              {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
            <span>{role}</span>
            <ChevronRight />
            <strong>{title}</strong>
          </div>
          {logo}
          <div className="od-user">
            <Link href="/alerts" className="od-icon" title="Alerts" aria-label="Alerts">
              <Bell />
            </Link>
            <div ref={menu}>
              <button
                ref={trigger}
                className="od-person"
                aria-label="Account menu"
                aria-expanded={account}
                onClick={() => toggle(!account)}
              >
                <span className="od-avatar">{initials}</span>
                <span>{name}</span>
                <ChevronDown />
              </button>
              {account && (
                <div className="od-menu">
                  <strong>{name}</strong>
                  <small>{role}</small>
                  {links([...team, ...personal])}
                  {logout}
                </div>
              )}
            </div>
          </div>
        </header>
        <div id="od-content" tabIndex={-1}>
          {children}
        </div>
      </div>
      <nav className="od-mobile" aria-label="Mobile navigation">
        {links(manage ? primary : [...team, personal[0], personal[1]])}
        <button onClick={() => drawer.current?.showModal()}>
          <Menu />
          More
        </button>
      </nav>
      <dialog
        ref={drawer}
        aria-label="All navigation"
        className="od-drawer"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
      >
        <div>
          <div className="od-line">
            <strong>Menu</strong>
            <button className="od-icon" aria-label="Close menu" onClick={() => drawer.current?.close()}>
              <X />
            </button>
          </div>
          {navigation}
          {logout}
        </div>
      </dialog>
    </div>
  );
}
