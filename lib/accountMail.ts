import nodemailer from 'nodemailer';
export async function sendAccountMail(to: string, subject: string, text: string) {
  const local = process.env.AUTH_MAIL === 'mailpit';
  if (!local && (!process.env.BREVO_API_KEY || !process.env.MAIL_FROM || process.env.AUTH_MAIL !== 'brevo'))
    throw Error('Configure account email');
  if (local) {
    const transport = nodemailer.createTransport({
      host: process.env.APP_ENV === 'staging' && process.env.MAILPIT_HOST === 'inbox' ? 'inbox' : '127.0.0.1',
      port: Number(process.env.MAILPIT_PORT || 1025),
      secure: false,
      ignoreTLS: true,
      connectionTimeout: 3000,
    });
    await transport.sendMail({ from: 'Karyakram <hello@karyakram.test>', to, subject, text });
    return;
  }
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY!, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.MAIL_FROM, name: 'Karyakram' },
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('Email delivery unavailable');
}
