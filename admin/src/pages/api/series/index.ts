import type { APIRoute } from 'astro';
import { seriesInOrder } from '../../../lib/content.ts';
import { handle, storeFor } from '../../../lib/server.ts';

export const GET: APIRoute = ({ request }) => handle(async () => seriesInOrder(await storeFor(request)));
