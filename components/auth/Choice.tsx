import type { ReactNode } from 'react';
export function Choice({
  active,
  title,
  description,
  children,
  onClick,
}: {
  active: boolean;
  title: string;
  description: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button type="button" className="kf-card" onClick={onClick} aria-pressed={active}>
      <span className="kf-symbol">{children}</span>
      <span>
        <b>{title}</b>
        <small>{description}</small>
      </span>
      <span aria-hidden className="kf-circle" />
    </button>
  );
}
export function Seal() {
  return (
    <svg viewBox="-54 -54 108 108" className="ka-seal" fill="none" stroke="#B08D57" aria-hidden>
      {Array.from({ length: 16 }, (_, i) => (
        <path key={i} transform={'rotate(' + i * 22.5 + ')'} d="M0-27 Q-13-39 0-51Q13-39 0-27Z M0-28V-45" />
      ))}
      <circle r="33" fill="#fcf3e0" />
      <circle r="28" strokeDasharray="1 3" />
      <path
        d="M-13 0l9 9 18-20"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="#246B52"
      />
    </svg>
  );
}
