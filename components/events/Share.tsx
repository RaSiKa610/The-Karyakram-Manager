import { activity } from './activity';
import { useState } from 'react';
import { Copy, Download, Share2 } from 'lucide-react';
import { coverSource } from '@/lib/covers';
import type { Item } from './model';
const sizes = { Story: [1080, 1920], Square: [1080, 1080], Landscape: [1200, 630] };
async function image(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
async function download(e: Item, url: string, format: keyof typeof sizes) {
  const qr = await import('qrcode');
  const [art, logo, code] = await Promise.all([
    image(coverSource(e)),
    image('/home/logo.svg'),
    qr.toDataURL(url, { width: 400, margin: 2 }).then(image),
    document.fonts.ready,
  ]);
  const canvas = document.createElement('canvas');
  const [w, h] = sizes[format];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const wide = format === 'Landscape';
  const area = wide ? w * 0.46 : w,
    height = wide ? h : h * 0.53;
  ctx.fillStyle = '#fcf9f3';
  ctx.fillRect(0, 0, w, h);
  const s = (Math.max(area / art.naturalWidth, height / art.naturalHeight) * e.coverZoom) / 100;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, area, height);
  ctx.clip();
  ctx.drawImage(
    art,
    ((area - art.naturalWidth * s) * e.coverX) / 100,
    ((height - art.naturalHeight * s) * e.coverY) / 100,
    art.naturalWidth * s,
    art.naturalHeight * s,
  );
  ctx.fillStyle = 'rgba(24,7,18,' + e.coverShade / 100 + ')';
  ctx.fillRect(0, 0, area, height);
  ctx.restore();
  const left = wide ? area + 45 : 56,
    top = wide ? 55 : height + 50,
    space = w - left - 45;
  ctx.drawImage(logo, left, top, 255, 66);
  ctx.fillStyle = '#581c2c';
  ctx.font = '600 ' + (wide ? 46 : 63) + 'px KFair, Georgia';
  ctx.fillText(e.name, left, top + (format === 'Story' ? 275 : 170), space);
  ctx.font = '500 ' + (wide ? 28 : 38) + 'px KInter, sans-serif';
  ctx.fillText(e.dateLabel + ' · ' + e.time, left, top + (format === 'Story' ? 366 : 244), space);
  ctx.fillText(e.venue + ' · ' + e.location, left, top + (format === 'Story' ? 435 : 300), space);
  ctx.drawImage(code, w - 210, h - 210, 170, 170);
  ctx.font = '500 26px KInter, sans-serif';
  ctx.fillText('Scan for event details', left, h - 110, space - 180);
  const a = document.createElement('a');
  a.download = 'Karyakram-' + format + '.png';
  a.href = canvas.toDataURL();
  a.click();
}
export function Share({ event, ids }: { event?: Item; ids: string[] }) {
  const [message, setMessage] = useState('');
  const url =
    location.origin +
    '/events' +
    (event ? '/' + event.id : '?' + new URLSearchParams(ids.map((id) => ['ids', id])).toString());
  const shared = () => {
    if (event) activity(event.id, 'share');
  };
  const title = event?.name || 'My Karyakram selection';
  const link = encodeURIComponent(url),
    text = encodeURIComponent(title);
  const channels = {
    WhatsApp: 'https://wa.me/?text=' + text + '%20' + link,
    LinkedIn: 'https://www.linkedin.com/sharing/share-offsite/?url=' + link,
    Facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + link,
    X: 'https://twitter.com/intent/tweet?text=' + text + '&url=' + link,
    Email: 'mailto:?subject=' + text + '&body=' + link,
  };
  return (
    <>
      <h3>{title}</h3>
      <div className="row wrap">
        <button
          className="solid"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              shared();
              setMessage('Link copied');
            } catch {
              setMessage('Select and copy the link below.');
            }
          }}
        >
          <Copy /> Copy link
        </button>
        {typeof navigator.share === 'function' && (
          <button
            className="chip"
            onClick={() =>
              navigator
                .share({ title, url })
                .then(shared)
                .catch(() => setMessage('Sharing cancelled'))
            }
          >
            <Share2 /> Share
          </button>
        )}
      </div>
      <input readOnly aria-label="Event link" value={url} onFocus={(e) => e.target.select()} />
      <div className="row wrap">
        {Object.entries(channels).map(([key, href]) => (
          <a key={key} onClick={shared} className="chip" href={href} target="_blank" rel="noreferrer">
            {key} ↗
          </a>
        ))}
      </div>
      {event && (
        <>
          <h3>Download a share card</h3>
          <div className="row wrap">
            {(Object.keys(sizes) as (keyof typeof sizes)[]).map((key) => (
              <button
                key={key}
                className="chip"
                onClick={async () => {
                  try {
                    setMessage('Preparing card…');
                    await download(event, url, key);
                    setMessage('Card ready');
                  } catch {
                    setMessage('Card unavailable. Try copying the link.');
                  }
                }}
              >
                <Download />
                {key}
              </button>
            ))}
          </div>
        </>
      )}
      {['127.0.0.1', 'localhost'].includes(location.hostname) && (
        <p>Local preview · links and QR codes only work on this computer.</p>
      )}
      <p role="status">{message}</p>
    </>
  );
}
