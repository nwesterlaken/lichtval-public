/**
 * What the host told the admin when it was built (see astro.config.mjs). On
 * Netlify that is the repository, branch and addresses, so they need not be
 * set by hand. Empty everywhere else, and in the tests.
 */

declare const __LICHTVAL_BUILD__: BuildInfo | undefined;

export type BuildInfo = {
  /** "owner/name" or a git URL of the site repository. */
  repo: string;
  branch: string;
  /** The site's address, when the same host serves it. */
  siteUrl: string;
  /** The admin's own address, including its path (e.g. /admin). */
  adminUrl: string;
  /** "netlify", or empty for a plain Node server. */
  platform: string;
};

export const build: BuildInfo =
  typeof __LICHTVAL_BUILD__ !== 'undefined'
    ? __LICHTVAL_BUILD__
    : { repo: '', branch: '', siteUrl: '', adminUrl: '', platform: '' };
