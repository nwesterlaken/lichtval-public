/**
 * A small key-value store for login state that must be shared between
 * requests: links that were used, and login attempts. On a Node server that
 * is memory. On Netlify every request may run in a fresh function, so there
 * it is Netlify Blobs.
 */

import { build } from './build-info.ts';

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs: number): Promise<void>;
}

export class MemoryKV implements KV {
  items = new Map<string, { value: string; until: number }>();
  async get(key: string) {
    const item = this.items.get(key);
    if (!item) return null;
    if (item.until < Date.now()) {
      this.items.delete(key);
      return null;
    }
    return item.value;
  }
  async set(key: string, value: string, ttlMs: number) {
    if (this.items.size > 10_000) {
      for (const [k, item] of this.items) if (item.until < Date.now()) this.items.delete(k);
      if (this.items.size > 10_000) this.items.clear();
    }
    this.items.set(key, { value, until: Date.now() + ttlMs });
  }
}

class NetlifyKV implements KV {
  store: Promise<any>;
  constructor() {
    this.store = import('@netlify/blobs').then(({ getStore }) => getStore({ name: 'lichtval-login', consistency: 'strong' }));
  }
  // Keys may contain e-mail addresses; Blobs keys are kept to safe characters.
  key = (key: string) => Buffer.from(key).toString('base64url');
  async get(key: string) {
    const item = await (await this.store).get(this.key(key), { type: 'json' });
    return item && item.until > Date.now() ? String(item.value) : null;
  }
  async set(key: string, value: string, ttlMs: number) {
    await (await this.store).setJSON(this.key(key), { value, until: Date.now() + ttlMs });
  }
}

let kv: KV | undefined;
export const loginStore = (): KV => (kv ??= build.platform === 'netlify' ? new NetlifyKV() : new MemoryKV());
