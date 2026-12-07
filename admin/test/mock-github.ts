/**
 * A small in-memory stand-in for the parts of GitHub's REST API the admin
 * uses: the repository, git blobs, trees, commits and the branch ref.
 */

import { createHash } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

type Entry = { path: string; sha: string };

export const TOKEN = 'test-token';

export class MockGitHub {
  blobs = new Map<string, Buffer>();
  trees = new Map<string, Entry[]>();
  commits = new Map<string, { tree: string; parents: string[]; message: string; author?: { name: string; email: string } }>();
  head = '';
  canPush = true;
  /** Runs once before the next branch update, e.g. to simulate another editor saving. */
  beforeUpdate: (() => void) | null = null;
  server!: http.Server;
  url = '';

  constructor(files: Record<string, string | Buffer>) {
    this.head = this.commit(this.tree(Object.entries(files).map(([path, c]) => ({ path, sha: this.blob(c) }))), [], 'Initial');
  }

  blob(content: string | Buffer) {
    const bytes = Buffer.from(content);
    const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    this.blobs.set(sha, bytes);
    return sha;
  }

  tree(entries: Entry[]) {
    const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path));
    const sha = createHash('sha1').update(JSON.stringify(sorted)).digest('hex');
    this.trees.set(sha, sorted);
    return sha;
  }

  commit(tree: string, parents: string[], message: string, author?: { name: string; email: string }) {
    const sha = createHash('sha1').update(JSON.stringify({ tree, parents, message, n: this.commits.size })).digest('hex');
    this.commits.set(sha, { tree, parents, message, author });
    return sha;
  }

  /** The files on the branch now, as text. */
  files(): Record<string, string> {
    const entries = this.trees.get(this.commits.get(this.head)!.tree)!;
    return Object.fromEntries(entries.map((e) => [e.path, this.blobs.get(e.sha)!.toString('utf8')]));
  }

  /** The files on the branch now, as bytes. */
  fileBytes(): Record<string, Buffer> {
    const entries = this.trees.get(this.commits.get(this.head)!.tree)!;
    return Object.fromEntries(entries.map((e) => [e.path, this.blobs.get(e.sha)!]));
  }

  /** Called after the branch moved through the API (see serve-mock.ts). */
  onUpdate: (() => void) | null = null;

  /** The latest commit on the branch. */
  last() {
    return this.commits.get(this.head)!;
  }

  /** Commit messages, newest first. */
  log() {
    const out: string[] = [];
    for (let sha = this.head; sha; sha = this.commits.get(sha)!.parents[0]) out.push(this.commits.get(sha)!.message);
    return out;
  }

  /** Writes a file straight onto the branch, as another editor would. */
  push(path: string, content: string, message = 'Someone else') {
    const entries = this.trees.get(this.commits.get(this.head)!.tree)!.filter((e) => e.path !== path);
    this.head = this.commit(this.tree([...entries, { path, sha: this.blob(content) }]), [this.head], message);
  }

  async start(port = 0) {
    this.server = http.createServer((req, res) => this.handle(req, res));
    await new Promise<void>((resolve) => this.server.listen(port, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  stop() {
    return new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const send = (status: number, body: unknown = {}) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { message: 'Bad credentials' });
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    const url = new URL(req.url!, 'http://x');
    const route = `${req.method} ${url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '')}`;
    let m: RegExpMatchArray | null;

    if (route === 'GET ') return send(200, { permissions: { push: this.canPush } });
    if (route === 'GET /git/ref/heads/main') return send(200, { object: { sha: this.head } });
    if ((m = route.match(/^GET \/git\/commits\/(\w+)$/))) {
      const commit = this.commits.get(m[1]);
      return commit ? send(200, { sha: m[1], tree: { sha: commit.tree } }) : send(404);
    }
    if ((m = route.match(/^GET \/git\/trees\/(\w+)$/))) {
      const commit = this.commits.get(m[1]);
      const entries = this.trees.get(commit ? commit.tree : m[1]);
      return entries ? send(200, { tree: entries.map((e) => ({ ...e, type: 'blob', mode: '100644' })) }) : send(404);
    }
    if ((m = route.match(/^GET \/git\/blobs\/(\w+)$/))) {
      const blob = this.blobs.get(m[1]);
      return blob ? send(200, { content: blob.toString('base64'), encoding: 'base64' }) : send(404);
    }
    if (route === 'POST /git/blobs') {
      return send(201, { sha: this.blob(Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8')) });
    }
    if (route === 'POST /git/trees') {
      const entries = new Map((this.trees.get(body.base_tree) || []).map((e) => [e.path, e]));
      for (const item of body.tree) {
        if (item.content !== undefined) entries.set(item.path, { path: item.path, sha: this.blob(item.content) });
        else if (item.sha === null) entries.delete(item.path);
        else if (this.blobs.has(item.sha)) entries.set(item.path, { path: item.path, sha: item.sha });
        else return send(422, { message: 'Unknown blob' });
      }
      return send(201, { sha: this.tree([...entries.values()]) });
    }
    if (route === 'POST /git/commits') return send(201, { sha: this.commit(body.tree, body.parents, body.message, body.author) });
    if (route === 'PATCH /git/refs/heads/main') {
      if (this.beforeUpdate) {
        const run = this.beforeUpdate;
        this.beforeUpdate = null;
        run();
      }
      const commit = this.commits.get(body.sha);
      if (!commit || commit.parents[0] !== this.head) return send(422, { message: 'Update is not a fast forward' });
      this.head = body.sha;
      this.onUpdate?.();
      return send(200, { object: { sha: body.sha } });
    }
    send(404, { message: `No mock for ${route}` });
  }
}
