'use client';
import { apiFetch } from '@/lib/api/client';
import { useEffect, useState, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { getSession, signIn, signOut } from 'next-auth/react';
import {
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Ticket,
  CalendarDays,
  Layers3,
  Mail,
  Link2,
  KeyRound,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { returnPath } from '@/lib/returnPath';
import { Choice, Seal } from './Choice';

type Step =
  | 'login'
  | 'intent'
  | 'details'
  | 'recover'
  | 'otp'
  | 'linkSent'
  | 'newPassword'
  | 'changed'
  | 'success'
  | 'passwordless';
type Method = 'login' | 'register' | 'code' | 'link';
const paths = [
  ['ATTEND', 'Attend events', 'Find events, reserve seats and manage tickets.', Ticket],
  ['ORGANIZE', 'Organize events', 'Plan events, invite staff and manage registrations.', CalendarDays],
  ['BOTH', 'Both', 'Attend events and switch to your organizer workspace.', Layers3],
] as const;
const captions = {
  login: ['Welcome back', 'Sign in to your Karyakram account.'],
  intent: [
    'What brings you to Karyakram?',
    'Choose how you’d like to get started. You can change this later.',
  ],
  details: ['Create your account', 'We’ll send a code to verify your email.'],
  recover: ['Forgot your password?', 'Choose how you’d like to reset your password.'],
  passwordless: ['Sign in with a code', 'We’ll email you a six-digit sign-in code.'],
  linkSent: [
    'Check your inbox',
    'If an account exists, you’ll receive a reset link. It expires in 10 minutes.',
  ],
  otp: ['Check your email', ''],
  newPassword: ['Set a new password', 'Choose a password you don’t use elsewhere.'],
  changed: [
    'Password updated',
    'Your previous sessions have been signed out. Use your new password to sign in.',
  ],
  success: ['Welcome to Karyakram!', 'Your email is verified and your account is ready.'],
};
const challenges = '/api/v1/auth/challenge';
async function post(url: string, body: object) {
  const res = await apiFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
const validMail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
const pwdMessage = (s: string) =>
  s.length < 8
    ? 'Use at least 8 characters.'
    : new TextEncoder().encode(s).length > 72
      ? 'Choose a shorter password (72 bytes maximum).'
      : '';
export default function Forms({
  start,
  inbox,
}: {
  start: 'login' | 'intent' | 'recover';
  inbox: number | null;
}) {
  const [step, setStep] = useState<Step>(start);
  const [method, setMethod] = useState<Method>('code');
  const [intent, setIntent] = useState('ATTEND');
  const [email, setEmail] = useState('');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, show] = useState(false);
  const [visible2, show2] = useState(false);
  const [remember, setRemember] = useState(false);
  const [caps, setCaps] = useState(false);
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, touch] = useState<string[]>([]);
  const [direction, move] = useState('fade');
  const [destination, setDestination] = useState('/events');
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const address = fragment.get('email'),
      secret = fragment.get('token');
    if (start === 'recover' && address && secret) {
      history.replaceState(history.state, '', location.pathname + location.search);
      queueMicrotask(() => {
        setEmail(address);
        setToken(secret);
        setMethod('link');
        setStep('newPassword');
      });
    }
  }, [start]);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  function go(s: Step, d = 'fade') {
    setStep(s);
    move(d);
    setCode('');
    setCaps(false);
    setError('');
    setMsg('');
    touch([]);
    show(false);
    show2(false);
    if (s !== 'otp' && s !== 'details') setPassword('');
    if (s !== 'newPassword') setConfirm('');
    window.scrollTo(0, 0);
  }
  function navigate(route: string) {
    const callback = returnPath();
    window.location.assign(
      route + (callback === '/events' ? '' : '?callbackUrl=' + encodeURIComponent(callback)),
    );
  }
  async function requestCode(m: Method, resend = false) {
    await post(challenges, { email, action: m });
    setMethod(m);
    setWait(30);
    go(m === 'link' ? 'linkSent' : 'otp', 'code');
    if (resend) setMsg('A new email was requested. Use the most recent one.');
  }
  async function authenticate(registration = false) {
    const res = await signIn('credentials', {
      email: email.trim(),
      remember: String(remember),
      ...(step === 'otp' && !registration ? { code } : { password }),
      redirect: false,
    });
    if (!res?.ok || res.error) {
      if (registration) {
        go('login');
        setMsg('Your account is ready. Sign in to continue.');
        return;
      }
      throw Error(
        res?.error === 'TooManyAttempts'
          ? 'Too many attempts. Try again in five minutes.'
          : step === 'otp'
            ? 'Incorrect or expired code. Check your email or request another code.'
            : 'Incorrect email or password. Please try again.',
      );
    }
    const u = (await getSession())?.user;
    const callback = returnPath();
    let dest = callback;
    const pending = !u?.hasWorkspace && u?.role !== 'ADMIN' && u?.intent !== 'ATTEND';
    if (callback === '/events' || callback === '/' || callback === '/events/new') {
      if (pending) dest = '/organizer';
      else if (callback === '/events/new' && !u?.hasWorkspace && u?.role !== 'ADMIN') dest = '/organizer';
      else if (callback === '/events' && !u?.hasWorkspace && (u?.hasDuties || u?.role === 'STAFF'))
        dest = '/alerts';
      else if (callback === '/events' && (u?.hasWorkspace || u?.role === 'ADMIN'))
        dest = u.intent === 'BOTH' ? '/organizer' : '/dashboard';
    }
    if (registration) {
      setDestination(dest);
      go('success', 'finish');
    } else window.location.assign(dest);
  }
  function check(name: string) {
    if (name === 'email' && !validMail(email)) return 'Enter a valid email address.';
    if (name === 'firstName' && !first.trim()) return 'Enter your first name.';
    if (name === 'lastName' && !last.trim()) return 'Enter your last name.';
    if (name === 'phone' && phone.trim() && !/^[+]?[0-9 ()-]{7,30}$/.test(phone.trim()))
      return 'Check your phone number.';
    if (name === 'password')
      return step === 'login' ? (!password ? 'Enter your password.' : '') : pwdMessage(password);
    if (name === 'confirm' && password !== confirm) return 'Passwords do not match.';
    if (name === 'code' && code.length !== 6) return 'Enter the six-digit code.';
    return '';
  }
  const mark = (name: string) => {
    if (!touched.includes(name)) touch((t) => [...t, name]);
  };
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setMsg('');
    const fields = Array.from(e.currentTarget.querySelectorAll('input')).filter((f) => f.name);
    touch(fields.map((f) => f.name));
    const wrong = fields.find((f) => check(f.name));
    if (wrong) {
      wrong.focus();
      return;
    }
    if (step === 'intent') return go('details', 'next');
    if (step === 'success') return window.location.assign(destination);
    if (step === 'changed') return navigate('/login');
    setBusy(true);
    try {
      if (step === 'login') await authenticate();
      if (step === 'details') await requestCode('register');
      if (step === 'passwordless') await requestCode('login');
      if (step === 'recover') await requestCode(method);
      if (step === 'linkSent') await requestCode('link', true);
      if (step === 'otp') {
        if (method === 'login') await authenticate();
        if (method === 'register') {
          await post('/api/v1/auth/register', {
            firstName: first,
            lastName: last,
            email,
            phone,
            password,
            code,
            intent,
          });
          await authenticate(true);
        }
        if (method === 'code') {
          const r = await post(challenges, { action: 'verify', email, token: code });
          setToken(r.token);
          go('newPassword', 'next');
        }
      }
      if (step === 'newPassword') {
        await post(challenges, { action: 'reset', email, token, method, password });
        await signOut({ redirect: false });
        setToken('');
        go('changed', 'finish');
      }
    } catch (e) {
      setError(
        e instanceof TypeError ? 'Connection lost. Check your network and try again.' : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  function field(
    name: string,
    label: string,
    value: string,
    change: (x: string) => void,
    auto: string,
    type = 'text',
  ) {
    const err = touched.includes(name) ? check(name) : '';
    const secret = type === 'password';
    const reveal = name === 'confirm' ? visible2 : visible;
    const toggle = name === 'confirm' ? show2 : show;
    function capsCheck(e: KeyboardEvent<HTMLInputElement>) {
      if (secret) setCaps(e.getModifierState('CapsLock'));
    }
    return (
      <div className="ka-field">
        <label htmlFor={name}>
          {label}
          {name === 'phone' && <small> (optional)</small>}
        </label>
        <span className="ka-entry">
          <input
            id={name}
            name={name}
            type={secret && reveal ? 'text' : type}
            required={name !== 'phone'}
            autoComplete={auto}
            value={value}
            maxLength={type === 'email' ? 254 : type === 'tel' ? 30 : secret ? 128 : 80}
            placeholder={
              type === 'email'
                ? 'you@example.com'
                : name === 'phone'
                  ? '+91 98765 43210'
                  : secret
                    ? step === 'login'
                      ? 'Enter your password'
                      : name === 'confirm'
                        ? 'Repeat your password'
                        : 'At least 8 characters'
                    : ''
            }
            onChange={(e) => {
              change(e.target.value);
              setError('');
            }}
            onBlur={() => {
              mark(name);
              setCaps(false);
            }}
            onKeyDown={capsCheck}
            onKeyUp={capsCheck}
            aria-invalid={!!err}
            aria-describedby={err ? name + '-error' : undefined}
          />
          {secret && (
            <button
              type="button"
              onClick={() => toggle(!reveal)}
              aria-label={(reveal ? 'Hide ' : 'Show ') + label.toLowerCase()}
            >
              {reveal ? <EyeOff /> : <Eye />}
            </button>
          )}
        </span>
        {err && (
          <span role="alert" id={name + '-error'} className="kf-inline">
            {err}
          </span>
        )}
      </div>
    );
  }
  const done = step === 'success' || step === 'changed';
  const sign = step === 'login';
  const score =
    Number(password.length >= 8) +
    Number(password.length >= 12) +
    Number(/[a-z]/.test(password) && /[A-Z]/.test(password)) +
    Number(/[^A-Za-z]/.test(password));
  const emailField = field(
    'email',
    'Email address',
    email,
    setEmail,
    sign || step === 'passwordless' ? 'username' : 'email',
    'email',
  );
  const passField = field(
    'password',
    step === 'newPassword' ? 'New password' : 'Password',
    password,
    setPassword,
    sign ? 'current-password' : 'new-password',
    'password',
  );
  const rememberField = (
    <label className="kf-check">
      <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
      Remember me
    </label>
  );
  const otpBack = method === 'login' ? 'passwordless' : method === 'register' ? 'details' : 'recover';
  const button = {
    login: 'Sign in',
    intent: 'Continue',
    details: 'Verify email',
    passwordless: 'Send email code',
    otp:
      method === 'register'
        ? 'Verify & create account'
        : method === 'login'
          ? 'Verify & sign in'
          : 'Verify code',
    recover: method === 'link' ? 'Send reset link' : 'Send verification code',
    linkSent: 'Resend link',
    newPassword: 'Reset password',
    changed: 'Back to sign in',
    success: intent === 'ATTEND' ? 'Continue' : 'Set up organizer profile',
  }[step];
  const progress =
    step === 'intent' ? 1 : step === 'details' ? 2 : step === 'otp' && method === 'register' ? 3 : 0;
  return (
    <form
      key={step}
      ref={form}
      data-step={step}
      className={'ka-shown' + (done ? ' ka-done' : '')}
      data-move={direction}
      onSubmit={submit}
      noValidate
    >
      {done && <Seal />}
      {progress > 0 && (
        <>
          <div className="kf-kicker">Step {progress} of 3</div>
          <div className="kf-steps" aria-hidden>
            {[1, 2, 3].map((n) => (
              <i key={n} className={n <= progress ? 'current' : ''} />
            ))}
          </div>
        </>
      )}
      <h2 aria-live="polite">{captions[step][0]}</h2>
      <p>
        {step === 'otp' ? (
          <>
            Enter the six-digit code sent to <strong>{email.trim()}</strong>. It expires in 10 minutes.
          </>
        ) : (
          captions[step][1]
        )}
      </p>
      {error && (
        <div role="alert" className="kf-note kf-err">
          <AlertCircle />
          {error}
        </div>
      )}
      {msg && (
        <div role="status" className="kf-note kf-ok">
          <CheckCircle2 />
          {msg}
        </div>
      )}
      <fieldset disabled={busy} style={{ border: 0, minWidth: 0 }}>
        {step === 'intent' && (
          <div className="kf-options">
            {paths.map(([value, title, description, Icon]) => (
              <Choice
                key={value}
                active={intent === value}
                title={title}
                description={description}
                onClick={() => setIntent(value)}
              >
                <Icon />
              </Choice>
            ))}
          </div>
        )}
        <div className="ka-rows">
          {step === 'details' && (
            <div className="ka-fields">
              {field('firstName', 'First name', first, setFirst, 'given-name')}
              {field('lastName', 'Last name', last, setLast, 'family-name')}
            </div>
          )}
          {(sign || step === 'details' || step === 'passwordless' || step === 'recover') && emailField}
          {step === 'details' && field('phone', 'Phone number', phone, setPhone, 'tel', 'tel')}
          {(sign || step === 'details' || step === 'newPassword') && (
            <div>
              {passField}
              {!sign && password && (
                <>
                  <div className="kf-meter" data-weak={password.length < 8 || undefined}>
                    {[1, 2, 3, 4].map((n) => (
                      <i key={n} style={{ background: score < n ? '#e5dacb' : undefined }} />
                    ))}
                    <span>
                      {password.length < 8
                        ? 'Too short'
                        : score >= 4
                          ? 'Strong'
                          : score === 3
                            ? 'Good'
                            : 'Fair'}
                    </span>
                  </div>
                  <span className="kf-tip">
                    {password.length >= 8 ? '✓' : '○'} 8+ characters · {password.length >= 12 ? '✓' : '○'} 12+
                    recommended
                  </span>
                </>
              )}
            </div>
          )}
          {step === 'newPassword' &&
            field('confirm', 'Confirm password', confirm, setConfirm, 'new-password', 'password')}
          {step === 'recover' && (
            <div className="kf-options">
              <Choice
                active={method === 'code'}
                title="Email a code"
                description="Enter six digits here to continue."
                onClick={() => setMethod('code')}
              >
                <KeyRound />
              </Choice>
              <Choice
                active={method === 'link'}
                title="Email a reset link"
                description="Open the link in your inbox."
                onClick={() => setMethod('link')}
              >
                <Link2 />
              </Choice>
            </div>
          )}
          {step === 'otp' && (
            <label className="ka-field">
              Verification code
              <span className="kf-pin">
                <span className="kf-boxes" aria-hidden>
                  {Array.from({ length: 6 }, (_, i) => (
                    <span key={i} className={i === code.length ? 'kf-current' : ''}>
                      {code[i]}
                    </span>
                  ))}
                </span>
                <input
                  type="text"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onBlur={() => mark('code')}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError('');
                  }}
                  onPaste={(e) => {
                    e.preventDefault();
                    setCode(e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6));
                    setError('');
                  }}
                  aria-invalid={!!error || (touched.includes('code') && !!check('code'))}
                />
              </span>
              {touched.includes('code') && check('code') && (
                <span className="kf-inline" role="alert">
                  {check('code')}
                </span>
              )}
            </label>
          )}
        </div>
        {caps && (
          <div role="status" className="kf-note kf-warn">
            Caps Lock is on.
          </div>
        )}
        {(sign || step === 'passwordless') && (
          <div className="kf-opt">
            {rememberField}
            {sign && (
              <button
                type="button"
                className="ka-link"
                onClick={() => {
                  setMethod('code');
                  go('recover');
                }}
              >
                Forgot password?
              </button>
            )}
          </div>
        )}
        {(step === 'otp' || step === 'linkSent') && inbox && (
          <div className="kf-note">
            <Mail />
            <span>
              Local demo ·{' '}
              <a href={'http://127.0.0.1:' + inbox} rel="noreferrer" target="_blank">
                Open test inbox
              </a>
            </span>
          </div>
        )}
        <button
          type="submit"
          className={'ka-cta' + (busy ? ' kf-wait' : '')}
          disabled={busy || (step === 'linkSent' && wait > 0)}
        >
          {busy ? 'Please wait…' : step === 'linkSent' && wait ? 'Resend link in ' + wait + 's' : button}
          {!busy && <ArrowRight />}
        </button>
        {sign && (
          <>
            <div className="kf-separator">or</div>
            <button type="button" className="kf-second" onClick={() => go('passwordless')}>
              <Mail />
              Sign in with email OTP
            </button>
            <div className="ka-bottom">
              New to Karyakram?{' '}
              <button type="button" className="ka-link" onClick={() => navigate('/register')}>
                Create an account
              </button>
            </div>
          </>
        )}
        {step === 'otp' && (
          <div className="kf-opt">
            <button className="ka-link" type="button" onClick={() => go(otpBack, 'back')}>
              Edit details
            </button>
            <button
              type="button"
              disabled={wait > 0}
              className="ka-link"
              onClick={async () => {
                setBusy(true);
                try {
                  await requestCode(method, true);
                } catch {
                  setError('Could not resend. Please try again later.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {wait ? 'Resend in ' + wait + 's' : 'Resend code'}
            </button>
          </div>
        )}
        {!done && !sign && step !== 'otp' && (
          <div className="ka-bottom">
            <button
              className="ka-link"
              type="button"
              onClick={() => {
                if (step === 'details') go('intent', 'back');
                else if (step === 'linkSent' || step === 'newPassword') {
                  setMethod('code');
                  go('recover', 'back');
                } else if (start === 'login') go('login');
                else navigate('/login');
              }}
            >
              <ArrowLeft />
              {step === 'details'
                ? 'Change selection'
                : step === 'linkSent' || step === 'newPassword'
                  ? 'Other recovery options'
                  : 'Back to sign in'}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
