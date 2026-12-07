import { HtmlBasePlugin } from "@11ty/eleventy";
import Image from "@11ty/eleventy-img";
import fs from "node:fs";
import path from "node:path";

// The site's language and address are settings (changed in the admin); the
// theme's texts come in that language.
const settings = JSON.parse(fs.readFileSync("content/_data/settings.json", "utf8"));
const language = settings.language === "nl" ? "nl" : "en";
const strings = JSON.parse(fs.readFileSync("theme/strings.json", "utf8"));

// Output filenames carry a content hash (eleventy-img's default), so two
// different photos can never share a URL and /img/ can be cached forever.
const IMAGE_OPTIONS = {
  widths: [400, 800, 1200, 1600, 2000],
  formats: ["webp"],
  outputDir: "./_site/img/",
  urlPath: "/img/",
};

// Images are referenced as /images/<series>/<file> and live in content/images.
function resolveSrc(src) {
  return src.startsWith("/") ? path.join("content", src) : src;
}

async function imageShortcode(src, alt, sizes, loading) {
  const metadata = await Image(resolveSrc(src), IMAGE_OPTIONS);
  return Image.generateHTML(metadata, {
    alt: alt || "",
    sizes: sizes || "100vw",
    loading: loading || "lazy",
    decoding: "async",
  });
}

// Width/height ratio, used to lay out uncropped images in justified rows.
async function aspectShortcode(src) {
  const metadata = await Image(resolveSrc(src), IMAGE_OPTIONS);
  const largest = Object.values(metadata)[0].at(-1);
  return (largest.width / largest.height).toFixed(4);
}

// URL of a single rendition, e.g. for the lightbox or og:image.
async function imageUrlShortcode(src, width, format) {
  const metadata = await Image(resolveSrc(src), {
    ...IMAGE_OPTIONS,
    widths: [width],
    formats: [format || "webp"],
  });
  const renditions = Object.values(metadata)[0];
  return renditions[renditions.length - 1].url;
}

// Order chosen in the admin (content/_data/order.json). Series not listed
// there yet come first, newest year first, so new work is never hidden.
// Drafts are left out: their page exists, but nothing links to it.
// The admin mirrors this in seriesInOrder() (admin/src/lib/github.ts).
function orderedSeries(collectionApi) {
  const items = collectionApi.getFilteredByTag("series").filter((item) => !item.data.draft);
  const chosen = items[0]?.data.order?.series || [];
  const rank = (item) => chosen.indexOf(item.page.fileSlug);
  return items.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra === -1 || rb === -1) {
      if (ra !== rb) return ra === -1 ? -1 : 1;
      return b.data.year - a.data.year;
    }
    return ra - rb;
  });
}

const FONTS = {
  "@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2": "newsreader.woff2",
  "@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2": "newsreader-italic.woff2",
  "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2": "inter.woff2",
  "@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2": "playfair-display.woff2",
  "@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-normal.woff2": "source-sans-3.woff2",
  "@fontsource-variable/source-sans-3/files/source-sans-3-latin-wght-italic.woff2": "source-sans-3-italic.woff2",
  "@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2": "montserrat.woff2",
  "@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-normal.woff2": "cormorant-garamond.woff2",
  "@fontsource/lato/files/lato-latin-400-normal.woff2": "lato-400.woff2",
  "@fontsource/lato/files/lato-latin-400-italic.woff2": "lato-400-italic.woff2",
  "@fontsource/lato/files/lato-latin-700-normal.woff2": "lato-700.woff2",
  "@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff2": "dm-serif-display.woff2",
  "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2": "dm-sans.woff2",
  "@fontsource-variable/dm-sans/files/dm-sans-latin-wght-italic.woff2": "dm-sans-italic.woff2",
};

export default function (eleventyConfig) {
  // Images go into the output folder the build actually uses (--output).
  eleventyConfig.on("eleventy.before", ({ directories }) => {
    IMAGE_OPTIONS.outputDir = path.join(directories.output, "img/");
  });

  // The address from the settings; without one, the host's: GitHub Pages
  // passes SITE_URL (with PATH_PREFIX=/repo/ for the links), Netlify sets URL.
  const siteUrl = (
    settings.site_url ||
    process.env.SITE_URL ||
    (process.env.NETLIFY === "true" ? process.env.URL : "") ||
    ""
  ).replace(/\/$/, "");
  eleventyConfig.addGlobalData("site", { url: siteUrl, language });
  eleventyConfig.addPlugin(HtmlBasePlugin);
  eleventyConfig.addGlobalData("t", strings[language] || strings.en);

  eleventyConfig.addLiquidShortcode("image", imageShortcode);
  eleventyConfig.addLiquidShortcode("imageUrl", imageUrlShortcode);
  eleventyConfig.addLiquidShortcode("aspect", aspectShortcode);

  eleventyConfig.addPassthroughCopy({ "theme/assets/css": "assets/css" });
  eleventyConfig.addPassthroughCopy({ "theme/assets/favicon.svg": "favicon.svg" });
  eleventyConfig.addPassthroughCopy(
    Object.fromEntries(Object.entries(FONTS).map(([from, to]) => [`node_modules/${from}`, `assets/fonts/${to}`]))
  );

  eleventyConfig.addCollection("page", (collectionApi) => collectionApi.getFilteredByTag("page"));
  eleventyConfig.addCollection("series", orderedSeries);

  // Series grouped by year, newest year first; within a year in the chosen order.
  eleventyConfig.addCollection("seriesByYear", function (collectionApi) {
    const years = new Map();
    for (const item of orderedSeries(collectionApi)) {
      if (!years.has(item.data.year)) years.set(item.data.year, []);
      years.get(item.data.year).push(item);
    }
    return [...years.entries()].sort(([a], [b]) => b - a).map(([year, items]) => ({ year, items }));
  });

  return {
    pathPrefix: process.env.PATH_PREFIX || "/",
    dir: {
      input: ".",
      includes: "theme/_includes",
      data: "content/_data",
      output: "_site",
    },
  };
}
