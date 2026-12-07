// Netlify build: the site in _site/, and the admin as a function at /admin.
// With ADMIN_ONLY=true the site is hosted elsewhere (such as GitHub Pages) and
// only the admin is built here. See docs/setup.md.

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "_site");
const ADMIN = path.join(ROOT, "admin");
const adminOnly = process.env.ADMIN_ONLY === "true";
const run = (command, cwd = ROOT, env = {}) => execSync(command, { cwd, stdio: "inherit", env: { ...process.env, ...env } });

// 1. The site, with its check for broken links and missing photos.
if (adminOnly) {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(
    path.join(OUT, "index.html"),
    '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/admin/"><a href="/admin/">Admin</a>\n'
  );
} else {
  run("npm run build");
  run("npm run check");
}

// 2. The admin. Netlify installs only the root's packages; the admin has its own.
// Start clean, so no files of an earlier (local) build end up on the site.
fs.rmSync(path.join(ADMIN, "dist"), { recursive: true, force: true });
fs.rmSync(path.join(ADMIN, ".netlify"), { recursive: true, force: true });
run("npm ci --no-audit --no-fund", ADMIN);
run("npm run build", ADMIN, { LICHTVAL_TARGET: "netlify" });

// 3. Put the admin next to the site: its files under /admin, its function in
//    .netlify/v1/functions, answering only below /admin.
const built = path.join(ADMIN, ".netlify", "v1");
const target = path.join(ROOT, ".netlify", "v1");
fs.rmSync(path.join(ROOT, ".netlify"), { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

fs.rmSync(path.join(OUT, "admin"), { recursive: true, force: true });
fs.cpSync(path.join(ADMIN, "dist"), path.join(OUT, "admin"), { recursive: true });
const redirects = path.join(OUT, "admin", "_redirects");
if (fs.existsSync(redirects)) {
  fs.appendFileSync(path.join(OUT, "_redirects"), "\n" + fs.readFileSync(redirects, "utf8"));
  fs.rmSync(redirects);
}

fs.cpSync(path.join(built, "functions"), path.join(target, "functions"), { recursive: true });
const entry = path.join(target, "functions", "ssr", "ssr.mjs");
const code = fs.readFileSync(entry, "utf8");
const scoped = code.replace(/path:\s*['"]\/\*['"]/, "path: ['/admin', '/admin/*']");
if (scoped === code) throw new Error(`Could not limit the admin function to /admin in ${entry}`);
fs.writeFileSync(entry, scoped);

if (fs.existsSync(path.join(built, "config.json"))) {
  fs.copyFileSync(path.join(built, "config.json"), path.join(target, "config.json"));
}
console.log(`Lichtval: ${adminOnly ? "admin only" : "site and admin"} ready in _site/ and .netlify/v1/.`);
