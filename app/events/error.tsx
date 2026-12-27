'use client';
import Link from 'next/link';
import './events.css';
export default function EventsError({ retry }: { retry: () => void }) {
  return (
    <div id="ke">
      <div className="empty" role="alert">
        <h1>Events couldn’t load</h1>
        <p>Check your connection and try again.</p>
        <button className="solid" onClick={retry}>
          Try again
        </button>
        <Link href="/">Back to home</Link>
      </div>
    </div>
  );
}
