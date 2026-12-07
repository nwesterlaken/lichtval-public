/**
 * Series, their order and the site settings, read from and written to a
 * Store. Every save is one commit; when someone else saved in the meantime,
 * the change is rebuilt on top of theirs.
 */

import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { choices, languages, paths, reservedSlugs, toRepoPath, toSitePath, type Language } from './config.ts';
import { AdminError } from './errors.ts';
import { t } from './i18n.ts';
import { isYear, isSlug, seriesSlug, slugify } from './slug.ts';
import type { Change, Snapshot, Store } from './store.ts';

export { isSlug, isYear, seriesSlug, slugify };

// --- Helpers ---

type Frontmatter = { data: Record<string, any>; body: string };

function splitFrontmatter(markdown: string): Frontmatter {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new AdminError(500, t('error.unreadable'));
  return { data: parseYaml(match[1]) || {}, body: match[2] };
}

function joinFrontmatter({ data, body }: Frontmatter) {
  return `---\n${stringifyYaml(data, { lineWidth: 0 })}---\n${body}`;
}

const seriesFile = (slug: string) => `${paths.series}/${slug}.md`;
const pageFile = (slug: string) => `${paths.pages}/${slug}.md`;

/** Series and pages share the site's addresses: /<slug>/. */
function assertAddressFree(snap: Snapshot, slug: string) {
  if (reservedSlugs.includes(slug) || snap.files.has(seriesFile(slug)) || snap.files.has(pageFile(slug))) {
    throw new AdminError(409, t('error.address_taken', { slug }));
  }
}
const imageDir = (slug: string) => `${paths.images}/${slug}/`;

async function readOrder(store: Store, snap: Snapshot): Promise<string[]> {
  const text = await store.read(snap, paths.order);
  const order = text ? JSON.parse(text).series : [];
  return Array.isArray(order) ? order.filter((s) => typeof s === 'string') : [];
}

const orderChange = (order: string[]): Change => ({
  path: paths.order,
  content: JSON.stringify({ series: order }, null, 2) + '\n',
});

/**
 * Builds the changes from the latest snapshot and commits them; on a
 * conflict, builds them again from the new snapshot.
 */
async function commitWithRetry<T>(
  store: Store,
  build: (snap: Snapshot) => Promise<{ changes: Change[]; message: string; result: T }>
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const snap = await store.snapshot();
    const { changes, message, result } = await build(snap);
    if (await store.commit(snap, changes, message)) return result;
  }
  throw new AdminError(409, t('error.busy'));
}

// --- Reading series ---

export type SeriesSummary = {
  slug: string;
  title: string;
  year: string;
  draft: boolean;
  photos: number;
  /** Blob of the cover (or the first photo), for its thumbnail. */
  coverSha: string | null;
};

async function listSeries(store: Store, snap: Snapshot): Promise<SeriesSummary[]> {
  const files = [...snap.files.keys()].filter((p) => p.startsWith(`${paths.series}/`) && p.endsWith('.md'));
  return Promise.all(
    files.map(async (file) => {
      const slug = file.slice(paths.series.length + 1, -3);
      const { data } = splitFrontmatter((await store.read(snap, file)) || '');
      const photos = Array.isArray(data.photos) ? data.photos : [];
      const cover = data.cover || photos[0]?.image;
      return {
        slug,
        title: String(data.title || slug),
        year: String(data.year ?? ''),
        draft: data.draft === true,
        photos: photos.length,
        coverSha: (cover && snap.files.get(toRepoPath(cover))) || null,
      };
    })
  );
}

/**
 * All series in the order the site uses (see orderedSeries in
 * eleventy.config.mjs): series missing from the chosen order first, newest
 * year first, then the chosen order. Drafts keep their place.
 */
export async function seriesInOrder(store: Store) {
  const snap = await store.snapshot();
  const [series, chosen] = await Promise.all([listSeries(store, snap), readOrder(store, snap)]);
  const rank = (s: SeriesSummary) => chosen.indexOf(s.slug);
  series.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra === -1 || rb === -1) {
      if (ra !== rb) return ra === -1 ? -1 : 1;
      return Number(b.year) - Number(a.year) || a.title.localeCompare(b.title);
    }
    return ra - rb;
  });
  return { series, chosen: chosen.filter((slug) => series.some((s) => s.slug === slug)) };
}

export type Photo = { path: string; sha: string | null; filename: string; caption: string };

export type SeriesDetail = {
  slug: string;
  title: string;
  year: string;
  draft: boolean;
  description: string;
  layout: string;
  /** Index of the chosen cover in photos; null means the first photo. */
  cover: number | null;
  photos: Photo[];
};

