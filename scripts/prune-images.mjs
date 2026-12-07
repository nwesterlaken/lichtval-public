#!/usr/bin/env node
/**
 * Removes files from _site/img/ that no built page references. Needed because
 * the Docker build seeds _site/img/ from a cache that also holds renditions of
 * photos which have since been replaced or deleted.
 */

import fs from "node:fs";
import path from "node:path";

const SITE_DIR = path.resolve(import.meta.dirname, "../_site");
const IMG_DIR = path.join(SITE_DIR, "img");

// A folder can be missing: git keeps no empty folders, e.g. after the welcome
// screen removed the example series.
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const used = new Set();
for (const file of walk(SITE_DIR).filter((f) => f.endsWith(".html"))) {
  for (const [match] of fs.readFileSync(file, "utf8").matchAll(/\/img\/[^"\s,]+/g)) {
    used.add(path.basename(match));
  }
}

let removed = 0;
for (const name of fs.existsSync(IMG_DIR) ? fs.readdirSync(IMG_DIR) : []) {
  if (!used.has(name)) {
    fs.rmSync(path.join(IMG_DIR, name));
    removed++;
  }
}

console.log(`Pruned ${removed} unused image(s), kept ${used.size}`);
