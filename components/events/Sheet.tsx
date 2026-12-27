import { useRef, useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
export function Sheet({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const start = useRef(0);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      el.close();
      document.body.style.overflow = before;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="ke-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="sheet">
        <div
          className="bar"
          onTouchStart={(e) => (start.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (e.changedTouches[0].clientY - start.current > 70) close();
          }}
        >
          <h2 id="ke-title">{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
