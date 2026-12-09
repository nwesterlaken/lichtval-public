#!/usr/bin/env node
/**
 * The builder for a self-hosted Lichtval (compose.yaml). It keeps a copy of
 * the site repository, builds the site after every save in the admin, and
 * switches the web server to the new version only when the build and its
 * check pass. A failed build leaves the previous version online.
 *
 * Builds start when the admin calls POST /build, and every few minutes when
 * the repository changed in another way (an edit on GitHub, a Lichtval
 * update). GET /status tells the admin what happened; GET /health is for Docker.
 *
 * Settings (environment):
 *   GITHUB_TOKEN, GITHUB_REPO  the repository, as for the admin
 *   GITHUB_BRANCH              default main
 *   SITE_URL                   the site's address, when the settings do not have one
 *   DATA_DIR                   default /data: repo/, builds/, current -> builds/<sha>
 *   PORT                       default 8090
 *   POLL_MINUTES               default 5; 0 turns polling off
 *   PRESET_MODULES             a folder whose node_modules may be reused when its
 *                              package-lock.json matches the repository's
 *   GIT_URL                    instead of GitHub, for tests
 */

import { spawn } from "node:child_process";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const env = process.env;
const DATA = path.resolve(env.DATA_DIR || "/data");
const REPO = path.join(DATA, "repo");
const BUILDS = path.join(DATA, "builds");
const CURRENT = path.join(DATA, "current");
const IMG_CACHE = path.join(DATA, "img-cache");
const BRANCH = env.GITHUB_BRANCH || "main";
const PORT = Number(env.PORT || 8090);
const POLL_MINUTES = Number(env.POLL_MINUTES ?? 5);
const LOG_LINES = 60;

// --- Settings ---

function repoUrl() {
  if (env.GIT_URL) return env.GIT_URL;
  const match = String(env.GITHUB_REPO || "").trim().replace(/\.git$/, "").match(/([\w.-]+)\/([\w.-]+)$/);
  if (!match) throw new Error("GITHUB_REPO is missing: set it to owner/name, e.g. anna/portfolio");
  return `https://github.com/${match[1]}/${match[2]}.git`;
}

/** The token goes in a header for each git command, never into .git/config. */
function gitAuth() {
  if (env.GIT_URL || !env.GITHUB_TOKEN) return [];
  const basic = Buffer.from(`x-access-token:${env.GITHUB_TOKEN}`).toString("base64");
  return ["-c", `http.extraHeader=Authorization: Basic ${basic}`];
}

/** Shared with the admin: BUILD_SECRET, or a key derived from the token. */
function secret() {
  if (env.BUILD_SECRET) return env.BUILD_SECRET;
  if (env.GITHUB_TOKEN) return createHmac("sha256", env.GITHUB_TOKEN).update("lichtval-build").digest("hex");
  return "";
}

function authorized(req) {
  const expected = secret();
  if (!expected) return true; // tests without a token
  const given = String(req.headers.authorization || "").replace(/^Bearer /, "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// --- Running commands ---

let log = [];
function note(line) {
  const text = String(line).replace(/\x1b\[[0-9;]*m/g, "");
  for (const l of text.split("\n")) if (l.trim()) log.push(l);
  if (log.length > 400) log = log.slice(-400);
  console.log(text.trimEnd());
}

function run(command, args, { cwd = REPO, extraEnv = {}, quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: { ...env, ...extraEnv, FORCE_COLOR: "0" } });
    let out = "";
    const take = (chunk) => {
      out += chunk;
      if (!quiet) note(chunk);
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`${command} ${args[0]} failed (${code})`))));
  });
}

const git = (args, options) => run("git", [...gitAuth(), ...args], options);

// --- Building ---

const status = {
  state: "starting", // starting | building | ready | failed
  queued: false,
  /** The commit online now. */
  live: null,
  /** The last commit that was tried, and when. */
  tried: null,
  finishedAt: null,
  /** Why the last build failed, in a few lines. */
  error: null,
};

