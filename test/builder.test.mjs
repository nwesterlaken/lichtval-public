/**
 * The self-hosted builder (deploy/builder.mjs) against a real git repository:
 * the first build, a change, and a broken change that must not go online.
 * Run with `npm test` after `npm ci`; each build takes a few seconds.
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { errorSummary } from "../deploy/builder.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const SECRET = "test-secret";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lichtval-builder-"));
const origin = path.join(tmp, "origin.git");
const work = path.join(tmp, "work");
const data = path.join(tmp, "data");
let builder;
let base;

const git = (...args) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: work, encoding: "utf8" }).trim();

function commit(file, content, message) {
  fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
  fs.writeFileSync(path.join(work, file), content);
  git("add", "-A");
  git("commit", "-qm", message);
  git("push", "-q", "origin", "main");
  return git("rev-parse", "HEAD");
}

async function freePort() {
  const server = net.createServer().listen(0);
  await new Promise((r) => server.once("listening", r));
  const { port } = server.address();
  await new Promise((r) => server.close(r));
  return port;
}

const call = (pathname, init = {}) =>
  fetch(base + pathname, { ...init, headers: { Authorization: `Bearer ${SECRET}`, ...init.headers } });

async function status() {
  return (await call("/status")).json();
}

/** Waits until the builder is done with everything it was asked. */
async function settled() {
  for (let i = 0; i < 240; i++) {
    const s = await status();
    if (!s.building && s.state !== "starting") return s;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The builder did not finish in two minutes");
}

const online = (file) => fs.readFileSync(path.join(data, "current", file), "utf8");

before(async () => {
  // A copy of this repository's files (as they are now) as the site repository.
  fs.mkdirSync(work);
  const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" }).split("\0").filter(Boolean);
  for (const file of files) {
    if (!fs.existsSync(path.join(ROOT, file))) continue;
    fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), path.join(work, file));
  }
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", origin]);
  execFileSync("git", ["init", "-q", "-b", "main"], { cwd: work });
  git("remote", "add", "origin", origin);
  git("add", "-A");
  git("commit", "-qm", "Start");
  git("push", "-q", "origin", "main");

  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  builder = spawn(process.execPath, [path.join(ROOT, "deploy/builder.mjs")], {
    env: {
      ...process.env,
      PORT: String(port),
      DATA_DIR: data,
      GIT_URL: `file://${origin}`,
      BUILD_SECRET: SECRET,
      PRESET_MODULES: ROOT,
      POLL_MINUTES: "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  builder.stdout.on("data", (c) => (output += c));
  builder.stderr.on("data", (c) => (output += c));
  builder.on("exit", (code) => code && console.error(output));
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base + "/health")).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("The builder did not start:\n" + output);
});

after(() => {
  builder?.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("health needs no key, the rest does", async () => {
  assert.equal((await fetch(base + "/health")).status, 200);
  assert.equal((await fetch(base + "/status")).status, 401);
  assert.equal((await fetch(base + "/status", { headers: { Authorization: "Bearer wrong" } })).status, 401);
});

test("builds the site and puts it online", async () => {
  const s = await settled();
  assert.equal(s.state, "ready", s.error);
  assert.equal(s.live, git("rev-parse", "HEAD"));
  assert.match(online("index.html"), /<html/);
  assert.ok(fs.existsSync(path.join(data, "current", "404.html")));
});

test("a saved change goes online", async () => {
  const sha = commit("content/pages/about.md", "---\ntitle: About\nnav_order: 1\n---\nA new text about the photographer.\n", "New about text");
  const res = await call("/build", { method: "POST", body: JSON.stringify({ sha }) });
  assert.equal(res.status, 202);
  assert.equal((await status()).building, true, "shows 'updating' at once");
  const s = await settled();
  assert.equal(s.state, "ready", s.error);
  assert.equal(s.live, sha);
  assert.match(online("about/index.html"), /A new text about the photographer/);
});

test("a broken change fails, and the previous version stays online", async () => {
  const before = (await status()).live;
  const sha = commit(
    "content/series/broken.md",
    "---\nyear: '2026'\ntitle: Broken\nphotos:\n  - image: /images/broken/missing.jpg\n    filename: missing.jpg\n---\n",
    "A series without its photo",
  );
  await call("/build", { method: "POST", body: JSON.stringify({ sha }) });
  const s = await settled();
  assert.equal(s.state, "failed");
  assert.equal(s.tried, sha);
  assert.equal(s.live, before);
  assert.match(s.error, /missing\.jpg/);
  assert.match(online("about/index.html"), /A new text about the photographer/);
});

test("the error summary keeps the cause and drops the noise", () => {
  const text = [
    "[11ty] Problem writing Eleventy templates:",
    "[11ty] Error: ENOENT: no such file, stat 'content/images/a.jpg'",
    "[11ty]     at stat (node:fs:1)",
    "[11ty] Original error stack trace: Error: ENOENT: no such file, stat 'content/images/a.jpg'",
  ].join("\n");
  assert.equal(errorSummary(text), "Problem writing Eleventy templates:\nError: ENOENT: no such file, stat 'content/images/a.jpg'");
});
