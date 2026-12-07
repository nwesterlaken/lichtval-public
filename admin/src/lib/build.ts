/**
 * Telling the host that the site must be rebuilt, and asking how that went.
 * - BUILDER_URL: the builder of a self-hosted Lichtval (compose.yaml). The
 *   admin starts a build after each save and shows its progress.
 * - BUILD_HOOK_URL: any address that starts a build when it receives a POST,
 *   such as a deploy hook of another host. Sent with BUILD_HOOK_TOKEN as a
 *   Bearer token when that is set.
 * Without either, the host rebuilds by itself when the repository changes
 * (GitHub Pages, Netlify).
 */

import { createHmac } from 'node:crypto';

const env = process.env;

export const builderUrl = () => (env.BUILDER_URL || '').replace(/\/$/, '');
const hookUrl = () => env.BUILD_HOOK_URL || (builderUrl() ? `${builderUrl()}/build` : '');

/** Shared with the builder: BUILD_SECRET, or a key derived from the GitHub token. */
function builderToken() {
  if (env.BUILD_SECRET) return env.BUILD_SECRET;
  return env.GITHUB_TOKEN ? createHmac('sha256', env.GITHUB_TOKEN).update('lichtval-build').digest('hex') : '';
}

function hookToken() {
  if (env.BUILD_HOOK_URL) return env.BUILD_HOOK_TOKEN || '';
  return builderToken();
}

async function call(url: string, init: RequestInit & { token: string }) {
  const { token, ...rest } = init;
  return fetch(url, {
    ...rest,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
}

/** After a commit. A failing hook never fails the save: the change is in the repository. */
export async function notifyBuild(sha: string) {
  const url = hookUrl();
  if (!url) return;
  try {
    const res = await call(url, { method: 'POST', body: JSON.stringify({ sha }), token: hookToken() });
    if (!res.ok) console.error(`lichtval-admin: the build hook answered ${res.status}`);
  } catch (err) {
    console.error('lichtval-admin: could not reach the build hook:', err instanceof Error ? err.message : err);
  }
}

export type BuildStatus =
  | { available: false }
  | { available: true; state: string; building: boolean; live: string | null; error: string | null; finishedAt: string | null };

export async function buildStatus(): Promise<BuildStatus> {
  if (!builderUrl()) return { available: false };
  try {
    const res = await call(`${builderUrl()}/status`, { method: 'GET', token: builderToken() });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const s = await res.json();
    return {
      available: true,
      state: String(s.state),
      building: Boolean(s.building),
      live: s.live ?? null,
      error: s.error ?? null,
      finishedAt: s.finishedAt ?? null,
    };
  } catch (err) {
    return { available: true, state: 'unreachable', building: false, live: null, error: err instanceof Error ? err.message : String(err), finishedAt: null };
  }
}
