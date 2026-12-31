import { AwsClient } from 'aws4fetch';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';

export const variant = z.enum(['master', 'thumb', 'mobile', 'desktop', 'original']);
export type Variant = z.infer<typeof variant>;
const entry = z.strictObject({
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export const manifest = z.partialRecord(variant, entry);
export type Files = z.infer<typeof manifest>;
export type Parts = Partial<Record<Variant, Buffer>>;
export function entries<T>(values: Partial<Record<Variant, T>>) {
  return Object.entries(values) as [Variant, T][];
}
export function describe(bytes: Buffer) {
  return { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
export function describeParts(parts: Parts): Files {
  return Object.fromEntries(entries(parts).map(([key, bytes]) => [key, describe(bytes)]));
}

export function storeConfig() {
  const env = process.env.APP_ENV || 'development';
  if (!['development', 'testing', 'staging', 'production'].includes(env)) throw Error('Unknown APP_ENV');
  const driver = process.env.MEDIA_DRIVER || 'local';
  if (driver === 'local' && env !== 'production') {
    const named = env === 'development' ? 'demo' : env === 'testing' ? 'test' : env;
    const testRun = env === 'testing' && process.env.MEDIA_TEST_RUN?.match(/^verify_[a-f0-9]{32}$/)?.[0];
    const recovered = process.env.MEDIA_RECOVERY_DIR?.match(/^recovered_[a-f0-9]{32}$/)?.[0];
    if (recovered && new URL(process.env.DATABASE_URL || '').pathname !== '/' + recovered)
      throw Error('Use a matching recovered database');
    return { root: resolve('.local', recovered || testRun || named, 'media') };
  }
  const {
    MEDIA_BUCKET_URL: url,
    MEDIA_ACCESS_KEY: accessKeyId,
    MEDIA_SECRET_KEY: secretAccessKey,
    MEDIA_REGION: region,
  } = process.env;
  if (driver !== 's3' || !url || !accessKeyId || !secretAccessKey || !region)
    throw Error('Configure private S3 storage');
  const base = new URL(url);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash)
    throw Error('Invalid private bucket URL');
  return {
    base: url.replace(/\/+$/, '') + '/' + env + '/',
    client: new AwsClient({ accessKeyId, secretAccessKey, region, service: 's3', retries: 0 }),
  };
}

// The caller supplies a database ID and an enumerated size, never a path or public URL.
async function object(method: 'GET' | 'PUT' | 'DELETE', id: string, size: Variant, data?: Buffer) {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw Error('Invalid object id');
  const name = id + '-' + variant.parse(size) + '.bin';
  const config = storeConfig();
  if (config.root) {
    const path = join(config.root, name);
    if (method === 'GET') return readFile(path);
    if (method === 'DELETE') await rm(path, { force: true });
    else if (data) {
      await mkdir(config.root, { recursive: true, mode: 0o700 });
      await writeFile(path, data, { mode: 0o600 });
    }
    return;
  }
  if (!config.client) throw Error('Missing media driver');
  const res = await config.client.fetch(config.base + name, {
    method,
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
    body: data ? new Uint8Array(data) : undefined,
  });
  if (!res.ok && !(method === 'DELETE' && res.status === 404))
    throw Error('Storage operation failed: ' + res.status);
  if (method === 'GET') return Buffer.from(await res.arrayBuffer());
  await res.body?.cancel();
}

export async function readObject(id: string, size: Variant, files: Files) {
  const bytes = await object('GET', id, size);
  if (!bytes || describe(bytes).sha256 !== files[size]?.sha256 || bytes.length !== files[size]?.size)
    throw Error('Media verification failed');
  return bytes;
}
export async function putVerified(id: string, parts: Parts) {
  const files = describeParts(parts);
  for (const [key, bytes] of entries(parts)) {
    await object('PUT', id, key, bytes);
    await readObject(id, key, files);
  }
}
export async function removeObjects(id: string, files: Files) {
  for (const [key] of entries(files)) await object('DELETE', id, key);
}
