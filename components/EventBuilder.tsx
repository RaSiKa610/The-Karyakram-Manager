'use client';

import { apiFetch } from '@/lib/api/client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { categories } from '@/lib/categories';
import { features } from '@/lib/features';
import { CoverPicker, useStorage } from '@/components/covers/CoverPicker';
import { initialCover, coverRequest } from '@/lib/covers';

export function EventBuilder({
  draft = false,
  spaces,
  selected,
}: {
  draft?: boolean;
  spaces: { id: string; name: string }[];
  selected?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cover, setCover] = useState(initialCover);

  const [form, setForm] = useState({
    name: '',
    organizationId: spaces.find((o) => o.id === selected)?.id ?? (spaces.length === 1 ? spaces[0].id : ''),
    category: 'SPORTS',
    venueName: '',
    venueAddress: '',
    city: '',
    latitude: '',
    longitude: '',
    online: false,
    date: '',
    startTime: '',
    endTime: '',
    totalCapacity: '',
    timeZone: '',
  });

  const storage = useStorage(
    '/api/v1/media/limits?organizationId=' + encodeURIComponent(form.organizationId),
  );
  const [access, setAccess] = useState<Record<string, string>>({});

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await apiFetch(draft ? '/api/v1/admin/events?draft=1' : '/api/v1/admin/events', {
        method: 'POST',
        ...coverRequest(cover, {
          ...form,
          organizationId: form.organizationId || undefined,
          latitude: form.latitude && !form.online ? Number(form.latitude) : null,
          longitude: form.longitude && !form.online ? Number(form.longitude) : null,
          accessFeatures: features.filter((k) => access[k] === 'yes'),
          unavailable: features.filter((k) => access[k] === 'no'),
          timeZone: form.timeZone.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone,
          totalCapacity: Number(form.totalCapacity),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to create event');
      }

      router.push(draft ? '/organizer' : '/dashboard');
      router.refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
      <header style={{ marginBottom: '2.5rem' }}>
        <h1 style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>Create New Event</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Define the essential details for your upcoming karyakram.
        </p>
      </header>

      {error && (
        <div
          style={{
            background: 'rgba(192, 85, 106, 0.15)',
            border: '1px solid rgba(192, 85, 106, 0.4)',
            color: '#f8a0b3',
            padding: '1rem',
            borderRadius: '12px',
            marginBottom: '2rem',
          }}
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="glass-card event-builder"
        style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', padding: '2.5rem' }}
      >
        {spaces.length > 0 && (
          <label>
            Publishing workspace
            <select
              style={inputStyle}
              required
              name="organizationId"
              value={form.organizationId}
              onChange={handleChange}
            >
              <option value="" disabled>
                Choose a workspace
              </option>
              {spaces.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name || 'Personal drafts'}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* Basic Info */}
        <div>
          <h3
            style={{
              fontSize: '1.2rem',
              marginBottom: '1rem',
              borderBottom: '1px solid var(--glass-border)',
              paddingBottom: '0.5rem',
            }}
          >
            Basic Information
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', gridColumn: '1 / -1' }}>
              <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                Event Name
              </label>
              <input
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                required
                placeholder="e.g. Summer Music Festival 2026"
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                Category
              </label>
              <select name="category" value={form.category} onChange={handleChange} style={inputStyle}>
                {categories.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label
                htmlFor="event-capacity"
                style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}
              >
                Total capacity
              </label>
              <input
                type="number"
                id="event-capacity"
                name="totalCapacity"
                placeholder="Maximum number of attendees"
                max="2147483647"
                value={form.totalCapacity}
                onChange={handleChange}
                required
                min="1"
                style={inputStyle}
              />
            </div>
          </div>
        </div>

        <CoverPicker
          category={form.category}
          title={form.name}
          storage={storage}
          draft={cover}
          onChange={setCover}
          disabled={loading}
        />
        {/* Location & Time */}
        <div style={{ marginTop: '1rem' }}>
          <h3
            style={{
              fontSize: '1.2rem',
              marginBottom: '1rem',
              borderBottom: '1px solid var(--glass-border)',
              paddingBottom: '0.5rem',
            }}
          >
            Location & Schedule
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', gridColumn: '1 / -1' }}>
              <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                Venue Name
              </label>
              <input
                type="text"
                name="venueName"
                value={form.venueName}
                onChange={handleChange}
                required
                placeholder="e.g. Grand Arena"
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', gridColumn: '1 / -1' }}>
              <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                Venue Address
              </label>
              <input
                type="text"
                name="venueAddress"
                value={form.venueAddress}
                onChange={handleChange}
                required
                placeholder="Street, city and country or Online"
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label>
                City
                <input
                  style={inputStyle}
                  name="city"
                  value={form.city}
                  onChange={handleChange}
                  maxLength={100}
                  disabled={form.online}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={form.online}
                  onChange={(e) => setForm({ ...form, online: e.target.checked })}
                />{' '}
                Online event
              </label>
              <label>Venue time zone (defaults to your device)</label>
              <input
                name="timeZone"
                value={form.timeZone}
                onChange={handleChange}
                placeholder="e.g. Asia/Kolkata"
                style={inputStyle}
              />
              <label>Event Date</label>
              <input
                type="date"
                name="date"
                value={form.date}
                onChange={handleChange}
                required
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  Start Time
                </label>
                <input
                  type="time"
                  name="startTime"
                  value={form.startTime}
                  onChange={handleChange}
                  required
                  style={inputStyle}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                  End Time
                </label>
                <input
                  type="time"
                  name="endTime"
                  value={form.endTime}
                  onChange={handleChange}
                  required
                  style={inputStyle}
                />
              </div>
            </div>
          </div>
        </div>

        {!form.online && (
          <details>
            <summary>Venue map pin (optional)</summary>
            <label>
              Latitude
              <input
                style={inputStyle}
                type="number"
                step="any"
                min={-90}
                max={90}
                name="latitude"
                value={form.latitude}
                onChange={handleChange}
                required={!!form.longitude}
              />
            </label>
            <label>
              Longitude
              <input
                style={inputStyle}
                type="number"
                step="any"
                min={-180}
                max={180}
                name="longitude"
                value={form.longitude}
                onChange={handleChange}
                required={!!form.latitude}
              />
            </label>
          </details>
        )}
        <details>
          <summary>Accessibility information</summary>
          {features.map((k) => (
            <label key={k} style={{ display: 'block', marginTop: 12 }}>
              {k}
              <select
                style={inputStyle}
                value={access[k] || ''}
                onChange={(e) => setAccess({ ...access, [k]: e.target.value })}
              >
                <option value="">Information not provided</option>
                <option value="yes">Available</option>
                <option value="no">Unavailable</option>
              </select>
            </label>
          ))}
        </details>
        <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
          <button
            type="button"
            onClick={() => router.back()}
            className="btn btn-outline"
            style={{ padding: '0.8rem 2rem' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ padding: '0.8rem 2rem' }}
          >
            {loading ? 'Saving…' : draft ? 'Save private draft' : 'Create Event'}
          </button>
        </div>
      </form>
    </div>
  );
}

const inputStyle = {
  background: 'var(--bg-top)',
  border: '1px solid var(--glass-border)',
  borderRadius: '12px',
  padding: '0.85rem 1.1rem',
  color: 'var(--text-primary)',
  fontFamily: 'inherit',
  fontSize: '1rem',
  outline: 'none',
  width: '100%',
};
