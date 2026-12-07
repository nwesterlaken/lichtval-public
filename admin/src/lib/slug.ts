/** Web addresses; shared by the server and the browser. */

export function slugify(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Web address of a new series: title plus year, e.g. harbour-2024. */
export function seriesSlug(title: string, year: string) {
  const base = slugify(title);
  return base.endsWith(year) ? base : `${base}-${year}`;
}

export const isYear = (year: string) => /^(19|20)\d\d$/.test(year);
export const isSlug = (slug: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