export async function readSeries(store: Store, slug: string): Promise<SeriesDetail> {
  const snap = await store.snapshot();
  const text = await store.read(snap, seriesFile(slug));
  if (!text) throw new AdminError(404, t('error.series_missing'));
  const { data } = splitFrontmatter(text);
  const photos: Photo[] = (Array.isArray(data.photos) ? data.photos : []).map((p: any) => {
    const path = toRepoPath(String(p.image || ''));
    return {
      path,
      sha: snap.files.get(path) || null,
      filename: String(p.filename || path.split('/').pop()),
      caption: String(p.caption || ''),
    };
  });
  const cover = data.cover ? photos.findIndex((p) => p.path === toRepoPath(data.cover)) : -1;
  return {
    slug,
    title: String(data.title || ''),
    year: String(data.year ?? ''),
    draft: data.draft === true,
    description: String(data.description || ''),
    layout: String(data.layout_style || 'default'),
    cover: cover === -1 ? null : cover,
    photos,
  };
}

// --- Saving series ---

export type PhotoInput = {
  /** An existing photo of this series, by repository path... */
  path?: string;
  /** ...or a newly uploaded one, by blob sha. */
  upload?: string;
  filename?: string;
  caption?: string;
};

export type SaveSeriesInput = {
  /** null for a new series. */
  slug: string | null;
  title: string;
  year: string;
  draft: boolean;
  description: string;
  layout: string;
  cover: number | null;
  photos: PhotoInput[];
};

const MAX_TEXT = 200;
const MAX_DESCRIPTION = 2000;
const MAX_PHOTOS = 500;

/** Checks and cleans what the browser sent. Throws on anything unexpected. */
export function validateSeriesInput(body: any): SaveSeriesInput {
  const bad = () => new AdminError(400, t('error.bad_request'));
  const text = (v: unknown, max = MAX_TEXT) => {
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string' || v.length > max) throw bad();
    return v.trim();
  };
  if (!body || typeof body !== 'object') throw bad();
  const slug = body.slug === null || body.slug === undefined ? null : text(body.slug);
  if (slug !== null && !isSlug(slug)) throw bad();
  const title = text(body.title);
  const year = text(body.year);
  if (!slugify(title)) throw new AdminError(400, t('editor.need_title'));
  if (!isYear(year)) throw new AdminError(400, t('editor.need_year'));
  const layout = text(body.layout) || 'default';
  if (layout !== 'default' && !(choices.series_layout as readonly string[]).includes(layout)) throw bad();
  if (!Array.isArray(body.photos) || body.photos.length > MAX_PHOTOS) throw bad();
  const photos = body.photos.map((p: any): PhotoInput => {
    if (!p || typeof p !== 'object') throw bad();
    const path = p.path === undefined ? undefined : text(p.path, 400);
    const upload = p.upload === undefined ? undefined : text(p.upload);
    if ((path === undefined) === (upload === undefined)) throw bad();
    if (upload !== undefined && !/^[0-9a-f]{40}$/.test(upload)) throw bad();
    return { path, upload, filename: text(p.filename), caption: text(p.caption) };
  });
  const cover = body.cover === null || body.cover === undefined ? null : body.cover;
  if (cover !== null && !(Number.isInteger(cover) && cover >= 0 && cover < photos.length)) throw bad();
  return {
    slug,
    title,
    year,
    draft: body.draft === true,
    description: text(body.description, MAX_DESCRIPTION),
    layout,
    cover,
    photos,
  };
}

/** A file name for an uploaded photo that is free in this series' folder. */
function freeImagePath(slug: string, filename: string, taken: Set<string>) {
  const base = slugify((filename || '').replace(/\.[a-z0-9]+$/i, '')).slice(0, 60) || 'photo';
  for (let n = 1; ; n++) {
    const path = `${imageDir(slug)}${n === 1 ? base : `${base}-${n}`}.jpg`;
    if (!taken.has(path)) {
      taken.add(path);
      return path;
    }
  }
}

