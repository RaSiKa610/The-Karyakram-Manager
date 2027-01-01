// Dedicated loopback-only demo. Never read or migrate the caller's DATABASE_URL.
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { rmSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import EmbeddedPostgres from 'embedded-postgres';

import { withDatabase, scratch, migrations } from './database.mjs';
import { scheduled } from './backups.mjs';
import { migrate } from './prepare-local.mjs';

const registration = process.argv.includes('--registration');
const discovery = registration || process.argv.includes('--discovery');
const media = discovery || process.argv.includes('--media');
const reliability = media || process.argv.includes('--reliability');
const test = process.argv.includes('--test');
const staging = process.argv.includes('--staging');
if ([reliability, staging, test].filter(Boolean).length > 1) throw Error('Choose one environment');
const modeName = staging ? 'staging' : reliability ? 'reliability' : test ? 'test' : 'demo';
let backupTimer;
const port = staging ? 3189 : test ? 3188 : 3187;
const pgPort = staging ? 55491 : reliability ? 55490 : test ? 55489 : 55488;
const dir = resolve('.local', modeName);
const data = resolve(dir, 'data');
mkdirSync(dir, { recursive: true, mode: 0o700 });
const keys = resolve(dir, 'credentials.json');
const secret = () => randomBytes(24).toString('hex');
if (!existsSync(keys))
  writeFileSync(keys, JSON.stringify({ db: secret(), auth: secret(), password: secret().slice(0, 16) }), {
    mode: 0o600,
    flag: 'wx',
  });
const { db, auth, password } = JSON.parse(readFileSync(keys, 'utf8'));
const signer = resolve(dir, 'ticket-key.der');
if (!existsSync(signer))
  writeFileSync(signer, generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' }), {
    mode: 0o600,
    flag: 'wx',
  });
process.env.TICKET_PRIVATE_KEY = readFileSync(signer).toString('base64');
const origin = 'http://127.0.0.1:' + port;
Object.assign(process.env, {
  APP_ENV: staging ? 'staging' : test || reliability ? 'testing' : 'development',
  MEDIA_DRIVER: 'local',
  MEDIA_RECOVERY_DIR: '',
  DATABASE_URL: 'postgresql://localdemo:' + db + '@127.0.0.1:' + pgPort + '/postgres',
  NEXTAUTH_URL: origin,
  NEXTAUTH_SECRET: auth,
  NEXT_TELEMETRY_DISABLED: '1',
  AUTH_MAIL: 'mailpit',
  MAILPIT_PORT: staging ? '1027' : test ? '1026' : '1025',
});
const run = (args, env = process.env) => execFileSync(process.execPath, args, { stdio: 'inherit', env });
const platform = process.platform === 'win32' ? 'windows' : process.platform;
const binaries = await import('@embedded-postgres/' + platform + '-' + process.arch);
const pg = new EmbeddedPostgres({
  databaseDir: data,
  user: 'localdemo',
  password: db,
  authMethod: 'scram-sha-256',
  initdbFlags: ['--no-locale', '-E', 'UTF8'],
  onLog: () => {},
});
if (!existsSync(resolve(data, 'PG_VERSION'))) await pg.initialise();

