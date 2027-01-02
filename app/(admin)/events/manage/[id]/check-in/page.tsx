'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { ArrowLeft, Camera, CheckCircle2, FileImage, ScanLine, Ticket, AlertCircle, X } from 'lucide-react';
import { useLiveEvent } from '@/components/useLiveEvent';
import { apiFetch } from '@/lib/api/client';
import { rulesSchema } from '@/lib/registrations/rules';
import type { LiveEvent } from '@/types/live';
import Reader, { isPassCode, readImage } from './Reader';
import styles from './checkin.module.css';

export default function CheckInPage() {
  const { id } = useParams<{ id: string }>();
  return <Gate key={id} id={id} />;
}
function Gate({ id }: { id: string }) {
  const [live, setLive] = useState<LiveEvent>();
  const [failure, setFailure] = useState('');
  const [retry, reload] = useState(0);
  const [zone, setZone] = useState('');
  const [activity, setActivity] = useState('');
  const [exit, setExit] = useState(false);
  const [identity, setIdentity] = useState(false);
  const [ticket, setTicket] = useState('');
  const [mode, setMode] = useState<'ready' | 'camera' | 'image' | 'manual' | 'captured'>('ready');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ success: boolean; text: string }>();
  const file = useRef<HTMLInputElement>(null);
  const sending = useRef(false);
  const revision = useLiveEvent(id, live?.canManage ? 'operations' : 'staff', !!live?.zones.length);
  const activities = rulesSchema
    .parse(live?.event.bookingRules ?? {})
    .options.filter((x) => x.kind === 'activity');
  const change = useCallback((next: 'ready' | 'camera' | 'manual' | 'image', message?: string) => {
    setMode(next);
    setTicket('');
    setIdentity(false);
    setStatus(message ? { success: false, text: message } : undefined);
  }, []);
  const stop = useCallback((message?: string) => change('ready', message), [change]);
  const capture = useCallback((code: string) => {
    setIdentity(false);
    setTicket(code);
    setStatus(undefined);
    setMode('captured');
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const res = await apiFetch('/api/v1/admin/events/' + id + '/live', { signal: controller.signal });
        if (!res.ok) throw Error();
        const data: LiveEvent = await res.json();
        if (controller.signal.aborted) return;
        setLive(data);
        setFailure('');
        setZone((prev) => (data.zones.some((z) => z.id === prev) ? prev : (data.zones[0]?.id ?? '')));
        if (!data.zones.length) stop();
      } catch {
        if (controller.signal.aborted) return;
        setLive(undefined);
        setZone('');
        stop();
        setFailure('Could not load the entrance. Check your connection and event access.');
      }
    }
    void refresh();
    return () => controller.abort();
  }, [id, revision, retry, stop]);

  async function chooseImage(photo: File) {
    change('image');
    if (photo.size > 10 * 1024 * 1024) return stop('Choose a QR image smaller than 10 MB.');
    try {
      const code = await readImage(photo);
      if (!code) return stop('No QR found. Try a clear close-up of the ticket QR.');
      if (!isPassCode(code)) return stop('Unrecognized QR. Choose a Karyakram ticket.');
      capture(code);
    } catch {
      stop('Could not read the image. Try a PNG or JPEG, or paste the pass code.');
    }
  }

  async function checkIn(e: React.FormEvent) {
    e.preventDefault();
    const ticketCode = ticket.trim();
    if (!ticketCode || !zone || sending.current) return;
    if (!isPassCode(ticketCode)) {
      setStatus({ success: false, text: 'Use the complete Karyakram pass code from My tickets.' });
      return;
    }
    sending.current = true;
    setLoading(true);
    setStatus(undefined);
    try {
      const res = await apiFetch('/api/v1/admin/check-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketCode, activity, identity, exit, zoneId: zone, eventId: id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatus({ success: false, text: data.error || 'Pass not accepted.' });
        return;
      }
      change('ready');
      setStatus({ success: true, text: (exit ? 'Checked out · ' : 'Checked in · ') + data.attendee });
      setLive(
        (prev) =>
          prev && {
            ...prev,
            zones: prev.zones.map((z) =>
              z.id === zone ? { ...z, currentOccupancy: data.currentOccupancy } : z,
            ),
          },
      );
    } catch {
      setStatus({
        success: false,
        text: 'Could not confirm the result. Check your connection and retry the same pass.',
      });
    } finally {
      sending.current = false;
      setLoading(false);
    }
  }
  const manual = mode === 'manual';
  const hasCode = mode === 'captured' || manual;
  return (
    <div className={styles.gate}>
      <header>
        <Link href={live?.canManage ? '/events/manage/' + id : '/staff/events/' + id}>
          <ArrowLeft />
          {live?.event.name || 'Back to event'}
        </Link>
        <h1>Event check-in</h1>
        <p>Scan a Karyakram ticket to record entry or exit.</p>
      </header>
      {failure ? (
        <div role="alert">
          {failure}
          <button type="button" onClick={() => reload((v) => v + 1)}>
            Retry
          </button>
        </div>
      ) : !live ? (
        <p role="status">Loading entrance…</p>
      ) : !live.zones.length ? (
        <p role="alert">No entrance is assigned to you for this event.</p>
      ) : (
        <form onSubmit={checkIn}>
          <fieldset disabled={loading || mode === 'image'}>
            <div className={styles.options}>
              {live.zones.length > 1 && (
                <label>
                  Gate
                  <select
                    value={zone}
                    onChange={(e) => {
                      setZone(e.target.value);
                      setStatus(undefined);
                    }}
                  >
                    {live.zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name} · {z.capacity - z.currentOccupancy} left
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Access point
                <select
                  value={activity}
                  onChange={(e) => {
                    setActivity(e.target.value);
                    setStatus(undefined);
                  }}
                >
                  <option value="">Main entrance</option>
                  {activities.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <div role="group" aria-label="Direction" className={styles.direction}>
                <button
                  type="button"
                  aria-pressed={!exit}
                  onClick={() => {
                    setExit(false);
                    setStatus(undefined);
                  }}
                >
                  Check in
                </button>
                <button
                  type="button"
                  aria-pressed={exit}
                  onClick={() => {
                    setExit(true);
                    setStatus(undefined);
                  }}
                >
                  Check out
                </button>
              </div>
            </div>
            {status && (
              <p
                className={styles.notice}
                data-success={status.success}
                role={status.success ? 'status' : 'alert'}
              >
                {status.success ? <CheckCircle2 /> : <AlertCircle />}
                {status.text}
              </p>
            )}
            {mode === 'camera' ? (
              <Reader capture={capture} stop={stop} />
            ) : mode === 'image' ? (
              <p role="status">Reading ticket image…</p>
            ) : hasCode ? (
              <div className={styles.review}>
                {manual ? (
                  <label>
                    Pass code
                    <input
                      type="text"
                      value={ticket}
                      onChange={(e) => {
                        setIdentity(false);
                        setStatus(undefined);
                        setTicket(e.target.value);
                      }}
                      id="ticketCode"
                      placeholder="Paste the K1… code"
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize="off"
                      autoFocus
                    />
                  </label>
                ) : (
                  <div className={styles.result} role="status">
                    <Ticket />
                    <div>
                      <strong>QR captured</strong>
                      <p>Confirm to verify this pass for {live.event.name}.</p>
                    </div>
                  </div>
                )}
                <label className={styles.identity}>
                  <input type="checkbox" checked={identity} onChange={(e) => setIdentity(e.target.checked)} />{' '}
                  I verified the attendee’s photo ID
                </label>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={loading || !ticket.trim() || !zone}
                >
                  {loading ? 'Checking pass…' : exit ? 'Confirm exit' : 'Confirm entry'}
                </button>
                <button type="button" onClick={() => stop()}>
                  <X />
                  {manual ? 'Cancel' : 'Discard scan'}
                </button>
              </div>
            ) : (
              <>
                <div className={styles.prompt}>
                  <ScanLine aria-hidden="true" />
                  <h2>{status?.success ? 'Ready for the next ticket' : 'Scan a ticket'}</h2>
                  <p>Camera images stay on this device.</p>
                  <button className={styles.primary} type="button" onClick={() => change('camera')}>
                    <Camera />
                    {status?.success ? 'Scan next ticket' : 'Start camera'}
                  </button>
                </div>
                <div className={styles.alternatives}>
                  <input
                    hidden
                    ref={file}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="QR image"
                    onChange={(e) => {
                      const photo = e.target.files?.[0];
                      e.target.value = '';
                      if (photo) void chooseImage(photo);
                    }}
                  />
                  <button type="button" onClick={() => file.current?.click()}>
                    <FileImage />
                    Choose QR image
                  </button>
                  <button type="button" onClick={() => change('manual')}>
                    <Ticket />
                    Enter pass code
                  </button>
                </div>
              </>
            )}
          </fieldset>
        </form>
      )}
    </div>
  );
}
