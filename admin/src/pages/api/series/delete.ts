import type { APIRoute } from 'astro';
import { deleteSeries, isSlug } from '../../../lib/content.ts';
import { AdminError } from '../../../lib/errors.ts';
import { t } from '../../../lib/i18n.ts';
import { assertSameOrigin, handle, readJson, storeFor } from '../../../lib/server.ts';

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    const { slug } = await readJson(request);
    if (typeof slug !== 'string' || !isSlug(slug)) throw new AdminError(400, t('error.bad_request'));
    return deleteSeries(store, slug);
  });
