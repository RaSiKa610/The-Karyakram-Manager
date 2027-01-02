'use client';
import { apiFetch } from '@/lib/api/client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import type { Organization } from '@prisma/client';
import { Seal } from '@/components/auth/Choice';

export default function Workspace({
  role,
  intent,
  profile,
  drafts,
  canDraft,
  queue,
}: {
  role: string;
  intent: string;
  profile: Organization | null;
  canDraft: boolean;
  drafts: { id: string; name: string; workspace: string; canPublish: boolean }[];
  queue: Organization[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [edit, setEdit] = useState(!profile);
  const active = profile?.status === 'ACTIVE',
    admin = role === 'ADMIN';
  const held = profile?.status === 'REVIEW';
  async function save(data: object) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await apiFetch('/api/v1/organizer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok) {
        setError(result.error);
        return;
      }
      setEdit(false);
      if (result.status === 'ACTIVE') window.location.reload();
      else {
        setMessage('Changes saved.');
        router.refresh();
      }
    } catch {
      setError('Connection lost. Try again.');
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
    void save({ ...values, action: 'profile', submit: button?.value !== 'later' });
  }
  return (
    <div className="ka-shown" data-step="profile">
      <div className="kf-kicker">
        {admin ? 'Administrator' : active ? 'Organizer access active' : 'Organizer setup'}
      </div>
      {active && profile && <Seal />}
      <h2>
        {admin
          ? 'Profile reviews'
          : active
            ? 'Your workspace'
            : held
              ? 'Profile in review'
              : 'Your organizer profile'}
      </h2>
      <p>
        {admin
          ? 'Review organizer identity claims.'
          : active
            ? 'You can now publish events and invite staff.'
            : held
              ? 'An administrator will review your profile. You can prepare private drafts in the meantime.'
              : 'To publish under your own name, verify your email and complete your organizer profile.'}
      </p>
      {message && (
        <div className="kf-note kf-ok" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="kf-note kf-err" role="alert">
          {error}
        </div>
      )}
      {admin ? (
        <>
          {!queue.length && <p>No profiles awaiting review.</p>}
          {queue.map((q) => (
            <div key={q.userId}>
              <h3>{q.name}</h3>
              <p>{q.reviewReason}</p>
              <p>
                {q.kind} · {q.city} · {q.description} {q.website}
              </p>
              <button
                className="ka-cta"
                disabled={busy}
                onClick={() => save({ action: 'review', userId: q.userId, approve: true })}
              >
                Approve
              </button>
              <button
                className="ka-link"
                disabled={busy}
                onClick={() => save({ action: 'review', userId: q.userId, approve: false })}
              >
                Request changes
              </button>
            </div>
          ))}
        </>
      ) : active ? (
        <Link className="ka-cta" href="/dashboard">
          Open organizer dashboard
        </Link>
      ) : (
        !held && (
          <>
            {profile?.status === 'CHANGES' && (
              <div className="kf-note kf-warn">
                Check the organizer name and description, then resubmit for review.
              </div>
            )}
            {edit ? (
              <form onSubmit={submit}>
                <fieldset className="ka-rows" disabled={busy} style={{ border: 0, minWidth: 0 }}>
                  <label className="ka-field">
                    Organizer name
                    <span className="ka-entry">
                      <input required name="name" maxLength={100} defaultValue={profile?.name} />
                    </span>
                  </label>
                  <div className="ka-fields">
                    <label className="ka-field">
                      Type
                      <select name="kind" defaultValue={profile?.kind}>
                        {['Individual', 'Company', 'College', 'Community', 'Other'].map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                    <label className="ka-field">
                      City
                      <span className="ka-entry">
                        <input name="city" required maxLength={100} defaultValue={profile?.city} />
                      </span>
                    </label>
                  </div>
                  <label className="ka-field">
                    About the organizer
                    <textarea
                      required
                      name="description"
                      minLength={5}
                      maxLength={500}
                      defaultValue={profile?.description}
                    />
                  </label>
                  <label className="ka-field">
                    Website <small>(optional)</small>
                    <span className="ka-entry">
                      <input
                        name="website"
                        type="url"
                        placeholder="https://"
                        maxLength={250}
                        defaultValue={profile?.website || ''}
                      />
                    </span>
                  </label>
                  <label className="ka-field">
                    How will you use Karyakram?
                    <select name="intent" defaultValue={intent === 'ORGANIZE' ? intent : 'BOTH'}>
                      <option value="ORGANIZE">Organize events</option>
                      <option value="BOTH">Attend and organize events</option>
                    </select>
                  </label>
                </fieldset>
                <button type="submit" className="ka-cta" disabled={busy}>
                  Submit profile
                </button>
                <button type="submit" className="ka-link" value="later" disabled={busy}>
                  Save and finish later
                </button>
              </form>
            ) : (
              <button className="ka-cta" onClick={() => setEdit(true)}>
                Complete profile
              </button>
            )}
          </>
        )
      )}
      {canDraft && (
        <>
          <div className="kf-separator">private drafts</div>
          {drafts.map((d) => (
            <div key={d.id} id={'draft-' + d.id} className="kf-opt">
              <b>
                {d.name} · {d.workspace}
              </b>
              {d.canPublish ? (
                <button
                  className="ka-link"
                  disabled={busy}
                  onClick={() => save({ action: 'publish', eventId: d.id })}
                >
                  Publish
                </button>
              ) : (
                <span>Private</span>
              )}
            </div>
          ))}
          <Link href="/organizer/new" className="kf-second kf-spaced">
            Plan an event draft
          </Link>
        </>
      )}
      <div className="kf-opt">
        <Link className="ka-link" href={admin ? '/dashboard' : '/events'}>
          {admin ? 'Dashboard' : 'Browse as attendee'}
        </Link>
        <button type="button" className="ka-link" onClick={() => signOut({ callbackUrl: '/' })}>
          Sign out
        </button>
      </div>
    </div>
  );
}
