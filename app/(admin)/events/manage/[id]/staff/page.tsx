'use client';

import { apiFetch } from '@/lib/api/client';
import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import type { LiveEvent } from '@/types/live';
import { eventTime } from '@/lib/time';
import Link from 'next/link';
import styles from './StaffManagement.module.css';

export default function StaffManagementPage() {
  const { id: eventId } = useParams();
  const [assignments, setAssignments] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [zones, setZones] = useState<LiveEvent['zones']>([]);
  const [zoneTime, setZoneTime] = useState('UTC');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Duty Builder State
  const [showDutyModal, setShowDutyModal] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState<any>(null);
  const [newDuty, setNewDuty] = useState({
    zoneId: '',
    taskName: '',
    startTime: '',
    endTime: '',
    notes: '',
  });

  const [revision, refresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      if (cancelled) return;
      try {
        const [assignRes, liveRes] = await Promise.all([
          apiFetch(`/api/v1/admin/staff/invite?eventId=${eventId}`),
          apiFetch(`/api/v1/admin/events/${eventId}/live`),
        ]);

        const assignData = await assignRes.json();
        if (!liveRes.ok || !assignRes.ok) throw new Error('Unable to load staff data');
        const liveData: LiveEvent = await liveRes.json();

        if (cancelled) return;
        setAssignments(assignData.assignments || []);
        setName(liveData.event.name);
        setZones(liveData.zones);
        setZoneTime(liveData.event.timeZone);
      } catch (err) {
        console.error('Failed to fetch staff data', err);
      }
    };
    fetchData().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, revision]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.length < 2) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const res = await apiFetch(`/api/v1/admin/staff/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setSearchResults(data.staffMembers || []);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSearching(false);
    }
  };

  const inviteStaff = async (staffId: string) => {
    try {
      const res = await apiFetch('/api/v1/admin/staff/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId, eventId }),
      });
      if (res.ok) {
        setSearchQuery('');
        setSearchResults([]);
        refresh((v) => v + 1);
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to invite');
      }
    } catch (err) {
      alert('Invitation error');
    }
  };

  const openDutyBuilder = (assignment: any) => {
    setSelectedAssignment(assignment);
    setShowDutyModal(true);
  };

  const saveDuty = async () => {
    const zoneId = zones.length === 1 ? zones[0].id : newDuty.zoneId;
    if (!zoneId || !newDuty.taskName || !newDuty.startTime || !newDuty.endTime) {
      alert('Fill all required duty fields');
      return;
    }
    try {
      const res = await apiFetch('/api/v1/admin/staff/duty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId: selectedAssignment.id,
          ...newDuty,
          zoneId,
        }),
      });
      if (res.ok) {
        setShowDutyModal(false);
        setNewDuty({ zoneId: '', taskName: '', startTime: '', endTime: '', notes: '' });
        refresh((v) => v + 1);
      } else {
        const data = await res.json();
        alert(data.error);
      }
    } catch (err) {
      alert('Duty assignment error');
    }
  };

  if (loading) return <div className="royal-loader">Mobilizing Staff...</div>;

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <Link href={`/events/manage/${eventId}`} className={styles.backLink}>
          ← {name || 'Back to event'}
        </Link>
        <h1 className={styles.title}>Staff &amp; shifts</h1>
        <p className={styles.subtitle}>Invite staff and assign shifts.</p>
      </header>

      {/* Invitation Section */}
      <section className={styles.inviteSection}>
        <div className="glass-card" style={{ padding: '1.5rem' }}>
          <h3 style={{ marginBottom: '1rem' }}>Invite New Staff Member</h3>
          <div className={styles.searchWrapper}>
            <input
              type="text"
              placeholder="Enter full account email"
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              className={styles.searchInput}
            />
            {isSearching && <span className={styles.loader}></span>}
          </div>

          {searchResults.length > 0 && (
            <div className={styles.resultsList}>
              {searchResults.map((user: any) => (
                <div key={user.id} className={styles.resultItem}>
                  <div>
                    <strong>
                      {user.firstName} {user.lastName}
                    </strong>
                    <br />
                    <span style={{ fontSize: '0.8rem', opacity: 0.7 }}>{user.email}</span>
                  </div>
                  <button
                    onClick={() => inviteStaff(user.id)}
                    className="btn btn-primary"
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
                  >
                    Send Invitation
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Assignment List */}
      <section className={styles.listSection}>
        <h2 style={{ marginBottom: '1.5rem' }}>Event Roster</h2>
        <div className={styles.rosterGrid}>
          {assignments.length === 0 ? (
            <div
              className="glass-card"
              style={{ padding: '3rem', textAlign: 'center', gridColumn: '1 / -1' }}
            >
              <p style={{ color: 'var(--text-muted)' }}>No staff members invited yet.</p>
            </div>
          ) : (
            assignments.map((assignment: any) => (
              <div key={assignment.id} className="glass-card" style={{ padding: '1.5rem' }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: '1rem',
                  }}
                >
                  <div>
                    <h4 style={{ fontSize: '1.2rem', marginBottom: '0.2rem' }}>
                      {assignment.staff.firstName} {assignment.staff.lastName}
                    </h4>
                    <span className={styles.badge} data-status={assignment.status}>
                      {assignment.status}
                    </span>
                  </div>
                  {assignment.status === 'ACCEPTED' && (
                    <button
                      onClick={() => openDutyBuilder(assignment)}
                      className="btn btn-outline"
                      style={{ padding: '0.3rem 0.7rem', fontSize: '0.8rem' }}
                    >
                      + Duty
                    </button>
                  )}
                </div>

                <div className={styles.dutyList}>
                  {assignment.duties?.map(
                    (d: {
                      id: string;
                      taskName: string;
                      zone: { name: string };
                      startTime: string;
                      endTime: string;
                    }) => (
                      <p key={d.id}>
                        {d.taskName} · {d.zone.name} · {eventTime(d.startTime, zoneTime)} –{' '}
                        {eventTime(d.endTime, zoneTime)} ({zoneTime})
                      </p>
                    ),
                  )}
                  {!assignment.duties?.length && (
                    <p>{assignment.status === 'ACCEPTED' ? 'No duties assigned' : assignment.status}</p>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Duty Builder Modal */}
      {showDutyModal && (
        <div className={styles.modalOverlay}>
          <div className={`${styles.modal} glass-card`}>
            <h3>Assign Duty: {selectedAssignment.staff.firstName}</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
              Use the event schedule in {zoneTime}. Check-in access is active only during the assigned shift.
            </p>

            {zones.length > 1 && (
              <div className={styles.formGroup}>
                <label>Location (Zone)</label>
                <select
                  aria-label="Location (zone)"
                  value={newDuty.zoneId}
                  onChange={(e) => setNewDuty({ ...newDuty, zoneId: e.target.value })}
                >
                  <option value="">Select a zone...</option>
                  {zones.map((z: any) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={styles.formGroup}>
              <label>Task Description</label>
              <input
                type="text"
                placeholder="e.g. VIP Gate Supervision"
                value={newDuty.taskName}
                onChange={(e) => setNewDuty({ ...newDuty, taskName: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div className={styles.formGroup}>
                <label>Shift Start</label>
                <input
                  type="datetime-local"
                  value={newDuty.startTime}
                  onChange={(e) => setNewDuty({ ...newDuty, startTime: e.target.value })}
                />
              </div>
              <div className={styles.formGroup}>
                <label>Shift End</label>
                <input
                  type="datetime-local"
                  value={newDuty.endTime}
                  onChange={(e) => setNewDuty({ ...newDuty, endTime: e.target.value })}
                />
              </div>
            </div>

            <div className={styles.modalActions}>
              <button onClick={() => setShowDutyModal(false)} className="btn btn-outline">
                Cancel
              </button>
              <button onClick={saveDuty} className="btn btn-primary">
                Establish Duty
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
