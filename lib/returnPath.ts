export function returnPath() {
  const path = new URLSearchParams(window.location.search).get('callbackUrl');
  if (
    path &&
    ['/tickets', '/tickets/history', '/', '/alerts', '/organizer', '/staff/duties', '/dashboard'].includes(
      path,
    )
  )
    return path;
  return path && /^\/events\/[a-zA-Z0-9_-]+$/.test(path) ? path : '/events';
}
