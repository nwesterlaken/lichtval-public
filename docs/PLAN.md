# Lichtval: plan for 0.1

> Kept for history. Since 0.2 the admin has its own login and pages editor, and Keystatic and the GitHub App
> are gone. See the README for the current state and roadmap.

Lichtval is an open source photo portfolio for photographers who work in series. It started as the
site of photographer Ries Westerlaken and is generalised here so anyone can use it.

## Principles

- **Series first.** Photographers think in series and pictures, not in fields and files. Everything
  about photos (uploading, ordering, covers, captions) gets a purpose-built editor.
- **Keystatic only where it fits.** Keystatic edits text pages and provides the GitHub login. It does
  not edit series: in the original project every photo feature ended up as a workaround around it.
- **Content separate from code.** All content lives in `content/`, so theme updates never collide with
  a user's photos and texts.
- **Your files, your repo.** Content is plain Markdown, JSON and JPEG in a git repository. No database.
- **Private by default.** Self-hosted fonts, no trackers, EXIF and GPS removed on upload.

## Structure

| Path | What |
|---|---|
| `lichtval.config.json` | Site name, URL, GitHub repo and branch, language (`nl` or `en`) |
| `content/` | Series, pages, images, settings and order |
| `theme/` | Eleventy theme: layouts, CSS, fonts, home and series layouts |
| `admin/` | Astro admin: series overview and editor, settings, Keystatic for pages |
| `scripts/` | Build checks, image pruning, demo content, preview pictures |

## Admin

- **Fotowerken / Work**: all series in site order with covers; drag to reorder; open to edit.
- **Series editor** (create and edit in one screen): year, title, draft, description, layout with
  example pictures, photos as a grid with drag, caption, file name, "make cover", remove, and adding
  many photos at once (resized to 2000 px in the browser, EXIF removed). One commit per save.
- **Settings**: homepage layout, default series layout, background, typography, contact; each choice
  shown with example pictures of the real theme.
- **Pages**: Keystatic, for longer texts such as "About".

Photos keep their own sanitised file name (`content/images/<series>/<name>.jpg`). Reordering only
changes the Markdown file. A cover is a reference to one of the series' photos, not a copy.

## Hosting

- Site: Docker image (nginx with caching and security headers) or GitHub Pages via Actions.
- Admin: small Node server in Docker (Coolify, Fly.io, Render, any VPS), with a GitHub App for login.

## Quality

- CI builds the site and admin, runs the content and link checks, and runs admin tests against a mock
  GitHub API.
- Dependabot with automatic merging of minor and patch updates after CI.

## Steps for 0.1

1. Plan and repository structure.
2. Theme ported from rieswesterlaken 1.0, with configuration, translations and demo content.
3. Admin: frame, GitHub client, overview, series editor, settings, Keystatic for pages.
4. Tests with a mock GitHub API.
5. CI, Dependabot, Docker, GitHub Pages.
6. README, setup guide, changelog.
7. Verify everything, merge to `main`, tag `v0.1.0`.

## Later

- Own login (email magic link) so editors need no GitHub account.
- Image storage outside git for very large portfolios.
- More themes and layouts; a news or exhibitions page; print enquiries.
- One-command provisioning of a new site.
