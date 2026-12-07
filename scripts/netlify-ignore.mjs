// Netlify asks this before each build: exit 0 skips it, exit 1 builds.
// When Netlify hosts only the admin (ADMIN_ONLY=true), a change to content/
// alone needs no new admin: the admin reads the content from GitHub. Skipping
// those builds saves Netlify's build credits. With the site on Netlify too,
// every change is built.

import { execSync } from "node:child_process";

const BUILD = 1;
const SKIP = 0;

if (process.env.ADMIN_ONLY !== "true") process.exit(BUILD);
const from = process.env.CACHED_COMMIT_REF;
const to = process.env.COMMIT_REF;
if (!from || !to || from === to) process.exit(BUILD);

try {
  const changed = execSync(`git diff --name-only ${from} ${to}`, { encoding: "utf8" }).split("\n").filter(Boolean);
  const onlyContent = changed.length > 0 && changed.every((file) => file.startsWith("content/"));
  console.log(onlyContent ? "Only content changed: no new admin needed." : "Code changed: building the admin.");
  process.exit(onlyContent ? SKIP : BUILD);
} catch {
  process.exit(BUILD);
}
