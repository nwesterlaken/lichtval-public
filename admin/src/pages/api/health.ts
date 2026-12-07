import type { APIRoute } from 'astro';
import { json } from '../../lib/server.ts';

/** For Docker and hosts: the admin is running. Says nothing else. */
export const GET: APIRoute = () => json({ ok: true });
