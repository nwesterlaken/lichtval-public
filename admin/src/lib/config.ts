/**
 * Where content lives (the paths match the Eleventy theme), and the choices
 * the settings offer. Used on the server and in the browser.
 */

export type Language = 'en' | 'nl';
export const languages: Language[] = ['en', 'nl'];

export const paths = {
  series: 'content/series',
  images: 'content/images',
  order: 'content/_data/order.json',
  settings: 'content/_data/settings.json',
  pages: 'content/pages',
};

/** Addresses the site itself uses; no series or page may take them. */
export const reservedSlugs = ['img', 'assets', 'fonts', 'favicon', 'sitemap', 'robots', '404', 'admin', 'api'];

/** Markdown stores image paths as the site sees them: /images/... */
export const toRepoPath = (sitePath: string) => `content${sitePath}`;
export const toSitePath = (repoPath: string) => repoPath.replace(/^content/, '');

export const choices = {
  home_layout: ['archive', 'rows', 'masonry', 'grid', 'list'],
  series_layout: ['story', 'pairs', 'masonry', 'grid'],
  theme: ['light', 'warm', 'dark'],
  typography: ['classic', 'modern', 'editorial', 'geometric', 'timeless', 'warm'],
} as const;

export type ChoiceField = keyof typeof choices;
