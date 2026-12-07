/**
 * Runs the mock GitHub with the repository's own content/, to try the admin's
 * online mode (login, commits) without a real repository:
 *
 *   node test/serve-mock.ts            # prints the address
 *   GITHUB_API_URL=<address> GITHUB_TOKEN=test-token ADMIN_PASSWORD=demo npm run dev:github
 *
 * Changes live in memory only; content/ on disk is never touched.
 *
 * With MOCK_MIRROR=<a git clone>, every commit is also written there and
 * pushed, so the builder (deploy/builder.mjs, with GIT_URL) can build it:
 * the whole self-hosted setup on one computer, without GitHub.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { MockGitHub, TOKEN } from './mock-github.ts';

const root = path.resolve(import.meta.dirname, '../..');
const files: Record<string, Buffer> = {};
const walk = (dir: string) => {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(rel);
    else files[rel] = fs.readFileSync(path.join(root, rel));
  }
};
walk('content');

const port = Number(process.env.MOCK_PORT || 4999);
const mock = new MockGitHub(files);

const mirror = process.env.MOCK_MIRROR;
if (mirror) {
  mock.onUpdate = () => {
    const now = mock.fileBytes();
    fs.rmSync(path.join(mirror, 'content'), { recursive: true, force: true });
    for (const [file, bytes] of Object.entries(now)) {
      fs.mkdirSync(path.join(mirror, path.dirname(file)), { recursive: true });
      fs.writeFileSync(path.join(mirror, file), bytes);
    }
    const { message, author } = mock.last();
    const who = author ?? { name: 'Lichtval', email: 'lichtval@example.com' };
    const git = (...args: string[]) => execFileSync('git', ['-C', mirror, ...args], { stdio: 'pipe' });
    git('add', '-A');
    git('-c', `user.name=${who.name}`, '-c', `user.email=${who.email}`, 'commit', '-qm', message);
    git('push', '-q', 'origin', 'HEAD:main');
  };
}
await mock.start(port);
console.log(`Mock GitHub with ${Object.keys(files).length} files on ${mock.url} (token: ${TOKEN})`);
process.on('SIGINT', () => {
  console.log('\nCommits made:\n' + mock.log().map((m) => `  ${m}`).join('\n'));
  process.exit(0);
});
