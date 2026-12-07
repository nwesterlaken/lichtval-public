#!/usr/bin/env node
/**
 * Makes the example pictures the admin shows for each layout, background and
 * typography choice (admin/public/previews), from the demo site itself.
 *
 *   node scripts/make-previews.mjs
 *
 * Needs Playwright with Chromium (npm i -g playwright && npx playwright install chromium).
 * Builds the site once per layout into a temporary folder; content/ is left as it was.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("make-previews: Playwright is not installed (npm i -g playwright).");
  process.exit(1);
}

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "admin/public/previews");
const SETTINGS = path.join(ROOT, "content/_data/settings.json");
const HOME = ["archive", "rows", "masonry", "grid", "list"];
const SERIES = ["story", "pairs", "masonry", "grid"];
const THEMES = ["light", "warm", "dark"];
const TYPES = ["classic", "modern", "editorial", "geometric", "timeless", "warm"];
const SERIES_PAGE = "/shadows-2023/";
// How far to scroll so each layout shows its own character, not just the opening photo.
const SERIES_SCROLL = { story: 220, pairs: 220, masonry: 700, grid: 700 };
const TEXT_PAGE = "/about/";

function serve(dir) {
  const server = http.createServer((req, res) => {
    let file = path.join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!file.startsWith(dir) || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    const type = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2" }[path.extname(file)];
    res.writeHead(200, type ? { "Content-Type": type } : {}).end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function shot(page, url, name, prepare, arg) {
  await page.goto(url, { waitUntil: "networkidle" });
  if (prepare) await page.evaluate(prepare, arg);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const png = await page.screenshot();
  await sharp(png).resize(600, 400).webp({ quality: 72 }).toFile(path.join(OUT, `${name}.webp`));
  console.log(`  ${name}.webp`);
}

const original = fs.readFileSync(SETTINGS, "utf8");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lichtval-previews-"));
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });

try {
  for (let i = 0; i < HOME.length; i++) {
    const settings = { ...JSON.parse(original), home_layout: HOME[i], series_layout: SERIES[i % SERIES.length], theme: "light", typography: "classic" };
    fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2));
    const site = path.join(tmp, String(i));
    execFileSync("npx", ["@11ty/eleventy", `--output=${site}`, "--quiet"], { cwd: ROOT, stdio: "inherit" });
    const server = await serve(site);
    const base = `http://127.0.0.1:${server.address().port}`;
    await shot(page, `${base}/`, `home-${HOME[i]}`);
    if (i < SERIES.length) {
      await shot(page, `${base}${SERIES_PAGE}`, `series-${SERIES[i]}`, (y) => window.scrollTo(0, y), SERIES_SCROLL[SERIES[i]]);
    }
    if (i === 0) {
      for (const theme of THEMES) {
        await shot(page, `${base}/`, `theme-${theme}`, (t) => (document.documentElement.dataset.theme = t), theme);
      }
      // Closer in, so the letters are readable on a small card.
      await page.setViewportSize({ width: 720, height: 480 });
      for (const type of TYPES) {
        await page.goto(`${base}${TEXT_PAGE}`, { waitUntil: "networkidle" });
        await page.evaluate((t) => (document.documentElement.dataset.typography = t), type);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        const png = await page.screenshot();
        await sharp(png).resize(600, 400).webp({ quality: 72 }).toFile(path.join(OUT, `type-${type}.webp`));
        console.log(`  type-${type}.webp`);
      }
      await page.setViewportSize({ width: 1200, height: 800 });
    }
    server.close();
  }
} finally {
  fs.writeFileSync(SETTINGS, original);
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
}
