import type { APIRoute } from 'astro';
import { readSettings, saveSettings, validateSettings } from '../../lib/content.ts';
import { assertSameOrigin, handle, readJson, storeFor } from '../../lib/server.ts';
import { detectedUrl, forgetSiteInfo } from '../../lib/site.ts';

export const GET: APIRoute = ({ request }) =>
  handle(async () => ({ ...(await readSettings(await storeFor(request))), detected_url: detectedUrl() }));

export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    assertSameOrigin(request);
    const store = await storeFor(request);
    const result = await saveSettings(store, validateSettings(await readJson(request)));
    forgetSiteInfo();
    return result;
  });
