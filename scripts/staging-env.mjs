import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
mkdirSync('.local', { recursive: true, mode: 0o700 });
const secret = () => randomBytes(32).toString('hex');
if (!existsSync('.local/staging.env'))
  writeFileSync('.local/staging.env', 'STAGE_SECRET=' + secret() + '\nSTAGE_PASSWORD=' + secret() + '\n', {
    flag: 'wx',
    mode: 0o600,
  });