function readCurrent() {
  try {
    return path.basename(fs.readlinkSync(CURRENT));
  } catch {
    return null;
  }
}

/** Until the first build, the web server shows a short notice. */
function ensurePlaceholder() {
  if (readCurrent()) return;
  const dir = path.join(BUILDS, "placeholder");
  fs.mkdirSync(dir, { recursive: true });
  const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="10"><title>Almost there</title><body style="font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:20vh auto;padding:0 1rem;color:#444">The site is being built. This page reloads by itself.</body>\n`;
  fs.writeFileSync(path.join(dir, "index.html"), page);
  fs.writeFileSync(path.join(dir, "404.html"), page);
  switchTo("placeholder");
}

/** Points `current` at a build in one step, so visitors never see half a site. */
function switchTo(name) {
  const temp = `${CURRENT}.${process.pid}.tmp`;
  fs.rmSync(temp, { force: true });
  fs.symlinkSync(path.join("builds", name), temp);
  fs.renameSync(temp, CURRENT);
}

async function fetchRepo() {
  if (!fs.existsSync(path.join(REPO, ".git"))) {
    fs.rmSync(REPO, { recursive: true, force: true });
    await git(["clone", "--depth", "1", "--branch", BRANCH, repoUrl(), REPO], { cwd: DATA });
  } else {
    await git(["fetch", "--depth", "1", "origin", BRANCH], { quiet: true });
    await git(["reset", "--hard", "FETCH_HEAD"], { quiet: true });
    await git(["clean", "-fdq", "-e", "node_modules"], { quiet: true });
  }
  return (await git(["rev-parse", "HEAD"], { quiet: true })).trim();
}

const lockHash = (dir) => {
  try {
    return createHash("sha256").update(fs.readFileSync(path.join(dir, "package-lock.json"))).digest("hex");
  } catch {
    return null;
  }
};

/** Installs the site's packages when they changed, reusing the image's when they match. */
async function installPackages() {
  const marker = path.join(DATA, "packages.sha256");
  const wanted = lockHash(REPO);
  const modules = path.join(REPO, "node_modules");
  if (wanted && fs.existsSync(modules) && fs.existsSync(marker) && fs.readFileSync(marker, "utf8") === wanted) return;
  fs.rmSync(modules, { recursive: true, force: true });
  const preset = env.PRESET_MODULES;
  if (preset && wanted && lockHash(preset) === wanted && fs.existsSync(path.join(preset, "node_modules"))) {
    fs.symlinkSync(path.join(preset, "node_modules"), modules);
    note("Packages: using the ones in the image.");
  } else {
    note("Packages: installing (the site's package-lock.json changed).");
    await run("npm", ["ci", "--no-audit", "--no-fund"]);
  }
  if (wanted) fs.writeFileSync(marker, wanted);
}

/** The few lines that say what went wrong, without stack traces or repeats. */
export function errorSummary(text) {
  const lines = text
    .split("\n")
    .map((l) => l.trim().replace(/^\[11ty\]\s*(Original error stack trace:\s*)?/, ""))
    .filter(Boolean);
  const errors = lines.filter((l) => /^ERROR |^::error|Error:|^Problem /i.test(l) && !/^\s*at /.test(l));
  return [...new Set(errors.length ? errors : lines.slice(-5))].slice(0, 6).join("\n");
}

/** The commit the admin just made: wait for GitHub to hand it out. */
let wanted = null;

async function build({ force = false } = {}) {
  status.state = "building";
  log = [];
  const started = Date.now();
  let sha = null;
  try {
    sha = await fetchRepo();
    for (let i = 0; wanted && sha !== wanted && i < 5; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      sha = await fetchRepo();
    }
    wanted = null;
    status.tried = sha;
    if (!force && status.live === sha && fs.existsSync(path.join(BUILDS, sha))) {
      note(`Already online: ${sha.slice(0, 7)}.`);
      status.state = "ready";
      status.error = null;
      return;
    }
    note(`Building ${sha.slice(0, 7)}…`);
    await installPackages();

    // Photo renditions are named by their content, so earlier ones can be reused.
    const out = path.join(REPO, "_site");
    fs.rmSync(out, { recursive: true, force: true });
    fs.mkdirSync(path.join(out, "img"), { recursive: true });
    if (fs.existsSync(IMG_CACHE)) fs.cpSync(IMG_CACHE, path.join(out, "img"), { recursive: true });
    const siteEnv = env.SITE_URL ? { SITE_URL: env.SITE_URL } : {};
    await run("npm", ["run", "build"], { extraEnv: siteEnv });
    await run("node", ["scripts/prune-images.mjs"]);
    await run("npm", ["run", "check"]);
    // The cache keeps what the site uses now, so it does not grow forever.
    fs.rmSync(IMG_CACHE, { recursive: true, force: true });
    fs.cpSync(path.join(out, "img"), IMG_CACHE, { recursive: true });

    // Online in one step; keep the previous build for a quick look back.
    const target = path.join(BUILDS, sha);
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(out, target);
    switchTo(sha);
    const keep = new Set([sha, status.live, "placeholder"]);
    for (const name of fs.readdirSync(BUILDS)) if (!keep.has(name)) fs.rmSync(path.join(BUILDS, name), { recursive: true, force: true });
    status.live = sha;
    status.state = "ready";
    status.error = null;
    note(`Online: ${sha.slice(0, 7)} (${Math.round((Date.now() - started) / 1000)} s).`);
  } catch (err) {
    status.state = "failed";
    status.error = errorSummary(log.join("\n")) || String(err.message || err);
    note(`Build failed: ${err.message || err}. The previous version stays online.`);
  } finally {
    status.finishedAt = new Date().toISOString();
  }
}

// One build at a time; a request during a build starts one more afterwards.
let running = null;
function requestBuild(options) {
  if (running) {
    status.queued = true;
    return running;
  }
  running = (async () => {
    try {
      await build(options);
      while (status.queued) {
        status.queued = false;
        await build();
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Builds when the branch moved without the admin (an edit on GitHub, an update). */
async function poll() {
  if (running) return;
  try {
    const out = await git(["ls-remote", repoUrl(), `refs/heads/${BRANCH}`], { cwd: DATA, quiet: true });
    const remote = out.split(/\s/)[0];
    if (remote && remote !== status.live && !(status.state === "failed" && remote === status.tried)) requestBuild();
  } catch (err) {
    console.error("lichtval-builder: could not check the repository:", err.message);
  }
}

// --- HTTP ---

function reply(res, code, data) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}

export function start() {
  fs.mkdirSync(BUILDS, { recursive: true });
  ensurePlaceholder();
  const online = readCurrent();
  if (online && online !== "placeholder") status.live = online;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://builder");
    if (url.pathname === "/health") return reply(res, 200, { ok: true });
    if (!authorized(req)) return reply(res, 401, { error: "Unauthorized" });
    if (url.pathname === "/status" && req.method === "GET") {
      return reply(res, 200, { ...status, building: status.state === "building" || status.queued });
    }
    if (url.pathname === "/build" && req.method === "POST") {
      let body = "";
      req.on("data", (c) => (body = (body + c).slice(0, 1000)));
      req.on("end", () => {
        try {
          const sha = JSON.parse(body || "{}").sha;
          if (typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha)) wanted = sha;
        } catch {}
        // Marked at once, so the admin sees "updating" from its very next question.
        if (running) status.queued = true;
        else status.state = "building";
        requestBuild();
        reply(res, 202, { queued: true });
      });
      return;
    }
    if (url.pathname === "/log" && req.method === "GET") return reply(res, 200, { lines: log.slice(-LOG_LINES) });
    reply(res, 404, { error: "Not found" });
  });
  server.listen(PORT, () => console.log(`lichtval-builder on :${PORT}, branch ${BRANCH}`));

  requestBuild();
  if (POLL_MINUTES > 0) setInterval(poll, POLL_MINUTES * 60_000).unref();
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) start();