export async function saveSeries(store: Store, input: SaveSeriesInput) {
  return commitWithRetry(store, async (snap) => {
    const isNew = input.slug === null;
    const slug = input.slug ?? seriesSlug(input.title, input.year);
    const existing = await store.read(snap, seriesFile(slug));
    if (isNew && existing) throw new AdminError(409, t('error.series_exists', { slug }));
    if (isNew) assertAddressFree(snap, slug);
    if (!isNew && !existing) throw new AdminError(404, t('error.series_missing'));

    // Unknown fields (added by hand, or by a later version) are kept.
    const doc: Frontmatter = existing ? splitFrontmatter(existing) : { data: {}, body: '' };
    const oldPaths = new Set<string>(
      (Array.isArray(doc.data.photos) ? doc.data.photos : []).map((p: any) => toRepoPath(String(p.image)))
    );

    const changes: Change[] = [];
    const taken = new Set(snap.files.keys());
    const seen = new Set<string>();
    const photos = input.photos.map((p) => {
      let path: string;
      if (p.path !== undefined) {
        if (!oldPaths.has(p.path) || seen.has(p.path)) throw new AdminError(409, t('error.unknown_photo'));
        seen.add(p.path);
        path = p.path;
      } else {
        path = freeImagePath(slug, p.filename || '', taken);
        changes.push({ path, sha: p.upload! });
      }
      return {
        image: toSitePath(path),
        ...(p.filename ? { filename: p.filename } : {}),
        ...(p.caption ? { caption: p.caption } : {}),
      };
    });

    // Photos taken out of the series are deleted, but only from the series'
    // own folder: a picture elsewhere may be used by something else.
    const kept = new Set(input.photos.map((p) => p.path));
    for (const path of oldPaths) {
      if (!kept.has(path) && path.startsWith(imageDir(slug)) && snap.files.has(path)) {
        changes.push({ path, delete: true });
      }
    }

    const data: Record<string, any> = { ...doc.data };
    // A stable key order keeps the files readable and the diffs small.
    for (const key of ['year', 'title', 'draft', 'description', 'cover', 'photos', 'layout_style']) delete data[key];
    const ordered: Record<string, any> = {
      year: input.year,
      title: input.title,
      ...(input.draft ? { draft: true } : {}),
      ...(input.description ? { description: input.description } : {}),
      ...(input.cover !== null ? { cover: photos[input.cover].image } : {}),
      photos,
      layout_style: input.layout,
      ...data,
    };
    changes.push({ path: seriesFile(slug), content: joinFrontmatter({ data: ordered, body: doc.body }) });

    // A new series goes to the top of the chosen order.
    if (isNew) {
      const order = await readOrder(store, snap);
      changes.push(orderChange([slug, ...order.filter((s) => s !== slug)]));
    }

    const message = t(isNew ? 'commit.new_series' : 'commit.update_series', { title: input.title });
    return { changes, message, result: { slug, created: isNew } };
  });
}

export async function deleteSeries(store: Store, slug: string) {
  return commitWithRetry(store, async (snap) => {
    const text = await store.read(snap, seriesFile(slug));
    if (!text) throw new AdminError(404, t('error.series_missing'));
    const { data } = splitFrontmatter(text);
    const changes: Change[] = [{ path: seriesFile(slug), delete: true }];
    for (const path of snap.files.keys()) {
      if (path.startsWith(imageDir(slug))) changes.push({ path, delete: true });
    }
    const order = await readOrder(store, snap);
    if (order.includes(slug)) changes.push(orderChange(order.filter((s) => s !== slug)));
    return { changes, message: t('commit.delete_series', { title: String(data.title || slug) }), result: { slug } };
  });
}

export async function saveOrder(store: Store, order: string[]) {
  return commitWithRetry(store, async (snap) => {
    const existing = new Set((await listSeries(store, snap)).map((s) => s.slug));
    if (order.some((slug) => !existing.has(slug)) || order.length !== existing.size) {
      throw new AdminError(409, t('error.series_changed'));
    }
    return { changes: [orderChange(order)], message: t('commit.order'), result: { saved: order.length } };
  });
}

// --- Settings ---

export type Settings = {
  language: Language;
  /** The site's address; empty when the host knows it (Netlify, GitHub Pages). */
  site_url: string;
  site_title: string;
  site_description: string;
  footer_text: string;
  home_layout: string;
  series_layout: string;
  theme: string;
  typography: string;
  social: { email: string; instagram: string };
};

export async function readSettings(store: Store): Promise<Settings> {
  const snap = await store.snapshot();
  const raw = JSON.parse((await store.read(snap, paths.settings)) || '{}');
  const pick = (field: keyof typeof choices) =>
    (choices[field] as readonly string[]).includes(raw[field]) ? raw[field] : choices[field][0];
  return {
    language: raw.language === 'nl' ? 'nl' : 'en',
    site_url: typeof raw.site_url === 'string' ? raw.site_url : '',
    site_title: String(raw.site_title || ''),
    site_description: String(raw.site_description || ''),
    footer_text: String(raw.footer_text || ''),
    home_layout: pick('home_layout'),
    series_layout: pick('series_layout'),
    theme: pick('theme'),
    typography: pick('typography'),
    social: { email: String(raw.social?.email || ''), instagram: String(raw.social?.instagram || '') },
  };
}

