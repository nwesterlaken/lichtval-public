# Changelog

## Unreleased

- Coolify: a `PORT` variable no longer moves the admin and the builder to another port inside their containers
  (the cause of a 502 at `/admin`). Their ports are fixed in `compose.yaml`.
- Coolify: the compose file no longer stops the build when `GITHUB_TOKEN` or `GITHUB_REPO` are only set for
  runtime. The setup guide has the Coolify steps one by one.
- Coolify: the compose file no longer opens port 8080 on the server, which failed when that port was taken.
  Coolify's proxy reaches the site by itself; `docker compose up` without Coolify still opens the port, through
  `compose.override.yaml`.
- **Update Lichtval** (under Actions): one click brings a copy made from the template up to date, without
  touching `content/`.
- The README explains every setting for your own server and Coolify, how to make the token, and what to leave
  empty. `.env.example` lists them all, with their defaults.

## 0.4.0 (2026-12-05)

Your own server first: one `docker compose up`, independent of any other service.

### Hosting

- `compose.yaml` runs the site, the admin (at `/admin`) and a builder on one address. On Coolify: the build pack
  Docker Compose. Needs `GITHUB_TOKEN`, `GITHUB_REPO`, `ADMIN_PASSWORD` and `SITE_URL`; `.env.example` lists them.
- The builder rebuilds the site after every save, without GitHub Actions, webhooks or Netlify. A new version goes
  online in one step; a build that fails does not, and the previous version stays. Photos already built are
  reused, so a save is usually online within half a minute. Changes made on GitHub are picked up within five
  minutes.
- The docs put the routes in order of independence: your own server, then GitHub Pages with the admin on
  Netlify, then everything on Netlify.
- `BUILD_HOOK_URL` (with `BUILD_HOOK_TOKEN`) lets the admin start a build on any other host after a save.

### Admin

- The menu shows the state of the site: "Updating the site…", "The site is up to date", or why a build failed
  and what to do. After a save, "Saved. Updating the site…" turns into "Saved, and online."
- `/api/health` for container health checks.

### Fixes

- The site no longer fails to build when all series or photos are removed (for example by the welcome screen):
  git keeps no empty folders, and the check and image pruning now allow for that.

### Development

- `npm test` runs the builder against a real git repository: a first build, a change, and a broken change.
- CI starts the whole stack with `docker compose up` and checks the site, the admin and a 404.

## 0.3.0 (2026-12-03)

Online without a terminal: copy, host, log in.

### Setup

- A welcome screen on the first login replaces `npm run setup`: your name, the language, the site's address,
  and removing the example series.
- The site's language and address are settings in the admin, stored in `content/_data/settings.json`.
  `lichtval.config.json` is gone; the repository comes from `GITHUB_REPO`.
- The login page explains each missing setting and where to add it.

### Hosting

- The admin runs on Netlify, as a function at `/admin` next to the site, with a Deploy to Netlify button.
  Netlify passes the repository and the address to the build, so only `GITHUB_TOKEN` and `ADMIN_PASSWORD` are
  needed there.
- `ADMIN_ONLY=true` hosts only the admin on Netlify (the site on GitHub Pages, for example) and skips Netlify
  builds when only content changed.
- One-time login links and login limits are shared between Netlify's functions through Netlify Blobs.
- CI runs the Netlify build.

### Security

- Passwords shorter than 12 characters are ignored.
- The login cookie is only sent to the admin's own path.

## 0.2.0 (2026-12-03)

Online without a GitHub App: one token on the server, and a login of the admin's own.

### Admin

- Own login: one shared password (`ADMIN_PASSWORD`), or a link by e-mail for each editor (`EDITORS`,
  `SMTP_URL`). Editors need no GitHub account. Links work once for 15 minutes; logins last 30 days.
- The admin writes to GitHub with one fine-grained token (`GITHUB_TOKEN`). With the e-mail login the editor is
  the author of each commit.
- Own pages editor instead of Keystatic: title, place in the menu, Markdown with a toolbar and a preview.
  Unknown fields in a page are kept.
- New series and pages may not take an address that a series, a page or the site itself already uses.
- The login page says which settings are missing on the server.
- Log out in the menu.

### Setup

- `npm run setup` sets the name, address, language and repository, and can remove the demo content.
- `npm run mock-github` in `admin/` runs a fake GitHub, to try the online admin without a token.

### Removed

- Keystatic, the GitHub App and its settings (`KEYSTATIC_GITHUB_CLIENT_ID`, `KEYSTATIC_GITHUB_CLIENT_SECRET`,
  `KEYSTATIC_SECRET`). See [docs/setup.md](docs/setup.md#4-put-the-admin-online) for the new settings.

## 0.1.0 (2026-12-02)

First public version, generalised from the portfolio of photographer Ries Westerlaken.

### Site

- Homepage layouts: archive by year, rows, masonry, grid, list.
- Series layouts: story, pairs, masonry, grid; per series or one default.
- Backgrounds: white, off-white, dark. Six typeface pairings, served from the site itself.
- Responsive WebP images, lightbox, Open Graph images, sitemap.
- English and Dutch interface texts.
- Works under a path prefix (GitHub Pages project sites).
- A check after every build for broken links and missing or unused photos.

### Admin

- Series overview in site order, with covers; drag to reorder.
- Series editor for new and existing series: details, draft, layout with example pictures, photos in a grid
  with drag, captions, cover, remove, add many at once. Photos are resized in the browser and stripped of
  camera and location data.
- Settings with example pictures of every choice.
- Text pages in Keystatic.
- GitHub login; every save is one commit as the person logged in, rebuilt on top when someone else saved.
- Local mode for trying Lichtval and for development, without a login.

### Hosting

- Docker images for the site (nginx) and the admin (Node).
- GitHub Pages workflow.
- CI for site, admin and images; Dependabot with automatic merging of minor and patch updates.
