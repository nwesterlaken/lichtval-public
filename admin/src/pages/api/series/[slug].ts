import type { APIRoute } from 'astro';
import { isSlug, readSeries } from '../../../lib/content.ts';
import { AdminError } from '../../../lib/errors.ts';
import { t } from '../../../lib/i18n.ts';
import { handle, storeFor } from '../../../lib/server.ts';

export const GET: APIRoute = ({ request, params }) =>
  handle(async () => {
    const slug = params.slug || '';
    if (!isSlug(slug)) throw new AdminError(404, t('error.series_missing'));
    return readSeries(await storeFor(request), slug);
  });
