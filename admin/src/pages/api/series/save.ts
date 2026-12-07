import type { APIRoute } from 'astro';
import { saveSeries, validateSeriesInput } from '../../../lib/content.ts';
import { assertSameOrigin, handle, readJson, storeFor } from '../../../lib/server.ts';

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    return saveSeries(store, validateSeriesInput(await readJson(request)));
  });
