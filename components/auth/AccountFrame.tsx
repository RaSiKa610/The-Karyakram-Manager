'use client';
import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';

export default function AccountFrame({
  children,
  artwork,
}: {
  children: React.ReactNode;
  artwork: React.ReactNode;
}) {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    // Keep the submit target in place until pointer-up when the keyboard closes.
    let timer: ReturnType<typeof setTimeout>;
    function focus() {
      clearTimeout(timer);
      if (document.activeElement?.matches('input:not([type=checkbox]),textarea')) setTyping(true);
      else blur();
    }
    function blur() {
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 350);
    }
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
    };
  }, []);
  const [paused, pause] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    function follow() {
      pause(mq.matches);
    }
    follow();
    mq.addEventListener('change', follow);
    return () => mq.removeEventListener('change', follow);
  }, []);
  const playing = paused === false;
  return (
    <div id="ka-tour" data-playing={playing}>
      <div className="ka-main" data-typing={typing}>
        <div className="ka-art">
          {artwork}
          <button
            className="ka-pause"
            type="button"
            onClick={() => pause(playing)}
            aria-label={playing ? 'Pause animation' : 'Play animation'}
          >
            {playing ? <Pause /> : <Play />}
          </button>
        </div>
        <div className="ka-pane">
          <div className="ka-inner">
            <Link href="/" className="brandLink">
              <Image
                unoptimized
                priority
                width={746}
                height={192}
                className="ka-logo"
                src="/home/logo.svg"
                alt="Karyakram home"
              />
            </Link>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
