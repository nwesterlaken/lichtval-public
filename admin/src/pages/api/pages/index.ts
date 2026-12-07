import type { APIRoute } from 'astro';
import { listPages } from '../../../lib/content.ts';
import { handle, storeFor } from '../../../lib/server.ts';

export const GET: APIRoute = ({ request }) => handle(async () => ({ pages: await listPages(await storeFor(request)) }));
