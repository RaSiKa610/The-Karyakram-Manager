import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { limits, MB } from './media/quota';
import { allowedTypes, themes, initialCover } from './covers';

const percent = z.number().int().min(0).max(100);
const settings = z
  .object({
    choice: z.enum(['auto', 'kamal', 'utsav', 'upload', 'existing']),
    coverX: percent,
    coverY: percent,
    coverZoom: z.number().int().min(100).max(250),
    coverShade: z.number().int().min(0).max(70),
  })
  .strict();

export class CoverError extends Error {}

// Bound the whole stream before multipart parsing, even without a Content-Length header.
export async function readCoverForm(req: Request) {
  if (req.headers.get('X-Karyakram-Cover') !== '1' || !req.body)
    throw new CoverError('Invalid cover request.');
  const limit = limits().image + 512 * 1024;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new CoverError('Choose an image up to ' + limits().image / MB + ' MB.');
    }
    chunks.push(value);
  }
  try {
    const body = new Response(Buffer.concat(chunks), {
      headers: { 'content-type': req.headers.get('content-type') ?? '' },
    });
    const form = await body.formData();
    const payload = JSON.parse(String(form.get('payload')));
    const parsed = settings.safeParse(payload.cover);
    const file = form.get('file');
    if (!parsed.success || form.getAll('file').length > 1 || (file !== null && !(file instanceof File)))
      throw Error();
    if ((parsed.data.choice === 'upload') !== !!file) throw Error();
    return { event: payload.event as unknown, cover: parsed.data, file };
  } catch {
    throw new CoverError('Choose a valid cover and framing.');
  }
}

export async function readCreation(req: Request) {
  if (req.headers.get('content-type')?.startsWith('multipart/form-data')) return readCoverForm(req);
  // Preserve the JSON API. It never accepts a caller-supplied banner URL.
  return { event: await req.json().catch(() => null), cover: initialCover, file: null };
}

export async function encode(file: File) {
  const maxCoverBytes = limits().image;
  if (!file.size || file.size > maxCoverBytes || !allowedTypes.includes(file.type))
    throw new CoverError('Choose a JPG, PNG or WebP up to ' + maxCoverBytes / MB + ' MB.');
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    // Reject other formats (especially SVG) before handing bytes to an image decoder.
    const signature =
      bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        ? 'jpeg'
        : bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
          ? 'png'
          : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
            ? 'webp'
            : null;
    if (!signature || file.type !== 'image/' + signature) throw Error();
    const source = sharp(bytes, { limitInputPixels: 32_000_000, failOn: 'error' });
    const meta = await source.metadata();
    if (meta.format !== signature || (meta.pages ?? 1) !== 1) throw Error();
    const resize = (width: number) => ({
      width,
      height: width,
      fit: 'inside' as const,
      withoutEnlargement: true,
    });
    // Re-encode instead of serving original bytes, remove metadata and respect EXIF orientation.
    const image = await source.rotate().resize(resize(2560)).webp({ quality: 90 }).toBuffer();
    const thumbnail = await sharp(image).resize(resize(480)).webp({ quality: 80 }).toBuffer();
    return { id: randomUUID(), image, thumbnail };
  } catch {
    throw new CoverError('Use a readable, still JPG, PNG or WebP image up to 32 megapixels.');
  }
}

export async function prepareCover(
  { cover, file }: Awaited<ReturnType<typeof readCreation>>,
  editing = false,
) {
  const { choice, ...frame } = cover;
  if (choice === 'existing' && !editing) throw new CoverError('Choose a cover before creating the event.');
  if (choice === 'existing') return { data: frame, keep: true, upload: null };
  const upload = file ? await encode(file) : null;
  const bannerImageUrl = upload
    ? '/api/covers/' + upload.id
    : choice === 'kamal' || choice === 'utsav'
      ? themes[choice]
      : null;
  return { data: { ...frame, bannerImageUrl }, keep: false, upload };
}
