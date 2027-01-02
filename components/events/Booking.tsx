'use client';
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Ticket } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useRouter, usePathname } from 'next/navigation';
import { apiFetch } from '@/lib/api/client';
import { rulesSchema, amount, selection, schedule, money } from '@/lib/registrations/rules';
import { eventTime } from '@/lib/time';
import './detail.css';

export function EventFrame({ children }: { children: ReactNode }) {
  const { data } = useSession();
  const path = usePathname();
  return (
    <div id="kd">
      <header>
        <div className="wrap row">
          <Link className="logo" href="/">
            <Image src="/home/logo.svg" width={746} height={192} alt="Karyakram home" priority />
          </Link>
          <nav>
            <Link href="/">Home</Link>
            <Link className="active" href="/events">
              Explore Events
            </Link>
            <Link href="/#km-how">How It Works</Link>
          </nav>
          <Link
            className="outline"
            href={data ? '/tickets' : '/login?callbackUrl=' + encodeURIComponent(path)}
          >
            <Ticket />
            {data ? 'My tickets' : 'Sign in'}
          </Link>
        </div>
      </header>
      {children}
      <footer>
        <div className="wrap row">
          <Link href="/">
            <Image width={746} height={192} alt="Karyakram" src="/home/logo-light.svg" />
          </Link>
          <Link href="/events">
            Explore events <ArrowRight />
          </Link>
        </div>
      </footer>
    </div>
  );
}
export async function transact(id: string, payload: object) {
  const res = await apiFetch('/api/v1/events/' + id + '/book', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Could not complete registration');
  return data.registration;
}
export function Booking({
  event,
  submit,
  done,
}: {
  event: {
    id: string;
    bookingRules: unknown;
    totalCapacity: number;
    currentAttendance: number;
    timeZone: string;
    bookingStatus?: string;
    status: string;
    endTime: string;
  };
  submit?: boolean;
  done?: () => void;
}) {
  const rules = rulesSchema.parse(event.bookingRules);
  const { status } = useSession();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const passes = rules.options.filter((x) => x.kind === 'pass');
  const [ids, setIds] = useState(() => [
    ...rules.options.filter((x) => x.required).map((x) => x.id),
    ...passes.slice(0, 1).map((x) => x.id),
  ]);
  const items = selection(rules, ids);
  const price = amount(items);
  const remaining = event.totalCapacity - event.currentAttendance;
  const [wait, setWait] = useState(remaining < 1);
  const [auto, setAuto] = useState(false);
  const [ack, setAck] = useState(false);
  const [code, setCode] = useState('');
  const [answer, setAnswer] = useState('');
  let warnings: string[] = [],
    conflict = '';
  try {
    warnings = schedule(items, rules.travel);
  } catch (e) {
    conflict = (e as Error).message;
  }
  const [now] = useState(() => Date.now());
  const closed = event.status !== 'UPCOMING' || Date.parse(rules.closes ?? event.endTime) <= now;
  async function run(action: string) {
    if (status !== 'authenticated') {
      router.push('/login?callbackUrl=/events/' + event.id);
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      await transact(event.id, {
        action,
        wait,
        auto,
        answer,
        picks: ids,
        zone: items.find((x) => x.kind === 'pass')?.zone,
        team: action === 'join' ? code.trim() : undefined,
        acknowledge: ack,
      });
      if (done) done();
      else router.push('/tickets');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (event.status === 'COMPLETED' || Date.parse(event.endTime) <= now)
    return event.bookingStatus === 'APPROVED' ? (
      <Link className="primary" href="/tickets/history">
        View event history <ArrowRight />
      </Link>
    ) : (
      <p>Event ended</p>
    );
  if (event.bookingStatus && !submit)
    return (
      <>
        <p>
          {event.bookingStatus === 'APPROVED' ? 'You’re registered.' : 'You have a registration in progress.'}
        </p>
        <Link className="primary" href="/tickets">
          View my tickets <ArrowRight />
        </Link>
      </>
    );
  if (closed) return <p>Registration closed</p>;
  return (
    <div className="fields">
      {passes.length > 0 && (
        <label>
          Choose a pass
          <select
            value={items.find((x) => x.kind === 'pass')?.id}
            onChange={(e) =>
              setIds([...items.filter((x) => x.kind !== 'pass').map((x) => x.id), e.target.value])
            }
          >
            {passes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label} · {money(x.price)}
              </option>
            ))}
          </select>
        </label>
      )}
      {rules.options
        .filter((x) => x.kind === 'activity')
        .map((x) => (
          <label key={x.id}>
            <input
              type="checkbox"
              disabled={x.required}
              checked={ids.includes(x.id)}
              onChange={(e) => {
                setAck(false);
                setIds(e.target.checked ? [...ids, x.id] : ids.filter((k) => k !== x.id));
              }}
            />
            {x.label} · {money(x.price)} {x.start && ' · ' + eventTime(x.start, event.timeZone)}{' '}
            {x.required && ' (required)'}
          </label>
        ))}
      {conflict && <p role="alert">{conflict}</p>}
      {warnings.length > 0 && (
        <label>
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
          {warnings.join('. ')}. I understand.
        </label>
      )}
      {rules.approval && rules.prompt && (
        <label>
          {rules.prompt}
          <input required maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} />
        </label>
      )}
      <div className="row">
        <strong>
          {money(price)}
          {submit ? ' per person' : ''}
        </strong>
        <span>{remaining > 0 ? remaining + ' places left' : 'Waitlist only'}</span>
      </div>
      {price > 0 && <small>Simulated payment only. No money will be charged.</small>}
      {!rules.approval &&
        (!!rules.options.length || remaining <= 0 || submit || message.includes('waitlist')) && (
          <>
            <label>
              <input type="checkbox" checked={wait} onChange={(e) => setWait(e.target.checked)} />
              Join the waitlist if full
            </label>
            {wait && !price && !submit && (
              <label>
                <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
                Automatically confirm free places
              </label>
            )}
          </>
        )}
      <button
        className="primary"
        disabled={
          (!wait && !remaining && !rules.approval) ||
          busy ||
          status === 'loading' ||
          !!conflict ||
          (!!warnings.length && !ack)
        }
        onClick={() => run(submit ? 'submit' : 'book')}
      >
        {busy
          ? 'Please wait…'
          : status !== 'authenticated'
            ? 'Sign in to register'
            : rules.approval
              ? 'Request approval'
              : !remaining
                ? 'Join waitlist'
                : submit
                  ? 'Reserve for team'
                  : price || rules.prompt
                    ? 'Reserve my place'
                    : 'Register now'}{' '}
        <ArrowRight />
      </button>
      {!submit && (
        <details>
          <summary>Register as a team</summary>
          <p>Start a team and share the code. Once everyone joins, reserve together from My tickets.</p>
          <button className="outline" disabled={busy} onClick={() => run('team')}>
            Start team
          </button>
          <label>
            Team code
            <input value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          <button className="outline" disabled={!code.trim() || busy} onClick={() => run('join')}>
            Join team
          </button>
        </details>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  );
}
