export function returnPath() {
  const path = new URLSearchParams(window.location.search).get('callbackUrl');
  if (path === '/tickets' || path === '/') return path;
  return path && /^\/events\/[a-zA-Z0-9_-]+$/.test(path) ? path : '/events';
}
