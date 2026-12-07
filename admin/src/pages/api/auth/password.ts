import type { APIRoute } from 'astro';
import { Limiter, checkPassword, createSession, safeNext, sessionCookie } from '../../../lib/auth.ts';
import { AdminError } from '../../../lib/errors.ts';
import { t } from '../../../lib/i18n.ts';
import { assertSameOrigin, handle, json, readJson } from '../../../lib/server.ts';

const attempts = new Limiter('password', 10, 15 * 60_000);

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let next = '/series';
  const result = await handle(async () => {
    assertSameOrigin(request);
    if (!(await attempts.allow(clientAddress || 'unknown'))) throw new AdminError(429, t('login.too_many'));
    const body = await readJson(request);
    if (!checkPassword(body.password)) throw new AdminError(401, t('login.wrong_password'));
    next = safeNext(body.next);
    return { next };
  });
  if (!result.ok) return result;
  // A password session has no name: commits are made in the name of the token's owner.
  const response = json({ next });
  response.headers.append('Set-Cookie', sessionCookie(request, createSession({ email: '', name: '' })));
  return response;
};
