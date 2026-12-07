import type { APIRoute } from 'astro';
import { createSession, sessionCookie, useLink } from '../../../lib/auth.ts';
import { t } from '../../../lib/i18n.ts';
import { assertSameOrigin, handle, json, readJson } from '../../../lib/server.ts';

export const POST: APIRoute = async ({ request }) => {
  const result = await handle(async () => {
    assertSameOrigin(request);
    const { token } = await readJson(request);
    return typeof token === 'string' ? await useLink(token) : null;
  });
  if (!result.ok) return result;
  const found = await result.json();
  if (!found) return json({ error: t('login.link_invalid') }, 400);
  const response = json({ next: found.next });
  response.headers.append('Set-Cookie', sessionCookie(request, createSession(found.editor)));
  return response;
};
