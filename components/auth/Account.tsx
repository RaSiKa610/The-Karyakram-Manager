import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import AccountFrame from './AccountFrame';
import Forms from './Forms';
import './auth.css';

// Only the bundled illustration is inlined, never user-supplied markup.
const art = readFileSync(join(process.cwd(), 'components/auth/jharokha.svg'), 'utf8');
export default function Account({
  start,
  children,
}: {
  start?: 'login' | 'intent' | 'recover';
  children?: React.ReactNode;
}) {
  return (
    <AccountFrame artwork={<div dangerouslySetInnerHTML={{ __html: art }} />}>
      {start ? (
        <Forms
          start={start}
          inbox={
            process.env.AUTH_MAIL === 'mailpit' ? (process.env.MAILPIT_PORT === '1026' ? 8026 : 8025) : null
          }
        />
      ) : (
        children
      )}
    </AccountFrame>
  );
}
