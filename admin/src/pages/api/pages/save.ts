import type { APIRoute } from 'astro';
import { savePage, validatePageInput } from '../../../lib/content.ts';
import { assertSameOrigin, handle, readJson, storeFor } from '../../../lib/server.ts';

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    return savePage(store, validatePageInput(await readJson(request)));
  });
