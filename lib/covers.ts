import { categories } from './categories';

export const themes = { kamal: '/covers/kamal.svg', utsav: '/covers/utsav.svg' } as const;
export const maxCoverBytes = 5 * 1024 * 1024;
export const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const defaultFraming = { coverX: 50, coverY: 50, coverZoom: 100, coverShade: 0 };
export type Cover = typeof defaultFraming & { bannerImageUrl: string | null; category: string };
export type Choice = 'auto' | 'kamal' | 'utsav' | 'upload' | 'existing';
export type CoverDraft = typeof defaultFraming & { choice: Choice; file?: File };
export const initialCover: CoverDraft = { choice: 'auto', ...defaultFraming };

export function defaultTheme(category: string) {
  return categories.find((c) => c.id === category)?.cover ?? 'kamal';
}

export function coverChoice(url: string | null): Choice {
  if (url === '/covers/raag.svg') return 'existing';
  if (url === themes.kamal) return 'kamal';
  if (url === themes.utsav) return 'utsav';
  if (url && /^\/api\/covers\/[a-f0-9-]{36}$/.test(url)) return 'existing';
  return 'auto';
}

export function coverSource(event: Pick<Cover, 'bannerImageUrl' | 'category'>, thumb = false) {
  const type = coverChoice(event.bannerImageUrl);
  if (type === 'existing')
    return event.bannerImageUrl + (thumb && event.bannerImageUrl?.startsWith('/api/') ? '?size=thumb' : '');
  return themes[type === 'kamal' || type === 'utsav' ? type : defaultTheme(event.category)];
}

export function coverRequest(draft: CoverDraft, event?: object): RequestInit {
  const { file, ...cover } = draft;
  const body = new FormData();
  body.set('payload', JSON.stringify({ event, cover }));
  if (file && cover.choice === 'upload') body.set('file', file);
  return { headers: { 'X-Karyakram-Cover': '1' }, body };
}
