#!/usr/bin/env node
/**
 * Sanity checks for content and build output. Run after `npm run build`.
 *
 * Errors (exit 1): broken things a visitor would see, such as a series
 * pointing at a missing image or a page linking to a file that wasn't built.
 * Warnings: content worth tidying up (duplicate photos, unused uploads,
 * oversized uploads, series missing from the chosen order). They never
 * block a deploy.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = path.resolve(import.meta.dirname, "..");
const SERIES_DIR = path.join(ROOT, "content/series");
const IMAGES_DIR = path.join(ROOT, "content/images");
const SITE_DIR = path.join(ROOT, "_site");
const ORDER_FILE = path.join(ROOT, "content/_data/order.json");
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const IN_CI = process.env.GITHUB_ACTIONS === "true";
// Built for a sub-path (GitHub Pages): links start with the prefix, files do not.
const PATH_PREFIX = (process.env.PATH_PREFIX || "/").replace(/\/?$/, "/");

let errorCount = 0;
let warningCount = 0;

function report(level, file, message) {
  if (level === "error") errorCount++;
  else warningCount++;
  const rel = path.relative(ROOT, file);
  if (IN_CI) {
    console.log(`::${level} file=${rel}::${message}`);
  } else {
    console.log(`${level.toUpperCase()} ${rel}: ${message}`);
  }
}

// A folder can be missing: git keeps no empty folders, e.g. after the welcome
// screen removed the example series.
function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function hashFile(file) {
  return crypto.createHash("sha1").update(fs.readFileSync(file)).digest("hex");
}

function readFrontmatter(file) {
  const match = fs.readFileSync(file, "utf8").match(/^---\n([\s\S]*?)\n---/);
  return match ? parseYaml(match[1]) || {} : null;
}

function uploadPath(publicPath) {
  return path.join(ROOT, "content", publicPath);
}

// --- Galleries ---

const referenced = new Set();
const slugs = new Set();
const drafts = new Set();

for (const name of (fs.existsSync(SERIES_DIR) ? fs.readdirSync(SERIES_DIR) : []).filter((f) => f.endsWith(".md"))) {
  const file = path.join(SERIES_DIR, name);
  slugs.add(path.basename(name, ".md"));
  const data = readFrontmatter(file);
  if (data?.draft) drafts.add(path.basename(name, ".md"));
  if (!data) {
    report("error", file, "No frontmatter found");
    continue;
  }

  for (const field of ["title", "year"]) {
    if (!data[field]) report("error", file, `Missing required field "${field}"`);
  }

  const photos = (data.photos || []).map((p) => p && p.image).filter(Boolean);
  if (photos.length === 0) report("error", file, "Gallery has no photos");

  const hashes = new Map();
  for (const [i, image] of [data.cover, ...photos].entries()) {
    if (!image) continue;
    const abs = uploadPath(image);
    referenced.add(abs);
    if (!fs.existsSync(abs)) {
      report("error", file, `Image not found: ${image}`);
      continue;
    }
    if (fs.statSync(abs).size > MAX_UPLOAD_BYTES) {
      report("warning", file, `Large upload (over 3 MB), export at 2000px wide: ${image}`);
    }
    // The cover is normally a copy of one of the photos; only compare photos.
    if (i === 0) continue;
    const hash = hashFile(abs);
    if (hashes.has(hash)) {
      report("warning", file, `Identical photos: ${hashes.get(hash)} and ${image}`);
    } else {
      hashes.set(hash, image);
    }
  }
}

const chosenOrder = fs.existsSync(ORDER_FILE) ? JSON.parse(fs.readFileSync(ORDER_FILE, "utf8")).series || [] : [];
for (const slug of chosenOrder) {
  if (!slugs.has(slug)) report("warning", ORDER_FILE, `Order lists "${slug}", which is not a series`);
}
for (const slug of slugs) {
  if (!chosenOrder.includes(slug) && !drafts.has(slug)) {
    report("warning", ORDER_FILE, `"${slug}" is not in the chosen order yet, so it is shown first`);
  }
}

for (const file of walk(IMAGES_DIR)) {
  if (!referenced.has(file)) report("warning", file, "Image is not used by any series");
}

// --- Build output ---

if (!fs.existsSync(SITE_DIR)) {
  report("error", SITE_DIR, "Build output missing, run `npm run build` first");
} else {
  const urlPattern = /(?:src|href|content)="([^"]+)"|srcset="([^"]+)"/g;

  for (const file of walk(SITE_DIR).filter((f) => f.endsWith(".html"))) {
    const html = fs.readFileSync(file, "utf8");
    const urls = new Set();
    for (const [, single, srcset] of html.matchAll(urlPattern)) {
      if (single) urls.add(single);
      if (srcset) srcset.split(",").forEach((s) => urls.add(s.trim().split(/\s+/)[0]));
    }

    for (const url of urls) {
      if (!url.startsWith("/") || url.startsWith("//")) continue;
      let clean = decodeURI(url.split(/[?#]/)[0]);
      if (PATH_PREFIX !== "/") {
        if (!clean.startsWith(PATH_PREFIX)) {
          report("error", file, `Link outside the site's path ${PATH_PREFIX}: ${url}`);
          continue;
        }
        clean = clean.slice(PATH_PREFIX.length - 1);
      }
      const target = path.join(SITE_DIR, clean);
      const exists =
        fs.existsSync(target) &&
        (fs.statSync(target).isFile() || fs.existsSync(path.join(target, "index.html")));
      if (!exists) report("error", file, `Broken link: ${url}`);
    }
  }
}

console.log(`\n${errorCount} error(s), ${warningCount} warning(s)`);
process.exit(errorCount > 0 ? 1 : 0);
