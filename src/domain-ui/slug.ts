/** Lower-case letters, digits and single hyphens. Never empty ("circle" as the fallback). */
export function slugify(name: string): string {
  const base = String(name ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  return base === '' ? 'circle' : base;
}

export function backupFileName(name: string): string {
  return `candle-circle-${slugify(name)}-backup.json`;
}
