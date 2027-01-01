import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { appendFileSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
mkdirSync('.local', { recursive: true, mode: 0o700 });
const secret = () => randomBytes(32).toString('hex');
if (!existsSync('.local/staging.env'))
  writeFileSync('.local/staging.env', 'STAGE_SECRET=' + secret() + '\nSTAGE_PASSWORD=' + secret() + '\n', {
    flag: 'wx',
    mode: 0o600,
  });

if (!/^TICKET_PRIVATE_KEY=/m.test(readFileSync('.local/staging.env', 'utf8'))) {
  const key = generateKeyPairSync('ed25519')
    .privateKey.export({ type: 'pkcs8', format: 'der' })
    .toString('base64');
  appendFileSync('.local/staging.env', '\nTICKET_PRIVATE_KEY=' + key + '\n');
}
