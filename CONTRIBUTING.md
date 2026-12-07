# Contributing to Lichtval

Thanks for helping. Bug reports, ideas and pull requests are all welcome. If you plan a larger change, open an
issue first, so we can think it through together before you spend time on it.

## Getting started

```sh
npm install && npm start                  # the site, http://localhost:8080
cd admin && npm install && npm run dev    # the admin in local mode, http://localhost:4321
```

Before you open a pull request:

```sh
npm run build && npm run check            # site builds, no broken links or missing photos
npm test                                  # the builder, with real builds of a test repository
cd admin && npm test && npm run build     # admin tests and build
```

## How the parts fit together

**The site** (`theme/`, `eleventy.config.mjs`) is an Eleventy 3 build with Liquid templates. Everything it shows
comes from `content/`. Images go through `@11ty/eleventy-img` into `_site/img/` with a content hash in the name.
`scripts/check-site.mjs` runs after the build and fails on broken links and missing photos.

**The admin** (`admin/`) is an Astro server.

- `src/lib/content.ts` holds the rules for series, pages, order and settings. It works on a `Store`
  (`src/lib/store.ts`): `GitHubStore` in production, `LocalStore` for `npm run dev`. Add a rule here, and it
  works for both.
- `src/pages/api/` are thin HTTP wrappers around those functions. They check the input and who is asking.
- `src/pages/*.astro` are the screens. They share `components/Shell.astro` and `styles/admin.css`.
- `src/lib/auth.ts` is the login: signed session cookies, one-time e-mail links, the password check and rate
  limits. Used links and attempts are kept in `src/lib/kv.ts`: memory on a Node server, Netlify Blobs on
  Netlify. `src/middleware.ts` sends everyone without a session to `/login`, and a fresh copy to `/welcome`.
  Local mode has no login.
- `src/lib/site.ts` finds the repository (`GITHUB_REPO`, or on Netlify what the build was told, see
  `src/lib/build-info.ts`) and reads the site's language and address from `content/_data/settings.json`.
- **The admin may live under a path.** On Netlify it is at `/admin`. Write paths from the admin's root
  (`'/series'`, `'/api/pages'`) and wrap links and redirects in `u()` from `src/lib/base.ts`; `api()` and
  `go()` in `src/scripts/api.ts` do that for you.
- `test/` tests `content.ts` and `auth.ts` against an in-memory GitHub (`test/mock-github.ts`) and in local
  mode. `npm run mock-github` serves that fake GitHub on port 4999, so you can run the online admin:

  ```sh
  npm run mock-github &
  npm run build
  GITHUB_API_URL=http://localhost:4999 GITHUB_TOKEN=test-token GITHUB_REPO=owner/site \
    ADMIN_PASSWORD='a long test password' npm start
  ```

**On Netlify**, `scripts/netlify-build.mjs` builds the site, builds the admin with Astro's Netlify adapter (base
`/admin`), and moves the admin's function next to the site, answering only below `/admin`. CI runs this build
too. `scripts/netlify-ignore.mjs` skips builds that are not needed when Netlify hosts only the admin.

**On your own server**, `compose.yaml` runs three containers that share the volume `site`:

- `deploy/builder.mjs` (`builder`) keeps a shallow copy of the repository, builds the site after each save and
  switches `/data/current` to the new build with one symlink rename, so visitors never see half a site. A build
  that fails stays offline. It reuses the image's packages while `package-lock.json` matches, and keeps photo
  renditions between builds. It has no dependencies of its own; `test/builder.test.mjs` runs it against a local
  git repository.
- `deploy/nginx.conf` (`web`) serves `/data/current` and passes `/admin/` on to the admin.
- The admin calls the builder after each commit (`src/lib/build.ts`, through `withBuildHook` in
  `src/lib/server.ts`) and shows its state in the menu (`src/scripts/build-status.ts`). The two share a key:
  `BUILD_SECRET`, or one derived from the token.

To try the whole chain without Docker or GitHub: `MOCK_MIRROR=<a git clone> npm run mock-github` makes the fake
GitHub commit every save into that clone and push it, so a builder with `GIT_URL=file://<its origin>` picks it
up. CI starts the real thing with `docker compose up`.

## Things to keep in mind

- **Content is the user's.** Never change files in `content/` as part of a theme or admin change, and keep
  unknown fields when the admin rewrites a file. Users may add their own.
- **One save, one commit.** The admin writes all changes of a save in one commit and retries on a conflict.
- **Both languages.** Every text in the admin is in `admin/src/lib/i18n.ts` and every text on the site in
  `theme/strings.json`, in English and Dutch. Add both; a missing Dutch text is fine to mark in the PR.
- **A save never waits for a build.** The commit is the save; a failing build or an unreachable builder is
  shown, but never turns a save into an error.
- **Secrets stay on the server.** The token, passwords and SMTP details come from the environment, never from
  the repository or the browser.
- **Plain language.** The admin is for photographers. Say "photo" and "series", not "asset" and "entry".
- **Previews follow the theme.** When a layout, background or typeface changes, run
  `node scripts/make-previews.mjs` so the admin's example pictures match.
- **No trackers, no external requests on the site.** Fonts and everything else are served by the site itself.

## Commit messages

Write what changes and why, in the imperative: "Keep unknown fields when saving a series". Small, focused
commits are easier to review than one large one.
