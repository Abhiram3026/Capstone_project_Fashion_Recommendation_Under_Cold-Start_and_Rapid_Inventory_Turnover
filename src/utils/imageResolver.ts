export function resolveFashionImageUrl(url?: string | null): string {
  if (
    typeof url === 'string' &&
    (url.startsWith('data:image/') ||
      url.startsWith('blob:') ||
      ((url.startsWith('https://') || url.startsWith('http://')) &&
        !url.includes('via.placeholder.com') &&
        !url.includes('placehold.co')))
  ) {
    return url;
  }

  if (typeof url === 'string' && url.startsWith('/hm-images/')) {
    return `http://127.0.0.1:8000${url}`;
  }

  return '';
}
