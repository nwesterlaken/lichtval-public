import type { APIRoute } from 'astro';
import { AdminError } from '../../lib/errors.ts';
import { t } from '../../lib/i18n.ts';
import { assertSameOrigin, handle, storeFor } from '../../lib/server.ts';

// Photos arrive already resized to 2000 px in the browser, so they are small.
const MAX_BYTES = 8 * 1024 * 1024;

/** Stores one photo without committing it; the series save refers to it. */
export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    const jpeg = new Uint8Array(await request.arrayBuffer());
    if (jpeg.length > MAX_BYTES) throw new AdminError(413, t('error.too_large'));
    if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) throw new AdminError(400, t('error.not_jpeg'));
    return { sha: await store.createBlob(jpeg) };
  });
