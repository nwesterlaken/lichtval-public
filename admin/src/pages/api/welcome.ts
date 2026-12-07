import type { APIRoute } from 'astro';
import { finishWelcome, validateWelcome } from '../../lib/content.ts';
import { assertSameOrigin, handle, readJson, storeFor } from '../../lib/server.ts';
import { forgetSiteInfo } from '../../lib/site.ts';

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    const result = await finishWelcome(store, validateWelcome(await readJson(request)));
    forgetSiteInfo();
    return result;
  });
