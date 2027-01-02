'use client';
import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import QRCode from 'qrcode';
import { ArrowUpRight, History } from 'lucide-react';
import { EventFrame, Booking, transact } from '@/components/events/Booking';
import { eventDate, eventTime } from '@/lib/time';
import { rulesSchema, money, selection } from '@/lib/registrations/rules';
import { apiFetch } from '@/lib/api/client';

function Pass({ code, label, until }: { code: string; label: string; until?: number }) {
  const [image, setImage] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(code, { width: 340, margin: 3 }).then((url) => {
      if (active) setImage(url);
    });
    return () => {
      active = false;
    };
  }, [code]);
  return (
    <div className="qr">
      <strong>{label}</strong>
      {image && <Image unoptimized width={180} height={180} src={image} alt={label + ' QR code'} />}
      {!!until && <small>Refreshes automatically · valid for 30 seconds</small>}
      <button
        className="outline"
        onClick={() =>
          navigator.clipboard.writeText(code).then(
            () => setCopied(true),
            () => window.prompt('Copy ticket code', code),
          )
        }
      >
        {copied ? 'Copied' : 'Copy code'}
      </button>
    </div>
  );
}
function Timer({ until, refresh }: { until: string; refresh: () => void }) {
  const [left, setLeft] = useState(() => Math.ceil((Date.parse(until) - Date.now()) / 1000));
  useEffect(() => {
    const timer = setInterval(() => {
      const n = Math.ceil((Date.parse(until) - Date.now()) / 1000);
      setLeft(n);
      if (n <= 0) {
        clearInterval(timer);
        refresh();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [until, refresh]);
  return (
    <>
      <strong role="timer">
        {left > 0 ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') + ' left' : 'Expired'}
      </strong>
      <span role="status">
        {left <= 0 ? 'This offer expired.' : left < 60 ? 'Less than one minute remaining.' : ''}
      </span>
    </>
  );
}
function TicketCard({ r, refresh, print }: { r: any; refresh: () => void; print: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [answer, setAnswer] = useState('');
  const e = r.event;
  const rules = rulesSchema.parse(e.bookingRules);
  const items = selection(rules, r.selections);
  const price = money(Math.round(r.totalPrice * r.teamSize * 100));
  const approved = r.status === 'APPROVED';
  async function act(action: string, activity?: string, simulate = false) {
    if (
      ['cancel', 'regenerate', 'drop', 'decline'].includes(action) &&
      !window.confirm(
        action === 'regenerate'
          ? 'Invalidate all previous codes for this pass?'
          : action === 'cancel' && r.teamSize > 1 && r.leader
            ? 'Cancel registration for the whole team?'
            : 'Remove this reservation?',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    try {
      await transact(e.id, { action, activity, answer, simulate });
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="ticket">
      <div className="fields">
        <div className="eyebrow">
          {
            {
              APPROVED: 'Confirmed',
              PENDING: 'Awaiting approval',
              DRAFT: 'Forming team',
              HELD: 'Reserved',
              WAITLISTED: 'On the waitlist',
            }[String(r.status)]
          }{' '}
          {r.teamSize > 1 && ' · Team of ' + r.teamSize}
        </div>
        <h2>
          <Link href={'/events/' + e.id}>
            {e.name} <ArrowUpRight />
          </Link>
        </h2>
        <div>
          {eventDate(e.startTime, e.timeZone)} · {eventTime(e.startTime, e.timeZone)}
          <br />
          {e.online ? 'Online' : e.venueName}
        </div>
        {r.team && (
          <>
            <span>Share this code with your team</span>
            <code>{r.team}</code>
            {r.leader && r.teamSize > 1 && <Booking event={e} submit done={refresh} />}
          </>
        )}
        {items.map((x) => (
          <div key={x.id} className="row">
            <span>
              {x.label} · {money(x.price)}
            </span>
            {(approved || (r.status === 'HELD' && r.leader)) && x.kind === 'activity' && !x.required && (
              <button disabled={busy} onClick={() => act('drop', x.id)}>
                Remove
              </button>
            )}
          </div>
        ))}
        {r.status === 'HELD' && (
          <>
            <Timer until={r.expires} refresh={refresh} />
            <p>Review the places listed above. Only these selections will be confirmed.</p>
            {r.leader && rules.prompt && (
              <label>
                {rules.prompt}
                <input maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} />
              </label>
            )}
            {r.leader && (
              <button
                className="primary"
                disabled={busy}
                onClick={() => act('confirm', undefined, !!r.totalPrice)}
              >
                {r.totalPrice ? 'Simulate payment · ' + price : 'Confirm reservation'}
              </button>
            )}
          </>
        )}
        {!r.leader && !approved && <small>The team leader manages this reservation.</small>}
        {r.queues.map((q: any) => {
          const x = rules.options.find((x) => x.id === q.activity);
          return (
            <div className="fields" key={q.id}>
              {x?.label || 'Event'} · {q.status === 'OFFERED' ? 'Place offered' : 'Waiting'}
              {q.skipped > 0 && ' · Passed over ' + q.skipped + ' of 3 times'}
              {x && q.status === 'OFFERED' && (
                <>
                  <Timer until={q.expires} refresh={refresh} />
                  <button disabled={busy} className="primary" onClick={() => act('accept', x.id, !!x.price)}>
                    {x.price ? 'Simulate payment · ' + money(x.price) : 'Accept place'}
                  </button>
                </>
              )}
              {x && (
                <button disabled={busy} onClick={() => act('decline', x.id)}>
                  Leave activity waitlist
                </button>
              )}
            </div>
          );
        })}
        {approved && r.totalPrice > 0 && (
          <small>Simulated payment · {money(Math.round(r.totalPrice * 100))} per person</small>
        )}
        {!!r.visits.length && <strong>Checked in</strong>}
        <details>
          <summary>Manage registration</summary>
          {r.qrCodeUrl && (
            <>
              <button className="outline" disabled={busy} onClick={() => act('regenerate')}>
                Replace QR
              </button>{' '}
              <button className="outline" onClick={() => print(r.id)}>
                Printable pass with ID
              </button>
            </>
          )}
          {(r.leader || r.status === 'DRAFT') && (
            <button disabled={busy} className="outline" onClick={() => act('cancel')}>
              {r.leader && r.teamSize > 1 ? 'Cancel team registration' : 'Cancel registration'}
            </button>
          )}
        </details>
        {message && <p role="alert">{message}</p>}
      </div>
      {r.qrCodeUrl && (
        <div>
          <Pass code={r.qrCodeUrl} label="Event entry" until={r.until} />
          {r.codes.map((c: any) => (
            <Pass code={c.code} key={c.label} label={c.label} until={c.until} />
          ))}
        </div>
      )}
    </article>
  );
}
export default function TicketsPage() {
  const router = useRouter();
  const { status } = useSession();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [printing, print] = useState('');
  const refresh = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login?callbackUrl=/tickets');
      return;
    }
    if (status !== 'authenticated') return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await apiFetch('/api/v1/user/tickets' + (printing ? '?print=' + printing : ''));
        if (!response.ok) throw Error();
        const payload = await response.json();
        if (!active) return;
        if (
          printing &&
          !payload.registrations.some(
            (r: { id: string; qrCodeUrl?: string }) => r.id === printing && r.qrCodeUrl,
          )
        ) {
          print('');
          return;
        }
        setData({ ...payload, printing });
        setError('');
        const poll =
          !printing &&
          payload.registrations.some((r: any) => r.until || r.status !== 'APPROVED' || r.queues.length);
        // Static passes also leave the wallet when their event ends.
        if (payload.expiresIn !== null) {
          const untilExpiry = Math.max(250, payload.expiresIn);
          const delay = Math.min(poll ? 20000 : 2147483647, untilExpiry);
          timer = setTimeout(() => {
            if (delay === untilExpiry) setData(null);
            void load();
          }, delay);
        }
      } catch {
        if (active) {
          setData(null);
          setError('Couldn’t refresh passes. Check your connection.');
          timer = setTimeout(load, 10000);
        }
      }
    }
    function visible() {
      if (!document.hidden) refresh();
    }
    document.addEventListener('visibilitychange', visible);
    load();
    return () => {
      document.removeEventListener('visibilitychange', visible);
      active = false;
      clearTimeout(timer);
    };
  }, [version, status, router, printing, refresh]);
  return (
    <EventFrame>
      <div className="wrap wallet">
        <div className="eyebrow">Karyakram</div>
        <div className="row">
          <h1>My tickets</h1>
          {!printing && (
            <Link prefetch={false} className="outline" href="/tickets/history">
              <History /> Event history
            </Link>
          )}
        </div>
        {printing && (
          <div className="row">
            <button className="outline" onClick={() => print('')}>
              Back to tickets
            </button>
            <button className="primary" disabled={data?.printing !== printing} onClick={() => window.print()}>
              Print with photo ID required
            </button>
          </div>
        )}
        {error ? (
          <p role="alert">
            {error} <button onClick={refresh}>Retry</button>
          </p>
        ) : data?.printing !== printing ? (
          <p role="status">Fetching passes…</p>
        ) : (
          <>
            {!printing && !!data.notices.length && (
              <details>
                <summary>Registration updates</summary>
                {data.notices.map((n: any, i: number) => (
                  <p key={i}>
                    <strong>{n.registration.event.name}</strong> · {n.message}
                  </p>
                ))}
              </details>
            )}
            {data.registrations.length === 0 && (
              <p>
                No current registrations. Ended events are in your event history.{' '}
                <Link className="outline" href="/events">
                  Explore events
                </Link>
              </p>
            )}
            {data.registrations
              .filter((r: any) => !printing || r.id === printing)
              .map((r: any) => (
                <TicketCard key={r.id} r={r} refresh={refresh} print={print} />
              ))}
          </>
        )}
      </div>
    </EventFrame>
  );
}
