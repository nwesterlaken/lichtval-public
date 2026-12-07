// Browser side of the admin: JSON calls to the admin's API, and small
// helpers shared by the pages.

import { strip, u } from '../lib/base.ts';
import { t } from '../lib/i18n.ts';

export const isLocal = import.meta.env.PUBLIC_LICHTVAL_STORAGE === 'local';

/** The site's public address (a site setting), or "" when unknown. */
export const siteUrl = () => document.documentElement.dataset.siteUrl || '';

/** The site is rebuilt by Lichtval's own builder, so the admin can follow it. */
export const hasBuilder = () => document.documentElement.dataset.builder === '1';

/** The message after a save; with a builder, the menu follows the rebuild. */
export function savedMessage() {
  if (isLocal) return t('common.saved_local');
  if (!hasBuilder()) return t('common.saved_live');
  document.dispatchEvent(new CustomEvent('lichtval:saved'));
  return t('common.saved_building');
}

/** Goes to a page of the admin, e.g. go('/series'). */
export function go(path: string) {
  location.href = u(path);
}

/** Back to the login page, and afterwards back here. */
function toLogin(): Promise<never> {
  go(`/login?next=${encodeURIComponent(strip(location.pathname) + location.search)}`);
  return new Promise(() => {});
}

/** Calls the admin's API; paths are written from the admin's root, e.g. '/api/series'. */
export async function api(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(path.startsWith('/') ? u(path) : path, init);
  if (res.status === 401) return toLogin();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export const postJson = (path: string, body: unknown) =>
  api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Wires a Choices component; returns a getter and setter for its value. */
export function choiceGroup(name: string, onChange: () => void) {
  const group = document.querySelector<HTMLElement>(`[data-choices="${name}"]`)!;
  const cards = [...group.querySelectorAll<HTMLButtonElement>('.choice-card')];
  let value = '';
  const set = (v: string) => {
    value = v;
    cards.forEach((c) => {
      const on = c.dataset.value === v;
      c.setAttribute('aria-checked', String(on));
      c.tabIndex = on ? 0 : -1;
    });
  };
  cards.forEach((card, i) => {
    card.addEventListener('click', () => {
      set(card.dataset.value!);
      onChange();
    });
    card.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = cards[(i + step + cards.length) % cards.length];
      next.focus();
      next.click();
    });
  });
  return { get: () => value, set };
}
