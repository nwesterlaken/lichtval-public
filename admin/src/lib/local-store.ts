/**
 * Content in the files on disk, for trying Lichtval out and for development
 * (`npm run dev` in admin/). No login: whoever can reach the server can edit.
 * Only files under content/ are visible to the admin.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Change, Snapshot, Store } from './store.ts';
import { AdminError } from './errors.ts';

const gitSha = (bytes: Uint8Array) =>
  createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

export class LocalStore implements Store {
  root: string;
  /** Uploaded, not yet saved photos, and the files of the last snapshot. */
  blobs = new Map<string, Uint8Array>();
  known = new Map<string, string>();

  constructor(root: string) {
    this.root = root;
  }

  async assertCanWrite() {}

  async snapshot(): Promise<Snapshot> {
    const files = new Map<string, string>();
    const walk = async (dir: string) => {
      for (const entry of await fs.readdir(path.join(this.root, dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.name.startsWith('.')) continue;
        if (entry.isDirectory()) await walk(rel);
        else if (entry.isFile()) {
          const sha = gitSha(await fs.readFile(path.join(this.root, rel)));
          files.set(rel, sha);
          this.known.set(sha, rel);
        }
      }
    };
    await walk('content');
    const ref = createHash('sha1')
      .update([...files].sort().join('\n'))
      .digest('hex');
    return { ref, files };
  }

  async read(snapshot: Snapshot, rel: string) {
    if (!snapshot.files.has(rel)) return null;
    return fs.readFile(path.join(this.root, rel), 'utf8');
  }

  async readBlob(sha: string) {
    const uploaded = this.blobs.get(sha);
    if (uploaded) return uploaded;
    const rel = this.known.get(sha);
    if (!rel) throw new AdminError(404, 'Not found');
    return new Uint8Array(await fs.readFile(path.join(this.root, rel)));
  }

  async createBlob(bytes: Uint8Array) {
    const sha = gitSha(bytes);
    this.blobs.set(sha, bytes);
    return sha;
  }

  async commit(snapshot: Snapshot, changes: Change[], _message: string) {
    if ((await this.snapshot()).ref !== snapshot.ref) return null;
    for (const change of changes) {
      if (!change.path.startsWith('content/') || change.path.includes('..')) {
        throw new AdminError(400, `Refusing to write ${change.path}`);
      }
      const file = path.join(this.root, change.path);
      if ('delete' in change) {
        await fs.rm(file, { force: true });
        continue;
      }
      const bytes = 'content' in change ? change.content : await this.readBlob(change.sha);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, bytes);
    }
    return (await this.snapshot()).ref;
  }
}
