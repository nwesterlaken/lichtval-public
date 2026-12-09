# Lichtval

**An open source photo portfolio for photographers who work in series.**

Lichtval (Dutch for "fall of light") is a fast, quiet website for your photo series, with an admin made for
photographers: drop in a whole series at once, drag photos into order, pick a cover, write a caption, publish.
Your photos and texts stay plain files in your own GitHub repository. No database, no subscription, no trackers.

**See it live: [lichtval.westerlaken.digital](https://lichtval.westerlaken.digital)**, the demo site, running on
its own server with Docker and Coolify, exactly as described below.

![The demo site: series on the homepage](docs/images/site.webp)

![The series editor in the admin](docs/images/admin.webp)

## Features

**The site**

- Built around series: a homepage with all your work, a page per series, a lightbox for every photo.
- Five homepage layouts (archive by year, rows, masonry, grid, list) and four series layouts (story, pairs,
  masonry, grid), each series can have its own.
- Three backgrounds and six typeface pairings, all served from your own site.
- Responsive WebP images in five sizes, uncropped where it matters, with lazy loading.
- Static HTML: fast, cheap to host, nothing to hack. Runs on your own server, GitHub Pages, Netlify or any static
  host.
- English and Dutch out of the box.

**The admin**

- A series editor: year, title, description, draft, layout (with example pictures), and photos in a grid you
  can drag. Captions, "make cover", remove, and add many photos at once.
- Photos are resized to 2000 px in your browser before uploading. Camera and GPS data are removed.
- Photos keep their own file name (`content/images/<series>/<name>.jpg`), so the repository stays readable.
- One overview of all series in site order, to reorder by dragging.
- Settings with example pictures of every choice, including the site's language and address.
- A welcome screen on the first login: your name, language, and away with the examples.
- Text pages (such as "About") in Markdown, with a preview and a place in the menu.
- Editors log in with a password or a link by e-mail. They need no GitHub account.
- Every save is one commit, with the editor as author. If two people save at the same moment, the second
  change is rebuilt on top of the first.

## How it works

```
You ──► admin (Astro) ──► GitHub: one commit per save ──► the site is rebuilt (Eleventy): by the
                                                           builder on your server, GitHub Pages or Netlify
                                                                         │
                                                                         ▼
                                                              static HTML, images, fonts
```

| Folder | What |
|---|---|
| `content/` | Your series, pages, photos, settings and order. The only folder you change. |
| `theme/` | The Eleventy theme: layouts, CSS, translations. |
| `admin/` | The admin: a small Astro server with its own login. Runs in Docker or on Netlify. |
| `deploy/`, `compose.yaml` | Your own server: the web server, the builder, and how the three containers fit together. |
| `scripts/` | Checks after the build, the Netlify build, image pruning, the preview pictures for the admin. |
| `netlify.toml` | How Netlify builds the site and the admin. |

Content and code are separate, so updating Lichtval never touches your photos or texts.

## Try it

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/nwesterlaken/lichtval.git my-portfolio
cd my-portfolio
npm install
npm start                    # the site on http://localhost:8080
```

In a second terminal, the admin in local mode (it edits the files on your computer, no login needed):

```sh
cd admin
npm install
npm run dev                  # the admin on http://localhost:4321
```

## Put it online

Three ways, from most independent to quickest:

| | Site | Admin | Costs |
|---|---|---|---|
| **Your own server** | Docker | Docker, at `/admin` | Your server: a VPS, a home server, Coolify. Any number of saves. |
| **Pages + Netlify** | GitHub Pages | Netlify | Free, any number of saves |
| **Everything on Netlify** | Netlify | Netlify, at `/admin` | Free for about 20 saves a month (Netlify's credits) |

**On your own server** it is one command. The site, the admin and a builder run side by side; after every save the
builder rebuilds the site, and the admin shows when it is online (or why not, while the previous version stays up).
No GitHub Actions, no Netlify, no webhooks.

```sh
cp .env.example .env      # fill in the settings below
docker compose up -d      # the site on :8080, the admin at /admin
```

On Coolify, choose the build pack **Docker Compose** and fill in the same settings under **Environment
Variables** (see [the settings](#the-settings-for-your-own-server) below).

### The settings for your own server

You fill these in once: in the `.env` file next to `compose.yaml`, or on Coolify under **Environment Variables**.
Coolify lists them all by itself. Leave a setting **empty** to use its default; only the first four need a value.

| Setting | Needed | What to fill in | Example |
|---|---|---|---|
| `GITHUB_TOKEN` | yes | A GitHub token for your site repository: see [making the token](#making-the-token). Mark it secret on Coolify. | `github_pat_11AB…` |
| `GITHUB_REPO` | yes | Your site repository, as `owner/name`: the part after `github.com/`. | `anna/portfolio` |
| `ADMIN_PASSWORD` | yes* | The password to log in to the admin, at least 12 characters. Mark it secret on Coolify. | `four random words together` |
| `SITE_URL` | yes | The site's address, with `https://` and without a `/` at the end. | `https://www.example.com` |
| `GITHUB_BRANCH` | no | The branch the site is on. Empty: `main`. | `main` |
| `PORT` | no | Without Coolify: the port on the machine. Empty: `8080`. Coolify does not use it. | `8081` |
| `POLL_MINUTES` | no | How often the site checks for changes made on GitHub itself. Empty: every 5 minutes. `0`: never. | `5` |
| `SMTP_URL` | no* | To log in with a link by e-mail instead of a password: the mail server. | `smtps://user:password@smtp.example.com:465` |
| `MAIL_FROM` | no | The sender of those mails: an address your mail server may send from. Empty: `no-reply@` your domain. | `Portfolio <admin@example.com>` |
| `EDITORS` | no* | Who may log in by e-mail, separated by commas. | `Anna Jansen <anna@example.com>, sam@example.com` |
| `SESSION_SECRET` | no | A long random text that signs logins. Empty: made from the token (a new token then logs everyone out). Make one with `openssl rand -hex 32`. | `9f2c…` (64 characters) |
| `BUILD_SECRET` | no | The key between the admin and the builder. Leave it empty: one is made from the token. | |

\* Fill in `ADMIN_PASSWORD`, or `SMTP_URL` and `EDITORS` together, or both. Without any of them nobody can log in;
the admin's login page then says what is missing.

**Each setting once.** On Coolify, look out for a setting that appears twice, for example a filled-in `SITE_URL`
at the top and an empty one further down. Remove the empty one: otherwise it may overwrite yours. In
**Developer view** you see all settings as lines of text, as in a `.env` file, and can paste and edit them in one go.

**On Coolify, also:**

- **Domains**: give only the **web** service your domain (`https://www.example.com`, no port). The admin is then at
  `https://www.example.com/admin`; the admin and builder services need no domain.
- **Advanced → Auto Deploy**: off. The builder already updates the site after every save.
- **Available at Buildtime** stays off for every setting: they are only needed when Lichtval runs.

After a change to the settings: **Redeploy** on Coolify, or `docker compose up -d` again.

### Updating

A copy made with **Use this template** does not update by itself: GitHub copies the files once. To get a new
version of Lichtval, go to your repository's **Actions → Update Lichtval → Run workflow**. It updates everything
except your photos and texts (`content/`) in one commit. On Coolify, click **Redeploy** afterwards. More in
[docs/setup.md](docs/setup.md#updating-lichtval).

### Making the token

On GitHub: your picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens →
[Generate new token](https://github.com/settings/personal-access-tokens/new)**.

1. **Token name**: anything, e.g. "Portfolio admin".
2. **Expiration**: up to a year, or none. Put a reminder in your calendar to renew it.
3. **Repository access**: **Only select repositories** → your site repository, nothing else.
4. **Permissions → Repository permissions → Contents: Read and write**. GitHub adds Metadata (read) by itself.
5. **Generate token** and copy it right away (it starts with `github_pat_`): GitHub shows it only once.

The token can only read and write the files of that one repository. Keep it in Coolify or in `.env` only, never in
the repository itself.

**On Netlify**, no terminal at all:

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/nwesterlaken/lichtval)

Every way needs one GitHub token with access to only your site repository (Contents: Read and write). The admin's
login page tells you what is missing, and the welcome screen does the rest: your name, language, and away with the
examples. The full guide, for each way, is in [docs/setup.md](docs/setup.md).

## Development

```sh
npm run build && npm run check      # the site, then a check for broken links and missing photos
npm test                            # the builder: real builds of a test repository
cd admin && npm test                # admin tests, against a mock GitHub API
cd admin && npm run mock-github     # a fake GitHub on :4999, to run the online admin without a token
node scripts/make-previews.mjs      # remake the admin's example pictures (needs Playwright)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the parts fit together and what to keep in mind.

## Principles

- **Series first.** Photographers think in series and pictures, not in fields and files.
- **Your files, your repository.** Plain Markdown, JSON and JPEG, with full history in git.
- **Private by default.** No trackers, no third-party fonts on the site, location data removed on upload.
- **Calm.** The photos are the design; the site stays out of their way.

## Roadmap

- Image storage outside git for very large portfolios.
- More layouts; a page for news or exhibitions; print enquiries.
- Optionally, "log in with GitHub" next to the password and e-mail login.

Done: own login by password or e-mail link and a pages editor (0.2); everything set up in the admin, and
the admin on Netlify (0.3); your own server with one `docker compose up`, a builder and live build status, and an
update button for copies (0.4).

## Credits

The demo photos are generated abstract images, free to use.

Built with [Eleventy](https://www.11ty.dev), [Astro](https://astro.build), [markdown-it](https://github.com/markdown-it/markdown-it),
[Nodemailer](https://nodemailer.com) and [sharp](https://sharp.pixelplumbing.com). Typefaces from [Fontsource](https://fontsource.org).

## License

[MIT](LICENSE)
