import { useEffect, useRef, useState } from 'react';
import { CameraOff, Scan } from 'lucide-react';
import styles from './checkin.module.css';

// Only the server can verify the signature and grant admission.
export function isPassCode(code: string) {
  return code.length <= 512 && /^K1\.[\w-]+\.\d+\.[\w-]{0,80}\.[MP]\.[\w-]{86}$/.test(code);
}

type Decoder = (typeof import('jsqr'))['default'];
function readQr(
  source: CanvasImageSource,
  width: number,
  height: number,
  canvas: HTMLCanvasElement,
  decode: Decoder,
  live: boolean,
) {
  // The camera preview is square. Don't pick up a neighbour's ticket outside it.
  const w = live ? Math.min(width, height) : width;
  const h = live ? w : height;
  const scale = Math.min(1, (live ? 720 : 1600) / Math.max(w, h));
  const targetWidth = Math.round(w * scale),
    targetHeight = Math.round(h * scale);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error();
  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h, 0, 0, targetWidth, targetHeight);
  const frame = ctx.getImageData(0, 0, targetWidth, targetHeight);
  return decode(frame.data, frame.width, frame.height, { inversionAttempts: 'dontInvert' })?.data.trim();
}

export async function readImage(file: File) {
  const decode = (await import('jsqr')).default;
  const photo = new Image();
  const url = URL.createObjectURL(file);
  try {
    photo.src = url;
    await photo.decode();
    return readQr(
      photo,
      photo.naturalWidth,
      photo.naturalHeight,
      document.createElement('canvas'),
      decode,
      false,
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function Reader({
  capture,
  stop,
}: {
  capture: (code: string) => void;
  stop: (reason?: string) => void;
}) {
  const preview = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState('Starting camera…');
  useEffect(() => {
    const video = preview.current!;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let closed = false;
    function release() {
      closed = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
    function cancel(reason: string) {
      if (closed) return;
      release();
      stop(reason);
    }
    const pause = () => cancel('Camera paused. Start the scanner again when you’re ready.');
    function visibility() {
      if (document.hidden) pause();
    }
    async function start() {
      if (!window.isSecureContext)
        return cancel('Camera access needs HTTPS or localhost. Choose a QR image or paste the pass code.');
      if (!navigator.mediaDevices?.getUserMedia)
        return cancel(
          'Camera access is unavailable in this browser. Choose a QR image or paste the pass code.',
        );
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        });
        if (closed) {
          release();
          return;
        }
        stream.getVideoTracks()[0]?.addEventListener('ended', pause, { once: true });
        video.srcObject = stream;
        await video.play();
        const decode = (await import('jsqr')).default;
        if (closed) return;
        const canvas = document.createElement('canvas');
        setMessage('Hold one Karyakram QR code inside the frame.');
        function scan() {
          if (closed) return;
          try {
            if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
              const code = readQr(video, video.videoWidth, video.videoHeight, canvas, decode, true);
              if (code) {
                if (isPassCode(code)) {
                  release();
                  capture(code);
                  return;
                }
                setMessage('Unrecognized QR. Show a ticket from Karyakram’s My tickets page.');
              }
            }
            timer = window.setTimeout(scan, 160);
          } catch {
            cancel('Unable to read the camera. Try a QR image or paste the pass code.');
          }
        }
        scan();
      } catch (error) {
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        cancel(
          denied
            ? 'Camera access denied. Allow the camera in browser settings or choose a QR image.'
            : 'Camera unavailable. Close other camera apps and retry, or choose a QR image.',
        );
      }
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', pause);
    void start();
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', pause);
      release();
    };
  }, [capture, stop]);
  return (
    <div className={styles.reader}>
      <div className={styles.frame}>
        <video aria-label="Ticket scanner preview" ref={preview} muted playsInline autoPlay />
        <Scan aria-hidden="true" />
      </div>
      <p aria-live="polite">{message}</p>
      <button type="button" onClick={() => stop()}>
        <CameraOff />
        Stop camera
      </button>
    </div>
  );
}
