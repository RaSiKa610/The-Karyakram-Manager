import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import type { Option } from './rules';
function key() {
  const secret = process.env.TICKET_PRIVATE_KEY;
  if (!secret) throw Error('Configure TICKET_PRIVATE_KEY');
  const k = createPrivateKey({ key: Buffer.from(secret, 'base64'), type: 'pkcs8', format: 'der' });
  if (k.asymmetricKeyType !== 'ed25519') throw Error('An Ed25519 signing key is required');
  return k;
}
export function issue(id: string, items: Option[], activity = '', print = false, now = Date.now()) {
  const dynamic = items.some((x) => x.price || x.restricted);
  const until = dynamic && !print ? now + 30000 : 0;
  const body = ['K1', id, until, activity, print ? 'P' : 'M'].join('.');
  return { code: body + '.' + sign(null, Buffer.from(body), key()).toString('base64url'), until };
}
export function verifyPass(code: string, now = Date.now()) {
  const parts = code.split('.');
  if (parts.length !== 6 || parts[0] !== 'K1') return null;
  const [, id, expiry, activity, kind, sig] = parts;
  if (!/^[\w-]{86}$/.test(sig) || !/^\d+$/.test(expiry) || (+expiry && +expiry <= now)) return null;
  const bytes = Buffer.from(sig, 'base64url');
  if (
    bytes.toString('base64url') !== sig ||
    !verify(null, Buffer.from(parts.slice(0, 5).join('.')), createPublicKey(key()), bytes)
  )
    return null;
  return { id, activity, printed: kind === 'P', dynamic: +expiry > 0 };
}
