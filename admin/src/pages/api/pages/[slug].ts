import type { APIRoute } from 'astro';
import { isSlug, readPage } from '../../../lib/content.ts';
import { AdminError } from '../../../lib/errors.ts';
import { t } from '../../../lib/i18n.ts';
import { handle, storeFor } from '../../../lib/server.ts';

export const GET: APIRoute = ({ request, params }) =>
  handle(async () => {
    const slug = params.slug || '';
    if (!isSlug(slug)) throw new AdminError(404, t('error.page_missing'));
    return readPage(await storeFor(request), slug);
  });
