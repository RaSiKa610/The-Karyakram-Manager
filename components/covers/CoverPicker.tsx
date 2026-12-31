'use client';

import { apiFetch } from '@/lib/api/client';
import { useRef, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ImagePlus, RotateCcw, Monitor, Smartphone } from 'lucide-react';
import {
  coverChoice,
  coverRequest,
  defaultFraming,
  defaultTheme,
  initialCover,
  themes,
  allowedTypes,
  maxCoverBytes,
  type Cover,
  type CoverDraft,
} from '@/lib/covers';
import CoverArt from './CoverArt';
import styles from './covers.module.css';

const adjustments = [
  ['coverZoom', 'Zoom', 100, 250],
  ['coverX', 'Horizontal position', 0, 100],
  ['coverY', 'Vertical position', 0, 100],
  ['coverShade', 'Shade', 0, 70],
] as const;

type Props = {
  category: string;
  title: string;
  draft: CoverDraft;
  onChange: (draft: CoverDraft) => void;
  disabled: boolean;
  current?: string | null;
  storage?: StorageInfo;
};
type StorageInfo = {
  previous?: string | null;
  imageLimit: number;
  blocked: boolean;
  warning: boolean;
  remaining: number;
  state?: string;
};
export function useStorage(url: string, revision?: string | null) {
  const [info, setInfo] = useState<StorageInfo>();
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 1500;
    async function refresh() {
      try {
        const response = await apiFetch(url);
        if (!response.ok) return;
        const data = await response.json();
        if (!live) return;
        setInfo(data);
        if (data.state === 'processing' || data.state === 'legacy') {
          timer = setTimeout(refresh, delay);
          delay = Math.min(30000, delay * 2);
        }
      } catch {
        /* The server enforces quota even if this hint is unavailable. */
      }
    }
    void refresh();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [url, revision]);
  return info;
}
function StorageHint({ info }: { info?: StorageInfo }) {
  if (!info) return null;
  const status = info.blocked
    ? 'Storage is full. Built-in themes remain available.'
    : info.warning
      ? 'Shared storage is running low.'
      : '';
  return (
    <div role="status">
      {status && <p>{status}</p>}
      {info.state === 'processing' || info.state === 'legacy' ? (
        <p>
          <span className={styles.processing} aria-hidden="true" />
          Preparing cover sizes… Your preview is available.
        </p>
      ) : info.state === 'partial' ? (
        <p>Cover saved. Some optimized sizes are unavailable.</p>
      ) : null}
    </div>
  );
}

