import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

// Where the admin runs decides how it is built:
// - a Node server (Docker, `npm start`): on its own address, e.g. https://admin.example.com;
// - Netlify: as a function next to the site, at /admin.
// scripts/netlify-build.mjs sets LICHTVAL_TARGET; Netlify itself sets NETLIFY.
const onNetlify = process.env.LICHTVAL_TARGET === 'netlify' || process.env.NETLIFY === 'true';
const base = process.env.ADMIN_BASE || (onNetlify ? '/admin' : '/');

// Optional on a Node server: the admin's public address, so Astro trusts the
// forwarded host behind a proxy. Login links use ADMIN_URL at runtime.
const adminUrl = process.env.ADMIN_URL ? new URL(process.env.ADMIN_URL) : null;

// What Netlify tells the build: the repository, branch and address. Baked in,
// so GITHUB_REPO and ADMIN_URL need not be set there (see src/lib/build-info.ts).
const netlifyUrl = (process.env.URL || '').replace(/\/$/, '');
const build = onNetlify
  ? {
      repo: process.env.REPOSITORY_URL || '',
      branch: process.env.BRANCH || '',
      // With ADMIN_ONLY the site is hosted elsewhere, so its address is not Netlify's.
      siteUrl: process.env.ADMIN_ONLY === 'true' ? '' : netlifyUrl,
      adminUrl: netlifyUrl ? netlifyUrl + base.replace(/\/$/, '') : '',
      platform: 'netlify',
    }
  : { repo: '', branch: '', siteUrl: '', adminUrl: '', platform: '' };

const adapter = onNetlify ? (await import('@astrojs/netlify')).default() : node({ mode: 'standalone' });

export default defineConfig({
  ...(adminUrl ? { site: adminUrl.origin } : {}),
  base,
  output: 'server',
  adapter,
  server: { host: '0.0.0.0', port: 4321 },
  devToolbar: { enabled: false },
  vite: { define: { __LICHTVAL_BUILD__: JSON.stringify(build) } },
  ...(adminUrl
    ? { security: { allowedDomains: [{ hostname: adminUrl.hostname, protocol: adminUrl.protocol.replace(':', '') }] } }
    : {}),
});