export function validateSettings(body: any): Settings {
  const bad = () => new AdminError(400, t('error.bad_request'));
  if (!body || typeof body !== 'object') throw bad();
  const text = (v: unknown, max = MAX_TEXT) => {
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string' || v.length > max) throw bad();
    return v.trim();
  };
  const choice = (field: keyof typeof choices) => {
    if (!(choices[field] as readonly string[]).includes(body[field])) throw bad();
    return body[field] as string;
  };
  const instagram = text(body.social?.instagram);
  if (instagram && !/^https?:\/\//.test(instagram)) throw bad();
  if (!languages.includes(body.language)) throw bad();
  return {
    language: body.language,
    site_url: validateSiteUrl(body.site_url),
    site_title: text(body.site_title),
    site_description: text(body.site_description, 500),
    footer_text: text(body.footer_text),
    home_layout: choice('home_layout'),
    series_layout: choice('series_layout'),
    theme: choice('theme'),
    typography: choice('typography'),
    social: { email: text(body.social?.email), instagram },
  };
}

/** "" or an http(s) address without a path, query or slash at the end. */
export function validateSiteUrl(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 200) throw new AdminError(400, t('error.bad_url'));
  const text = value.trim().replace(/\/+$/, '');
  if (!text) return '';
  try {
    const url = new URL(text);
    if (!/^https?:$/.test(url.protocol) || url.search || url.hash || url.username) throw new Error();
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    throw new AdminError(400, t('error.bad_url'));
  }
}

export async function saveSettings(store: Store, settings: Settings) {
  return commitWithRetry(store, async (snap) => {
    // Keys the admin does not edit (such as a logo) are kept.
    const current = JSON.parse((await store.read(snap, paths.settings)) || '{}');
    const merged = { ...current, ...settings, social: { ...current.social, ...settings.social } };
    return {
      changes: [{ path: paths.settings, content: JSON.stringify(merged, null, 2) + '\n' }],
      message: t('commit.settings'),
      result: { saved: true },
    };
  });
}

// --- Pages ---

export type PageSummary = { slug: string; title: string; nav_order: number | null };
export type PageDetail = PageSummary & { body: string };

const navOrder = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export async function listPages(store: Store): Promise<PageSummary[]> {
  const snap = await store.snapshot();
  const files = [...snap.files.keys()].filter((p) => p.startsWith(`${paths.pages}/`) && p.endsWith('.md'));
  const pages = await Promise.all(
    files.map(async (file) => {
      const slug = file.slice(paths.pages.length + 1, -3);
      const { data } = splitFrontmatter((await store.read(snap, file)) || '');
      return { slug, title: String(data.title || slug), nav_order: navOrder(data.nav_order) };
    })
  );
  // Menu pages first, in menu order; then the rest by title.
  return pages.sort(
    (a, b) => (a.nav_order ?? Infinity) - (b.nav_order ?? Infinity) || a.title.localeCompare(b.title)
  );
}

export async function readPage(store: Store, slug: string): Promise<PageDetail> {
  const snap = await store.snapshot();
  const text = await store.read(snap, pageFile(slug));
  if (!text) throw new AdminError(404, t('error.page_missing'));
  const { data, body } = splitFrontmatter(text);
  return { slug, title: String(data.title || ''), nav_order: navOrder(data.nav_order), body: body.replace(/^\n+/, '') };
}

export type SavePageInput = { slug: string | null; title: string; nav_order: number | null; body: string };

const MAX_BODY = 100_000;

export function validatePageInput(body: any): SavePageInput {
  const bad = () => new AdminError(400, t('error.bad_request'));
  if (!body || typeof body !== 'object') throw bad();
  const slug = body.slug === null || body.slug === undefined ? null : body.slug;
  if (slug !== null && (typeof slug !== 'string' || !isSlug(slug))) throw bad();
  if (typeof body.title !== 'string' || body.title.length > MAX_TEXT) throw bad();
  const title = body.title.trim();
  if (!slugify(title)) throw new AdminError(400, t('editor.need_title'));
  const order = body.nav_order;
  if (order !== null && order !== undefined && !(Number.isInteger(order) && order >= 0 && order < 1000)) throw bad();
  if (typeof body.body !== 'string' || body.body.length > MAX_BODY) throw bad();
  return { slug, title, nav_order: order ?? null, body: body.body.replace(/\r\n/g, '\n') };
}

