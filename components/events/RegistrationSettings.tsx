'use client';
import { useRouter } from 'next/navigation';
import { useState, useCallback } from 'react';
import { apiFetch } from '@/lib/api/client';
import { transact } from './Booking';
import { rulesSchema, selection, type Rules, type Option } from '@/lib/registrations/rules';
import { venueInstant } from '@/lib/time';
import { formatInTimeZone } from 'date-fns-tz';
import styles from './settings.module.css';

export default function RegistrationSettings({ id, expanded = false }: { id: string; expanded?: boolean }) {
  const router = useRouter();
  const [event, setEvent] = useState<any>();
  const [rules, setRules] = useState<Rules>(rulesSchema.parse({}));
  const [busy, wait] = useState(false);
  const [message, notify] = useState('');
  async function load() {
    try {
      const res = await apiFetch('/api/v1/admin/events/' + id + '/registration');
      if (!res.ok) throw Error();
      const info = await res.json();
      setEvent(info);
      setRules(rulesSchema.parse(info.bookingRules));
    } catch {
      notify('Unable to load settings. Reopen to retry.');
    }
  }
  async function run(action: string, registrationId?: string) {
    if (
      action === 'cancelEvent' &&
      !confirm('Cancel this event and invalidate every pass? All registered attendees will be notified.')
    )
      return;
    wait(true);
    notify('');
    try {
      await transact(id, { action, registrationId, rules: action === 'configure' ? rules : undefined });
      await load();
      router.refresh();
      notify('Changes saved.');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const setOpen = useCallback(
    (node: HTMLDetailsElement | null) => {
      if (node && expanded) node.open = true;
    },
    [expanded],
  );
  function option(index: number, patch: Partial<Option>) {
    setRules({ ...rules, options: rules.options.map((x, i) => (i === index ? { ...x, ...patch } : x)) });
  }
  function add(kind: 'pass' | 'activity') {
    const item = rulesSchema.parse({
      options: [
        {
          id: crypto.randomUUID(),
          kind,
          label: kind === 'pass' ? 'General' : 'Workshop',
          capacity: event.totalCapacity,
        },
      ],
    }).options[0];
    setRules({ ...rules, options: [...rules.options, item] });
  }
  function when(title: string, time: string | undefined, save: (value: string | undefined) => void) {
    return (
      <label>
        {title}
        <input
          type="datetime-local"
          value={time ? formatInTimeZone(time, event.timeZone, "yyyy-MM-dd'T'HH:mm") : ''}
          onChange={(e) => save(venueInstant(e.target.value, event.timeZone)?.toISOString())}
        />
      </label>
    );
  }
  return (
    <details
      ref={setOpen}
      className={styles.panel}
      onToggle={(e) => {
        if (e.currentTarget.open) load();
      }}
    >
      <summary>Registration settings &amp; approvals</summary>
      {event && (
        <>
          {!event._count.registrations && event.status === 'UPCOMING' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run('configure');
              }}
            >
              <p>
                All times use {event.timeZone}. Set prices in INR for simulation only. Settings lock once
                registration starts.
              </p>
              <div>
                {when('Registration closes', rules.closes, (closes) => setRules({ ...rules, closes }))}
                {when('Paid cancellation deadline', rules.refundUntil, (refundUntil) =>
                  setRules({ ...rules, refundUntil }),
                )}
                <label>
                  Entry
                  <select
                    value={rules.entry || ''}
                    onChange={(e) =>
                      setRules({ ...rules, entry: (e.target.value as Rules['entry']) || undefined })
                    }
                  >
                    <option value="">By event category</option>
                    <option value="single">Single entry</option>
                    <option value="multiple">Re-entry after exit</option>
                    <option value="daily">Once a day</option>
                  </select>
                </label>
                <label>
                  Travel buffer in minutes
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={rules.travel}
                    onChange={(e) => setRules({ ...rules, travel: +e.target.value })}
                  />
                </label>
                <label>
                  Registration question
                  <input
                    maxLength={160}
                    placeholder="Optional"
                    value={rules.prompt || ''}
                    onChange={(e) => setRules({ ...rules, prompt: e.target.value || undefined })}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={rules.approval}
                    onChange={(e) => setRules({ ...rules, approval: e.target.checked })}
                  />{' '}
                  Require approval
                </label>
              </div>
              {rules.options.map((x, i) => (
                <fieldset key={x.id}>
                  <legend>{x.kind}</legend>
                  <div>
                    <label>
                      Name
                      <input
                        required
                        maxLength={160}
                        value={x.label}
                        onChange={(e) => option(i, { label: e.target.value })}
                      />
                    </label>
                    <label>
                      Capacity
                      <input
                        required
                        type="number"
                        min={1}
                        max={event.totalCapacity}
                        value={x.capacity}
                        onChange={(e) => option(i, { capacity: +e.target.value })}
                      />
                    </label>
                    <label>
                      Price in INR
                      <input
                        required
                        type="number"
                        step=".01"
                        min={0}
                        value={x.price / 100}
                        onChange={(e) => option(i, { price: Math.round(+e.target.value * 100) })}
                      />
                    </label>
                    {event.zones.length > 1 && (
                      <label>
                        Zone
                        <select
                          value={x.zone || ''}
                          onChange={(e) => option(i, { zone: e.target.value || undefined })}
                        >
                          <option value="">Any zone</option>
                          {event.zones.map((z: any) => (
                            <option key={z.id} value={z.id}>
                              {z.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {x.kind === 'activity' && (
                      <>
                        {when('Starts', x.start, (start) => option(i, { start }))}
                        {when('Ends', x.end, (end) => option(i, { end }))}
                      </>
                    )}
                    {(
                      [
                        'restricted',
                        'competition',
                        'dedicated',
                        'recorded',
                        'attendance',
                        'required',
                      ] as const
                    )
                      .filter((k) => k === 'restricted' || x.kind === 'activity')
                      .map((k) => (
                        <label key={k}>
                          <input
                            type="checkbox"
                            checked={x[k]}
                            onChange={(e) => option(i, { [k]: e.target.checked })}
                          />
                          {
                            {
                              restricted: 'VIP · ID required',
                              competition: 'Competition',
                              dedicated: 'Separate QR',
                              recorded: 'Recorded',
                              attendance: 'Attendance required',
                              required: 'Mandatory bundle',
                            }[k]
                          }
                        </label>
                      ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setRules({ ...rules, options: rules.options.filter((y) => y.id !== x.id) })
                    }
                  >
                    Remove
                  </button>
                </fieldset>
              ))}
              <button type="button" onClick={() => add('pass')}>
                + Pass
              </button>{' '}
              <button type="button" onClick={() => add('activity')}>
                + Activity
              </button>{' '}
              <button disabled={busy}>Save settings</button>
            </form>
          ) : (
            <p>{event._count.registrations} active registrations</p>
          )}
          {event.registrations.map((r: any) => (
            <section key={r.id}>
              <strong>
                {r.user.firstName} {r.user.lastName}
              </strong>{' '}
              ·{' '}
              {selection(rules, r.selections)
                .map((x) => x.label)
                .join(', ')}
              <p>{r.answer}</p>
              <button disabled={busy} onClick={() => run('approve', r.id)}>
                Approve
              </button>{' '}
              <button disabled={busy} onClick={() => run('reject', r.id)}>
                Decline
              </button>
            </section>
          ))}
          {['UPCOMING', 'ONGOING'].includes(event.status) && (
            <button disabled={busy} onClick={() => run('cancelEvent')}>
              Cancel entire event
            </button>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