export function CoverPicker({ category, title, draft, onChange, disabled, current, storage }: Props) {
  const maxBytes = storage?.imageLimit ?? maxCoverBytes;
  const mb = maxBytes / (1024 * 1024);
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [mobile, setMobile] = useState(false);
  const choice = draft.choice;
  const selected = choice === 'auto' ? defaultTheme(category) : choice;
  const image = selected === 'kamal' || selected === 'utsav' ? themes[selected] : (current ?? null);
  const preview = { ...draft, category, bannerImageUrl: image };
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  async function chooseFile(file: File) {
    setError('');
    if (!allowedTypes.includes(file.type) || !file.size || file.size > maxBytes) {
      setError('Choose a JPG, PNG or WebP up to ' + mb + ' MB. Your previous selection is unchanged.');
      return;
    }
    try {
      const img = await createImageBitmap(file);
      const pixels = img.width * img.height;
      img.close();
      if (pixels > 32000000) {
        setError('Choose an image up to 32 megapixels.');
        return;
      }
      setUrl(URL.createObjectURL(file));
      onChange({ ...defaultFraming, choice: 'upload', file });
    } catch {
      setError('This file could not be read. Try a different JPG, PNG or WebP.');
    }
  }

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend>Event cover</legend>
      <div className={styles.previews}>
        <div className={styles.options}>
          {(['kamal', 'utsav'] as const).map((id) => (
            <button
              type="button"
              key={id}
              aria-pressed={selected === id}
              onClick={() => {
                onChange({ ...defaultFraming, choice: id });
                setError('');
              }}
            >
              <span className={styles.swatch} style={{ backgroundImage: 'url(' + themes[id] + ')' }} />
              <span>{id === 'kamal' ? 'Kamal' : 'Utsav'}</span>
              {selected === id && <Check size={15} aria-hidden />}
            </button>
          ))}
          <button
            type="button"
            className={styles.upload}
            aria-pressed={selected === 'upload' || selected === 'existing'}
            disabled={storage?.blocked}
            onClick={() => input.current?.click()}
          >
            <ImagePlus size={21} aria-hidden />
            {selected === 'upload' || selected === 'existing' ? 'Replace image' : 'Upload image'}
          </button>
          <input
            type="file"
            aria-label="Upload cover image"
            hidden
            ref={input}
            accept={allowedTypes.join(',')}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file) void chooseFile(file);
            }}
          />
        </div>
        <StorageHint info={storage} />
        <p>JPG, PNG or WebP up to {mb} MB. Use a landscape image you have permission to publish.</p>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.mode}>
          <span>Cover preview</span>
          <button
            type="button"
            aria-label="Desktop preview"
            aria-pressed={!mobile}
            onClick={() => setMobile(false)}
          >
            <Monitor size={17} />
          </button>
          <button
            type="button"
            aria-label="Mobile preview"
            aria-pressed={mobile}
            onClick={() => setMobile(true)}
          >
            <Smartphone size={17} />
          </button>
        </div>
        <div className={mobile ? styles.mobile : styles.preview}>
          <CoverArt event={preview} fill preview={selected === 'upload' ? url : undefined} />
          <span className={styles.caption}>{title.trim() || 'Your event name'}</span>
        </div>
      </div>
      <div className={styles.adjustments}>
        {adjustments.map(([field, label, min, max]) => (
          <label key={field}>
            <span>
              {label} <output>{draft[field]}%</output>
            </span>
            <input
              type="range"
              aria-label={label}
              min={min}
              max={max}
              value={draft[field]}
              onChange={(e) => onChange({ ...draft, [field]: e.currentTarget.valueAsNumber })}
            />
          </label>
        ))}
      </div>
      <div className={styles.reset}>
        <button
          type="button"
          onClick={() => {
            onChange(initialCover);
            setError('');
          }}
        >
          <RotateCcw size={14} /> Restore default
        </button>
        <span>
          {choice === 'auto'
            ? 'Follows event category'
            : (draft.file?.name ?? (choice === 'existing' ? 'Your uploaded image' : 'Custom theme'))}
        </span>
      </div>
    </fieldset>
  );
}

function fromEvent(event: Cover): CoverDraft {
  const { coverX, coverY, coverZoom, coverShade, bannerImageUrl } = event;
  return { coverX, coverY, coverZoom, coverShade, choice: coverChoice(bannerImageUrl) };
}

export function EditCover({ event }: { event: Cover & { name: string; id: string } }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Cover>(event);
  const storage = useStorage('/api/v1/admin/events/' + event.id + '/cover', saved.bannerImageUrl);
  const [draft, setDraft] = useState(() => fromEvent(event));
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function save(restore?: string) {
    setBusy(true);
    setMessage('');
    try {
      const res = await apiFetch('/api/v1/admin/events/' + event.id + '/cover', {
        ...(restore
          ? { method: 'PATCH', headers: { 'X-Restore-Cover': restore } }
          : { method: 'PUT', ...coverRequest(draft) }),
      });
      const result = await res.json();
      if (!res.ok) {
        setMessage(result.error ?? 'Could not save this cover.');
        return;
      }
      setSaved(result.event);
      setDraft(fromEvent(result.event));
      setEditing(false);
      setMessage(restore ? 'Previous cover restored.' : 'Cover saved.');
      router.refresh();
    } catch {
      setMessage('The cover could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.editor}>
      {editing ? (
        <>
          <CoverPicker
            category={saved.category}
            title={event.name}
            current={saved.bannerImageUrl}
            storage={storage}
            draft={draft}
            onChange={setDraft}
            disabled={busy}
          />
          <div className={styles.controls}>
            {storage?.previous && (
              <button type="button" disabled={busy} onClick={() => save(storage.previous ?? undefined)}>
                Restore previous upload
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(fromEvent(saved));
                setEditing(false);
                setMessage('');
              }}
            >
              Cancel
            </button>
            <button type="button" disabled={busy} onClick={() => save()}>
              {busy ? 'Saving…' : 'Save cover'}
            </button>
          </div>
        </>
      ) : (
        <div className={styles.summary}>
          <div>
            <CoverArt event={saved} thumbnail fill />
          </div>
          <strong>Event cover</strong>
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setMessage('');
            }}
          >
            Edit cover
          </button>
        </div>
      )}
      {!editing && <StorageHint info={storage} />}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
