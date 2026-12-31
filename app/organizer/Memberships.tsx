'use client';
import { apiFetch } from '@/lib/api/client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
type Props = {
  owner: string | null;
  duties: boolean;
  invites: { organization: { id: string; name: string }; role: string; status: string }[];
  delegates: { userId: string; user: { email: string }; role: string; status: string }[];
};
export default function Memberships({ owner, duties, invites, delegates }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function send(data: object) {
    setBusy(true);
    try {
      const result = await apiFetch('/api/v1/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!result.ok) {
        setMessage((await result.json()).error);
        return;
      }
      setMessage('Workspace updated.');
      router.refresh();
    } catch {
      setMessage('Unable to connect. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  if (!owner && !duties && !invites.length) return null;
  return (
    <section aria-label="My workspaces" style={{ marginBottom: 24 }}>
      <div className="kf-kicker">My workspaces</div>
      <div className="kf-opt">
        <Link href="/tickets" className="ka-link">
          My tickets
        </Link>
        {duties && (
          <Link href="/staff/duties" className="ka-link">
            Staff duties
          </Link>
        )}
      </div>
      {owner && (
        <details>
          <summary style={{ cursor: 'pointer' }}>{owner} · Manage members</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send({ action: 'invite', ...Object.fromEntries(new FormData(e.currentTarget)) });
            }}
          >
            <label className="ka-field">
              Account email
              <span className="ka-entry">
                <input name="email" type="email" required maxLength={254} />
              </span>
            </label>
            <label className="ka-field">
              Access
              <select name="role">
                <option value="EDITOR">Editor · prepare drafts</option>
                <option value="MANAGER">Manager · publish and manage all events</option>
              </select>
            </label>
            <button className="ka-cta" disabled={busy}>
              Invite to workspace
            </button>
            <p>Invitations appear under Workspace in the recipient’s account.</p>
          </form>
          {delegates.map((d) => (
            <div className="kf-opt" key={d.userId}>
              <span style={{ overflowWrap: 'anywhere' }}>
                {d.user.email} · {d.role.toLowerCase()} · {d.status.toLowerCase()}
              </span>
              <button
                className="ka-link"
                disabled={busy}
                onClick={() => {
                  if (confirm('Remove workspace access for ' + d.user.email + '?'))
                    void send({ action: 'revoke', userId: d.userId });
                }}
              >
                Revoke
              </button>
            </div>
          ))}
        </details>
      )}
      {invites.map(({ organization, role, status }) => (
        <div key={organization.id}>
          <strong>{organization.name}</strong> · {role.toLowerCase()}
          {status === 'PENDING' ? (
            <div className="kf-opt">
              {[true, false].map((accept) => (
                <button
                  key={String(accept)}
                  className="ka-link"
                  disabled={busy}
                  onClick={() => send({ action: 'respond', organizationId: organization.id, accept })}
                >
                  {accept ? 'Accept' : 'Decline'}
                </button>
              ))}
            </div>
          ) : (
            <div className="kf-opt">
              {role === 'MANAGER' && (
                <Link className="ka-link" href={'/dashboard?org=' + organization.id}>
                  Manage events
                </Link>
              )}
              <Link href={'/organizer/new?org=' + organization.id} className="ka-link">
                Create draft
              </Link>
            </div>
          )}
        </div>
      ))}
      <p role="status">{message}</p>
    </section>
  );
}
