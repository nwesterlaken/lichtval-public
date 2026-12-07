import type { APIRoute } from 'astro';
import { Limiter, authConfig, createLink, findEditor, safeNext } from '../../../lib/auth.ts';
import { AdminError } from '../../../lib/errors.ts';
import { t } from '../../../lib/i18n.ts';
import { sendLoginLink } from '../../../lib/mail.ts';
import { assertSameOrigin, handle, readJson } from '../../../lib/server.ts';

const perAddress = new Limiter('address', 5, 60 * 60_000);
const perClient = new Limiter('client', 20, 60 * 60_000);

/** Sends a login link. The answer is the same for unknown addresses, so it reveals nothing. */
export const POST: APIRoute = ({ request, clientAddress }) =>
  handle(async () => {
    assertSameOrigin(request);
    if (!authConfig().mail) throw new AdminError(400, t('error.bad_request'));
    const { email, next } = await readJson(request);
    if (typeof email !== 'string' || email.length > 200) throw new AdminError(400, t('error.bad_request'));
    const address = email.trim().toLowerCase();
    if (!(await perClient.allow(clientAddress || 'unknown')) || !(await perAddress.allow(address))) {
      throw new AdminError(429, t('login.too_many'));
    }
    const editor = findEditor(address);
    if (editor) {
      try {
        await sendLoginLink(editor, createLink(editor, safeNext(next)));
      } catch (err) {
        console.error('lichtval-admin: sending the login link failed:', err);
        throw new AdminError(502, t('login.mail_failed'));
      }
    }
    return { sent: true };
  });
