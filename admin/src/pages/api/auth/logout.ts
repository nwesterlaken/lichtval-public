import type { APIRoute } from 'astro';
import { clearCookie } from '../../../lib/auth.ts';
import { json } from '../../../lib/server.ts';

export const POST: APIRoute = ({ request }) => {
  const response = json({ next: '/login' });
  response.headers.append('Set-Cookie', clearCookie(request));
  return response;
};