const postgres = spawn(binaries.postgres, ['-D', data, '-p', String(pgPort), '-h', '127.0.0.1'], {
  windowsHide: true,
  stdio: ['ignore', 'ignore', 'pipe'],
  env: { ...process.env, LC_MESSAGES: 'C' },
});
let web, inbox, worker;
const closed = (child) => child && (child.exitCode !== null || child.signalCode !== null);
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(backupTimer);
  if (web && !closed(web)) web.kill();
  if (worker && !closed(worker)) worker.kill();
  if (inbox && !closed(inbox)) inbox.kill();
  if (
    !closed(postgres) &&
    existsSync(resolve(data, 'postmaster.pid')) &&
    readFileSync(resolve(data, 'postmaster.pid'), 'utf8').split(/\r?\n/)[0] === String(postgres.pid)
  ) {
    execFileSync(binaries.pg_ctl, ['-D', data, '-m', 'fast', '-w', 'stop'], { windowsHide: true });
  }
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(Error('PostgreSQL startup timed out.')), 60000);
    postgres.once('error', fail);
    postgres.once('exit', () => {
      clearTimeout(timer);
      fail(Error('Local database stopped. Check for an existing instance.'));
    });
    postgres.stderr.on('data', (buf) => {
      if (buf.toString().includes('ready to accept connections')) {
        clearTimeout(timer);
        ok();
      } else if (/FATAL|PANIC/.test(buf.toString())) console.error(buf.toString());
    });
  });
  if (media) {
    await withDatabase(modeName, (ctx) =>
      scratch(ctx, async (client, name) => {
        for (const m of migrations) await client.query(m.sql);
        const url = new URL(process.env.DATABASE_URL);
        url.pathname = '/' + name;
        if (!/^verify_[a-f0-9]{32}$/.test(name)) throw Error('Invalid test name');
        try {
          run(
            [
              'node_modules/ts-node/dist/bin.js',
              '--project',
              'tsconfig.seed.json',
              registration ? 'tests/registration.ts' : discovery ? 'tests/discovery.ts' : 'tests/media.ts',
            ],
            {
              ...process.env,
              MEDIA_TEST_RUN: name,
              DATABASE_URL: url.href,
            },
          );
        } finally {
          rmSync(resolve('.local', name), { recursive: true, force: true });
        }
      }),
    );
  } else if (reliability) {
    const { checkReliability } = await import('../tests/reliability.mjs');
    await withDatabase(modeName, checkReliability);
  } else {
    await withDatabase(modeName, migrate);
    if (!staging)
      run(['node_modules/ts-node/dist/bin.js', '--project', 'tsconfig.seed.json', 'prisma/seed.ts'], {
        ...process.env,
        LOCAL_DEMO_PASSWORD: password,
      });
    if (!test) {
      const checkBackups = () =>
        withDatabase(modeName, (ctx) => scheduled(ctx)).catch((error) => {
          console.error('Scheduled backup failed. Retrying in five minutes.', error.message);
        });
      await checkBackups();
      backupTimer = setInterval(checkBackups, 5 * 60 * 1000);
      backupTimer.unref();
    }
    if (process.env.AUTH_MAIL === 'mailpit') {
      const exe = resolve('.local/mailpit', process.platform === 'win32' ? 'mailpit.exe' : 'mailpit');
      const ui = '127.0.0.1:' + (staging ? 8027 : test ? 8026 : 8025);
      if (existsSync(exe)) {
        inbox = spawn(exe, ['--listen', ui, '--smtp', '127.0.0.1:' + process.env.MAILPIT_PORT], {
          windowsHide: true,
          stdio: 'ignore',
        });
        inbox.on('error', () => console.error('Could not start Mailpit.'));
        inbox.on('exit', () => {
          if (!stopping) console.warn('Mailpit exited. Check your inbox ports.');
        });
      }
      console.log('Local test inbox http://' + ui);
    }
    const mode = staging || test || process.argv.includes('--production') ? ['start'] : ['dev', '--webpack'];
    if (!staging) {
      worker = spawn(
        process.execPath,
        ['node_modules/ts-node/dist/bin.js', '--project', 'tsconfig.seed.json', 'scripts/worker.ts'],
        { stdio: 'inherit', windowsHide: true },
      );
      worker.on('exit', () => {
        if (!stopping) console.error('Background worker stopped. Pending jobs remain in PostgreSQL.');
      });
    }
    web = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', ...mode, '-H', '127.0.0.1', '-p', String(port)],
      { stdio: 'inherit', windowsHide: true },
    );
    if (test) {
      let ready = false;
      for (let i = 0; i < 90 && !closed(web); i++) {
        await delay(500);
        if (
          await fetch(origin + '/api/auth/csrf')
            .then((r) => r.ok)
            .catch(() => false)
        ) {
          ready = true;
          break;
        }
      }
      if (!ready || closed(web)) throw Error('Run npm run build before npm run test:local.');
      run(['--test', 'tests/flows.test.mjs'], { ...process.env, LOCAL_DEMO_PASSWORD: password });
    } else {
      if (staging) console.log('Local staging (no demo seed) ' + origin);
      else {
        console.log(
          'Open ' +
            origin +
            ' and sign in as admin@example.test, staff@example.test, host@example.test or attendee@example.test',
        );
        console.log('Local demo password (keep private): ' + password);
      }
      const [code] = await once(web, 'exit');
      process.exitCode = code ?? 0;
    }
  }
} finally {
  stop();
}