export async function savePage(store: Store, input: SavePageInput) {
  return commitWithRetry(store, async (snap) => {
    const isNew = input.slug === null;
    const slug = input.slug ?? slugify(input.title);
    const existing = await store.read(snap, pageFile(slug));
    if (isNew) assertAddressFree(snap, slug);
    else if (!existing) throw new AdminError(404, t('error.page_missing'));

    // Unknown fields are kept, after the ones the admin edits.
    const doc: Frontmatter = existing ? splitFrontmatter(existing) : { data: {}, body: '' };
    const { title: _t, nav_order: _n, ...rest } = doc.data;
    const data = { title: input.title, ...(input.nav_order !== null ? { nav_order: input.nav_order } : {}), ...rest };
    const body = input.body.trim() ? `${input.body.trim()}\n` : '';
    return {
      changes: [{ path: pageFile(slug), content: joinFrontmatter({ data, body }) }],
      message: t(isNew ? 'commit.new_page' : 'commit.update_page', { title: input.title }),
      result: { slug, created: isNew },
    };
  });
}

export async function deletePage(store: Store, slug: string) {
  return commitWithRetry(store, async (snap) => {
    const text = await store.read(snap, pageFile(slug));
    if (!text) throw new AdminError(404, t('error.page_missing'));
    const { data } = splitFrontmatter(text);
    return {
      changes: [{ path: pageFile(slug), delete: true as const }],
      message: t('commit.delete_page', { title: String(data.title || slug) }),
      result: { slug },
    };
  });
}

// --- Welcome ---

/** The example series a fresh copy of Lichtval comes with. */
export const demoSeries = ['morning-light-2025', 'harbour-2024', 'shadows-2023'];
const demoDescriptions = ['A photo portfolio in series', 'Een fotoportfolio in series'];

export type WelcomeInput = { site_title: string; language: Language; site_url: string; remove_demo: boolean };

export function validateWelcome(body: any): WelcomeInput {
  const bad = () => new AdminError(400, t('error.bad_request'));
  if (!body || typeof body !== 'object') throw bad();
  if (typeof body.site_title !== 'string' || !body.site_title.trim() || body.site_title.length > MAX_TEXT) throw bad();
  if (!languages.includes(body.language)) throw bad();
  return {
    site_title: body.site_title.trim(),
    language: body.language,
    site_url: validateSiteUrl(body.site_url),
    remove_demo: body.remove_demo === true,
  };
}

export async function hasDemo(store: Store) {
  const snap = await store.snapshot();
  return demoSeries.some((slug) => snap.files.has(seriesFile(slug)));
}

/**
 * The welcome screen: name, language and address, and optionally away with
 * the example series. One commit; afterwards the admin opens as usual.
 */
export async function finishWelcome(store: Store, input: WelcomeInput) {
  return commitWithRetry(store, async (snap) => {
    const current = JSON.parse((await store.read(snap, paths.settings)) || '{}');
    const { welcome: _done, ...settings } = current;
    const texts = welcomeTexts[input.language];
    Object.assign(settings, {
      language: input.language,
      site_url: input.site_url,
      site_title: input.site_title,
      footer_text: !current.footer_text || current.footer_text === 'Lichtval' ? input.site_title : current.footer_text,
      site_description:
        !current.site_description || demoDescriptions.includes(current.site_description)
          ? texts.description
          : current.site_description,
    });
    const changes: Change[] = [{ path: paths.settings, content: JSON.stringify(settings, null, 2) + '\n' }];

    if (input.remove_demo) {
      for (const slug of demoSeries) {
        if (snap.files.has(seriesFile(slug))) changes.push({ path: seriesFile(slug), delete: true });
        for (const path of snap.files.keys()) if (path.startsWith(imageDir(slug))) changes.push({ path, delete: true });
      }
      const order = await readOrder(store, snap);
      if (order.some((s) => demoSeries.includes(s))) changes.push(orderChange(order.filter((s) => !demoSeries.includes(s))));
      changes.push({ path: pageFile('about'), content: `---\ntitle: ${texts.about_title}\nnav_order: 1\n---\n${texts.about_text}\n` });
    }
    return { changes, message: t('commit.welcome'), result: { done: true } };
  });
}

const welcomeTexts = {
  en: {
    description: 'A photo portfolio in series',
    about_title: 'About',
    about_text: 'Write something about yourself and your work here. You can change this text in the admin, under **Pages**.',
  },
  nl: {
    description: 'Een fotoportfolio in series',
    about_title: 'Over mij',
    about_text: 'Schrijf hier iets over jezelf en je werk. Je past deze tekst aan in de beheeromgeving, onder **Pagina\'s**.',
  },
};
