/**
 * The admin's own login, so editors need no GitHub account. Two ways in:
 * - a link by e-mail, for the addresses in EDITORS (needs SMTP_URL);
 * - one shared password, ADMIN_PASSWORD.
 * Sessions and links are signed with SESSION_SECRET (or, when that is not set,
 * a key derived from GITHUB_TOKEN, so one secret fewer to set up).
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { base } from './base.ts';
import { build } from './build-info.ts';
import { loginStore, type KV } from './kv.ts';
import { repoConfig } from './site.ts';

export type Editor = { email: string; name: string };
export type Session = Editor & { exp: number };

export const SESSION_COOKIE = 'lichtval_session';
const SESSION_DAYS = 30;
const LINK_MINUTES = 15;
/** Shorter passwords are ignored: the admin is on the open internet. */
export const MIN_PASSWORD = 12;

/** Settings from the environment, read on every call so tests can change them. */
export function authConfig() {
  const env = process.env;
  const editors = parseEditors(env.EDITORS || '');
  // On Netlify the admin knows its own address from the build; under the
  // site's address (compose.yaml), it is that address plus the admin's path.
  const underSite = base && env.SITE_URL ? env.SITE_URL.replace(/\/$/, '') + base : '';
  const adminUrl = (env.ADMIN_URL || build.adminUrl || underSite).replace(/\/$/, '');
  const smtp = env.SMTP_URL || '';
  return {
    token: env.GITHUB_TOKEN || '',
    password: (env.ADMIN_PASSWORD || '').length >= MIN_PASSWORD ? env.ADMIN_PASSWORD! : '',
    smtp,
    mailFrom: env.MAIL_FROM || '',
    adminUrl,
    editors,
    mail: Boolean(smtp && editors.length && adminUrl),
  };
}

/** What is still missing before anyone can log in; empty when ready. */
export function missingConfig(): string[] {
  const c = authConfig();
  const missing: string[] = [];
  if (!c.token) missing.push('GITHUB_TOKEN');
  if (!repoConfig()) missing.push('GITHUB_REPO');
  if (!c.password && !c.mail) {
    if (c.smtp || c.editors.length) {
      for (const [name, value] of [['SMTP_URL', c.smtp], ['EDITORS', c.editors.length], ['ADMIN_URL', c.adminUrl]] as const) {
        if (!value) missing.push(name);
      }
    } else if (process.env.ADMIN_PASSWORD) {
      missing.push(`ADMIN_PASSWORD (at least ${MIN_PASSWORD} characters)`);
    } else {
      missing.push('ADMIN_PASSWORD (or SMTP_URL, EDITORS and ADMIN_URL)');
    }
  }
  return missing;
}

/** "Ries Westerlaken <ries@example.com>, niels@example.com" */
export function parseEditors(text: string): Editor[] {
  return text
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*?)\s*<([^>]+)>$/);
      const email = (match ? match[2] : part).trim().toLowerCase();
      const name = (match ? match[1] : '').trim().replace(/^"|"$/g, '') || email.split('@')[0];
      return { email, name };
    })
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e.email));
}

export function findEditor(email: string): Editor | null {
  const wanted = email.trim().toLowerCase();
  return authConfig().editors.find((e) => e.email === wanted) ?? null;
}

function secret() {
  const env = process.env;
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.GITHUB_TOKEN) return createHmac('sha256', env.GITHUB_TOKEN).update('lichtval-session').digest('hex');
  throw new Error('No SESSION_SECRET or GITHUB_TOKEN to sign sessions with');
}

const b64 = (data: Buffer | string) => Buffer.from(data).toString('base64url');

export function sign(payload: Record<string, unknown>) {
  const body = b64(JSON.stringify(payload));
  return `${body}.${b64(createHmac('sha256', secret()).update(body).digest())}`;
}

export function verify(value: string): Record<string, any> | null {
  const [body, mac, extra] = value.split('.');
  if (!body || !mac || extra !== undefined) return null;
  const expected = createHmac('sha256', secret()).update(body).digest();
  const given = Buffer.from(mac, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return typeof payload.exp === 'number' && payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

// --- Sessions ---

export function createSession(editor: Editor) {
  return sign({ k: 'session', email: editor.email, name: editor.name, exp: Date.now() + SESSION_DAYS * 86400_000 });
}

export function readSession(request: Request): Session | null {
  const cookies = request.headers.get('cookie') || '';
  const match = cookies.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
  if (!match) return null;
  let payload: Record<string, any> | null = null;
  try {
    payload = verify(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
  if (!payload || payload.k !== 'session') return null;
  // A password session has no e-mail; an e-mail session ends when the address is taken out of EDITORS.
  if (payload.email && !findEditor(payload.email)) return null;
  if (!payload.email && !authConfig().password) return null;
  return { email: payload.email, name: payload.name, exp: payload.exp };
}

function isSecure(request: Request) {
  return (
    authConfig().adminUrl.startsWith('https:') ||
    request.headers.get('x-forwarded-proto') === 'https' ||
    new URL(request.url).protocol === 'https:'
  );
}

// Only sent to the admin, not to the site when they share an address.
const cookiePath = () => base || '/';

export function sessionCookie(request: Request, value: string) {
  const secure = isSecure(request) ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=${cookiePath()}; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`;
}

export function clearCookie(request: Request) {
  const secure = isSecure(request) ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=${cookiePath()}; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

// --- Links by e-mail ---

export function createLink(editor: Editor, next = '/series') {
  const token = sign({ k: 'link', email: editor.email, n: randomBytes(12).toString('hex'), next, exp: Date.now() + LINK_MINUTES * 60_000 });
  return `${authConfig().adminUrl}/login/verify?token=${encodeURIComponent(token)}`;
}

/** Checks a link without using it up (for the page that asks to confirm). */
export async function peekLink(token: string, kv: KV = loginStore()): Promise<{ editor: Editor; next: string } | null> {
  const payload = verify(token);
  if (!payload || payload.k !== 'link' || typeof payload.n !== 'string') return null;
  if (await kv.get(`used:${payload.n}`)) return null;
  const editor = findEditor(payload.email);
  return editor ? { editor, next: safeNext(payload.next) } : null;
}

/** Logs in with a link, once: the link is remembered as used until it would have expired. */
export async function useLink(token: string, kv: KV = loginStore()) {
  const found = await peekLink(token, kv);
  if (!found) return null;
  const payload = verify(token)!;
  await kv.set(`used:${payload.n}`, '1', Math.max(payload.exp - Date.now(), 1000));
  return found;
}

// --- Password ---

export function checkPassword(given: string) {
  const expected = authConfig().password;
  if (!expected || typeof given !== 'string') return false;
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

// --- Helpers ---

/** Only paths on this site, never another site, after logging in. */
export function safeNext(next: unknown) {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/series';
}

/** At most `max` attempts per key in `windowMs`; protects against guessing. */
export class Limiter {
  name: string;
  max: number;
  windowMs: number;
  kv?: KV;
  constructor(name: string, max: number, windowMs: number, kv?: KV) {
    this.name = name;
    this.max = max;
    this.windowMs = windowMs;
    this.kv = kv;
  }
  async allow(key: string) {
    const kv = this.kv ?? loginStore();
    const id = `limit:${this.name}:${key}`;
    const now = Date.now();
    let recent: number[] = [];
    try {
      recent = JSON.parse((await kv.get(id)) || '[]').filter((t: number) => t > now - this.windowMs);
    } catch {
      recent = [];
    }
    if (recent.length >= this.max) return false;
    recent.push(now);
    await kv.set(id, JSON.stringify(recent), this.windowMs);
    return true;
  }
}
