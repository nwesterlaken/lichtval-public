import type { APIRoute } from 'astro';
import { isSlug, saveOrder } from '../../../lib/content.ts';
import { AdminError } from '../../../lib/errors.ts';
import { t } from '../../../lib/i18n.ts';
import { assertSameOrigin, handle, readJson, storeFor } from '../../../lib/server.ts';

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    const { order } = await readJson(request);
    if (!Array.isArray(order) || !order.every((s) => typeof s === 'string' && isSlug(s)) || new Set(order).size !== order.length) {
      throw new AdminError(400, t('error.bad_request'));
    }
    return saveOrder(store, order);
  });
