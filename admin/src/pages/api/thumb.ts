import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { AdminError } from '../../lib/errors.ts';
import { json, storeFor } from '../../lib/server.ts';

// Thumbnails are addressed by git blob, so a cached one is never out of date.
const cache = new Map<string, Uint8Array>();
const MAX_CACHED = 300;

export const GET: APIRoute = async ({ request, url }) => {
  const sha = url.searchParams.get('sha') || '';
  if (!/^[0-9a-f]{40}$/.test(sha)) return json({ error: 'Bad sha' }, 400);
  try {
    const store = await storeFor(request);
    let webp = cache.get(sha);
    if (!webp) {
      const original = await store.readBlob(sha);
      webp = new Uint8Array(
        await sharp(original).rotate().resize({ width: 480, withoutEnlargement: true }).webp({ quality: 75 }).toBuffer()
      );
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
      cache.set(sha, webp);
    }
    return new Response(webp as BodyInit, {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=31536000, immutable' },
    });
  } catch (err) {
    if (err instanceof AdminError) return json({ error: err.message }, err.status);
    return json({ error: 'Could not load the photo' }, 502);
  }
};
