import type { APIRoute } from 'astro';
import { buildStatus } from '../../lib/build.ts';
import { handle } from '../../lib/server.ts';

/** How the last rebuild of the site went (self-hosted builder only). */
export const GET: APIRoute = () => handle(buildStatus);
