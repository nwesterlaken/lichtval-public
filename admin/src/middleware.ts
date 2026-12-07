import { defineMiddleware } from 'astro:middleware';
import { readSession } from './lib/auth.ts';
import { strip, u } from './lib/base.ts';
import { setLanguage, t } from './lib/i18n.ts';
import { isLocal, json } from './lib/server.ts';
import { siteInfo } from './lib/site.ts';

// Reachable without logging in. Everything else needs a session.
const PUBLIC = [/^\/login(\/verify)?\/?$/, /^\/api\/auth\//, /^\/favicon\.svg$/, /^\/_astro\//, /^\/previews\//];
// Reachable before the welcome screen is filled in.
const BEFORE_WELCOME = [/^\/welcome\/?$/, /^\/api\//];

export const onRequest = defineMiddleware(async (context, next) => {
  const path = strip(context.url.pathname);
  if (path === '/api/health') return next();
  const info = await siteInfo(isLocal);
  setLanguage(info.language);
  context.locals.site = info;
  if (PUBLIC.some((re) => re.test(path))) return next();

  if (!isLocal) {
    const session = readSession(context.request);
    if (!session) {
      if (path.startsWith('/api/')) return json({ error: t('error.not_logged_in') }, 401);
      const back = encodeURIComponent(path + context.url.search);
      return context.redirect(u(`/login?next=${back}`), 302);
    }
    context.locals.session = session;
  }

  // A fresh copy of Lichtval starts with the welcome screen.
  if (info.welcome && !BEFORE_WELCOME.some((re) => re.test(path))) return context.redirect(u('/welcome'), 302);

  const response = await next();
  // Admin pages hold private drafts; keep them out of shared caches.
  if (!response.headers.has('cache-control')) response.headers.set('Cache-Control', 'private, no-store');
  return response;
});
