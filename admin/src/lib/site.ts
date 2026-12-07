/**
 * Which repository the admin writes to, and the site's language and address.
 * The repository comes from the environment (GITHUB_REPO) or, on Netlify,
 * from the build. Language and address are site settings, kept in
 * content/_data/settings.json so they can be changed in the admin.
 */

import fs from 'node:fs';
import path from 'node:path';
import { build } from './build-info.ts';
import { paths, type Language } from './config.ts';
import { GitHubStore } from './github-store.ts';

export type Repo = { owner: string; name: string; branch: string };

/** "owner/name", "https://github.com/owner/name(.git)" or "git@github.com:owner/name.git". */
export function parseRepo(text: string): { owner: string; name: string } | null {
  const value = text.trim().replace(/\.git$/, '').replace(/\/$/, '');
  const match = value.match(/^(?:(?:https?:\/\/|git@)[^/:]+[/:])?([\w.-]+)\/([\w.-]+)$/);
  return match ? { owner: match[1], name: match[2] } : null;
}

export function repoConfig(): Repo | null {
  const repo = parseRepo(process.env.GITHUB_REPO || build.repo);
  if (!repo) return null;
  return { ...repo, branch: process.env.GITHUB_BRANCH || build.branch || 'main' };
}

/** The folder with content/: the repository root, one level above admin/ when run from there. */
export function repoRoot() {
  const cwd = process.cwd();
  return fs.existsSync(path.join(cwd, 'content')) ? cwd : path.dirname(cwd);
}

export type SiteInfo = {
  language: Language;
  /** The site's public address without a slash at the end, or "" when unknown. */
  siteUrl: string;
  /** The address found without the settings (host or environment), shown as a hint. */
  detectedUrl: string;
  /** A fresh copy of Lichtval: the welcome screen has not been filled in yet. */
  welcome: boolean;
};

const CACHE_MS = 60_000;
let cached: { info: SiteInfo; until: number } | null = null;

export const detectedUrl = () => (process.env.SITE_URL || build.siteUrl).replace(/\/$/, '');

export function infoFromSettings(raw: Record<string, any>): SiteInfo {
  const detected = detectedUrl();
  const own = typeof raw.site_url === 'string' ? raw.site_url.trim().replace(/\/$/, '') : '';
  return {
    language: raw.language === 'nl' ? 'nl' : 'en',
    siteUrl: own || detected,
    detectedUrl: detected,
    welcome: raw.welcome === true,
  };
}

async function readSettingsFile(local: boolean): Promise<Record<string, any>> {
  if (local) return JSON.parse(fs.readFileSync(path.join(repoRoot(), paths.settings), 'utf8'));
  const repo = repoConfig();
  const token = process.env.GITHUB_TOKEN;
  if (!repo || !token) return {};
  const store = new GitHubStore(token, repo);
  const snap = await store.snapshot();
  return JSON.parse((await store.read(snap, paths.settings)) || '{}');
}

/**
 * The site's language and address. Read from the repository at most once a
 * minute; after a save in the admin, `forgetSiteInfo()` makes it read again.
 */
export async function siteInfo(local: boolean): Promise<SiteInfo> {
  if (cached && cached.until > Date.now()) return cached.info;
  try {
    const info = infoFromSettings(await readSettingsFile(local));
    cached = { info, until: Date.now() + (local ? 0 : CACHE_MS) };
    return info;
  } catch (err) {
    // Not set up yet, or GitHub is unreachable: English, and try again soon.
    if (!local) console.error('lichtval-admin: could not read the site settings:', err instanceof Error ? err.message : err);
    const info = infoFromSettings({});
    cached = { info, until: Date.now() + 5_000 };
    return info;
  }
}

export function forgetSiteInfo() {
  cached = null;
}
