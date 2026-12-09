# Setting up Lichtval

This guide takes you from nothing to a live site with an admin. You need a GitHub account. The people who edit
need no GitHub account.

- [1. Choose where it runs](#1-choose-where-it-runs)
- [2. On your own server, with Docker](#2-on-your-own-server-with-docker)
- [3. Site on GitHub Pages, admin on Netlify](#3-site-on-github-pages-admin-on-netlify)
- [4. Everything on Netlify](#4-everything-on-netlify)
- [5. The token for the admin](#5-the-token-for-the-admin)
- [6. The first login](#6-the-first-login)
- [7. Logging in by e-mail](#7-logging-in-by-e-mail)
- [All settings](#all-settings)
- [Updating Lichtval](#updating-lichtval)
- [Try it on your computer](#try-it-on-your-computer)
- [Troubleshooting](#troubleshooting)

## 1. Choose where it runs

Lichtval has two parts. **The site** is plain files, rebuilt after every change. **The admin** is a small program
that saves your changes as commits in your GitHub repository; it needs somewhere to run, so it cannot live on
GitHub Pages. Your photos and texts are always files in your repository, so you can move later.

| | Site | Admin | Costs | Good for |
|---|---|---|---|---|
| [Your own server](#2-on-your-own-server-with-docker) | Docker | Docker, at `/admin` | Your server | Independence: any machine, no other services, any number of saves |
| [Pages + Netlify](#3-site-on-github-pages-admin-on-netlify) | GitHub Pages | Netlify | Free, any number of saves | No server of your own, without paying |
| [Everything on Netlify](#4-everything-on-netlify) | Netlify | Netlify, at `/admin` | Free for about 20 saves a month | Trying it out quickly |

**Your own server** needs nothing but Docker: a VPS, a home server or NAS, or a platform such as
[Coolify](https://coolify.io). The site, the admin and a builder run side by side; the builder rebuilds the site
after every save, so GitHub is only where your files are kept.

**Why "about 20 saves" on Netlify?** Netlify's free plan has 300 credits a month, and every new version of the site
costs 15. Every save in the admin is a new version. Netlify's prices change from time to time: check
[netlify.com/pricing](https://www.netlify.com/pricing/). With GitHub Pages building the site (route 3) there is no
such limit.

## 2. On your own server, with Docker

Three small containers behind one address:

- **web** serves the site (nginx: compressed, security headers, photos cached for a year) and passes `/admin` on to
  the admin;
- **admin** is the admin;
- **builder** fetches your repository after every save, builds the site and switches to the new version in one
  step. A build that fails never goes online: the previous version stays.

Steps:

1. **Copy Lichtval**: on [github.com/nwesterlaken/lichtval](https://github.com/nwesterlaken/lichtval), choose
   **Use this template → Create a new repository** (or **Fork**, if there is no such button). Private works too.
2. **Make a token**: see [5. The token for the admin](#5-the-token-for-the-admin).
3. **Start it**, on Coolify or on any machine with Docker (below).
4. Open `https://<your-domain>/admin` and log in. The [first login](#6-the-first-login) asks your name and language.

**On Coolify**:

1. **New resource →** your repository (through Coolify's GitHub App, or as a public repository) **→ build pack
   Docker Compose**, compose file `/compose.yaml`.
2. **Environment Variables**: Coolify lists the ones from `compose.yaml`. Fill in at least these four. With
   **Developer view** you can paste them as lines, like a `.env` file. They are needed when Lichtval runs, not
   while it is built, so leave **Available at Buildtime** off. Each setting should appear only once: remove an
   empty duplicate, or it may overwrite yours. The README explains every setting
   ([the settings for your own server](../README.md#the-settings-for-your-own-server)).

   | Key | Value |
   |---|---|
   | `GITHUB_TOKEN` | The token from step 2 (mark it secret) |
   | `GITHUB_REPO` | Your repository as `owner/name`, e.g. `anna/portfolio` |
   | `ADMIN_PASSWORD` | A password for the admin, at least 12 characters (mark it secret) |
   | `SITE_URL` | The site's address, e.g. `https://www.example.com` |

3. **Domains**: give only the **web** service your domain, e.g. `https://www.example.com` (it listens on port 80).
   The admin and the builder need no domain: the admin is at `/admin` on the same address.
4. Under **Advanced**, turn off **Auto Deploy**: the builder already takes care of every save, and a new deploy
   only matters when Lichtval itself is updated.
5. **Deploy**. The first build of the site takes a minute or two; until then the site says it is being built.

On Coolify no port on the server is taken: Coolify's proxy brings your domain to the web service. (Copies of
Lichtval from before 7 December 2026 opened port 8080 there too; [update](#updating-lichtval) if a deploy says
"port is already allocated".)

**On any machine with Docker**:

```sh
git clone https://github.com/<you>/<repository>.git portfolio
cd portfolio
cp .env.example .env      # fill in the token, repository, password and address
docker compose up -d
```

The site is on port 8080 (`PORT` in `.env` changes it), the admin at `/admin`. For HTTPS, put it behind the reverse
proxy you already use (Caddy, Traefik, nginx) and point your domain at port 8080. Caddy and Traefik need nothing
more; in nginx, add `proxy_set_header Host $host;`, so the admin knows its own address.

**After a save**, the admin's menu shows "Updating the site…" and then "The site is up to date", usually within
half a minute; photos already built are reused. If the build fails, for example because a photo is missing, the
menu says why and the previous version stays online. Changes made elsewhere, such as an edit on GitHub, are picked
up within five minutes.

**Backups**: everything that matters is in your GitHub repository. The Docker volume `site` holds only builds and a
photo cache, which the builder makes again by itself.

## 3. Site on GitHub Pages, admin on Netlify

1. **Copy Lichtval** as in step 1 of [your own server](#2-on-your-own-server-with-docker). Keep the repository
   **public**: GitHub Pages is free only for public repositories. Your photos are public on the site anyway.
2. **Turn on GitHub Pages**: in your repository, **Settings → Pages → Source: GitHub Actions**. Then **Settings →
   Secrets and variables → Actions → Variables**: add `DEPLOY_PAGES` with the value `true`. Run the **GitHub
   Pages** workflow once under **Actions**, or wait for the next save.
3. **Make a token**: see [5. The token for the admin](#5-the-token-for-the-admin).
4. **Put the admin on Netlify**: on [app.netlify.com](https://app.netlify.com), **Add new project → Import an
   existing project**, choose GitHub and your repository, and keep the build settings Netlify reads from
   `netlify.toml`. Before deploying, add these environment variables:

   | Key | Value |
   |---|---|
   | `ADMIN_ONLY` | `true`: Netlify builds only the admin, and skips builds when only your content changed |
   | `GITHUB_TOKEN` | The token from step 3 |
   | `ADMIN_PASSWORD` | A password for the admin, at least 12 characters |

5. Open `https://<your-project>.netlify.app/admin` and log in. At the [first login](#6-the-first-login), fill in
   the site's address (`https://<your-name>.github.io/<repository>`, or your own domain).

With `ADMIN_ONLY`, a save in the admin starts a build on GitHub (the site) but not on Netlify (the admin reads
your content from GitHub directly), so Netlify's credits are only used when Lichtval itself is updated. A save is
online after one or two minutes; GitHub's **Actions** tab shows how the build went.

## 4. Everything on Netlify

1. **Copy Lichtval to your GitHub and Netlify** with this button:

   [![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/nwesterlaken/lichtval)

   Netlify asks you to connect GitHub and to name the new repository, then builds the demo site. It finds the
   repository and the address by itself.
2. **Make a token** for the admin: see [5. The token for the admin](#5-the-token-for-the-admin).
3. **Add two settings in Netlify**: open your project, **Project configuration → Environment variables**, and
   add:

   | Key | Value |
   |---|---|
   | `GITHUB_TOKEN` | The token from step 2 |
   | `ADMIN_PASSWORD` | A password for the admin, at least 12 characters |

4. **Start a new deploy** (**Deploys → Trigger deploy**), so the admin sees the settings.
5. Open `https://<your-project>.netlify.app/admin` and log in. The [first login](#6-the-first-login) asks your name
   and language.

Your own domain: add it in Netlify under **Domain management**. The site and the admin move with it
(`https://www.example.com/admin`). When the free credits run low, move the site to GitHub Pages
([route 3](#3-site-on-github-pages-admin-on-netlify)) or to your own server ([route 2](#2-on-your-own-server-with-docker)).

## 5. The token for the admin

The admin saves with one GitHub token that only you make. On GitHub:
[**Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**](https://github.com/settings/personal-access-tokens/new).

| Field | Value |
|---|---|
| Token name | Anything, e.g. "Portfolio admin" |
| Expiration | Up to a year, or no expiration if you prefer not to renew it. Put a reminder in your calendar. |
| Repository access | **Only select repositories** → your site repository, nothing else |
| Permissions | **Repository permissions → Contents: Read and write**. Metadata (read) is added automatically. |

Copy the token (it starts with `github_pat_`). GitHub shows it once.

> **What can the token do?** Read and write the files of your site repository, and nothing else: not your other
> repositories, not your account. Keep it in your host's settings only, never in the repository.

If a setting is missing, the admin's login page says which one, and how to add it.

## 6. The first login

A fresh copy opens with a welcome screen:

- **Your name**, shown at the top of every page.
- **The language** of the site and the admin: English or Dutch.
- **The site's address**. On Netlify it is found by itself, on your own server it comes from `SITE_URL`; on GitHub
  Pages, fill it in. It is used for links in search engines and when someone shares a page.
- **Remove the example series and texts**, so you start with an empty portfolio.

One click saves it all. You can change everything later under **Settings**.

## 7. Logging in by e-mail

With a password, everyone who knows it can edit, and commits are made in the name of the token's owner. To give
each editor their own login, and their name on every commit, send login links by e-mail. You need an SMTP account
to send mail, for example from your mail provider or a service such as Postmark, Resend or Mailgun.

| Key | Example |
|---|---|
| `SMTP_URL` | `smtps://user:password@smtp.example.com:465` |
| `MAIL_FROM` | `Portfolio <admin@example.com>` (optional; an address your SMTP account may send from) |
| `EDITORS` | `Anna Jansen <anna@example.com>, sam@example.com` (separated by commas) |
| `ADMIN_URL` | `https://admin.example.com`, the admin's address. Not needed on Netlify, nor on your own server when `SITE_URL` is set. |

An editor enters their address, receives a link that works once for 15 minutes, and stays logged in for 30 days.
Take someone out of `EDITORS` and restart (or redeploy) the admin, and their login stops working. You can set a
password and e-mail together; the login page then offers both. To try it without SMTP, set `SMTP_URL=log`: the
link is printed in the admin's log.

## All settings

These are set where Lichtval runs (the `.env` file next to `compose.yaml`, Coolify's or Netlify's environment
variables), never in the repository. Afterwards, restart: `docker compose up -d`, or a new deploy on Coolify or
Netlify.

| Key | Needed | Meaning |
|---|---|---|
| `GITHUB_TOKEN` | always | The token from [step 5](#5-the-token-for-the-admin). |
| `GITHUB_REPO` | not on Netlify | The site repository as `owner/name`. Netlify passes it to the build. |
| `GITHUB_BRANCH` | no | The branch to save to and build. Default: `main`, or on Netlify the branch it builds. |
| `ADMIN_PASSWORD` | one login method | At least 12 characters. Shorter passwords are ignored. |
| `SMTP_URL`, `EDITORS`, `ADMIN_URL` | one login method | See [7. Logging in by e-mail](#7-logging-in-by-e-mail). |
| `MAIL_FROM` | no | Sender of the login mails. |
| `SESSION_SECRET` | no | Signs the login cookies. Without it a key is derived from the token, so a new token logs everyone out. |
| `SITE_URL` | own server | The site's address. Also used for the admin's address in login mails. |
| `PORT` | no | Own server: the port on the machine. Default `8080`. |
| `POLL_MINUTES` | no | Own server: how often the builder looks for changes made outside the admin. Default `5`; `0` turns it off. |
| `BUILD_SECRET` | no | Own server: the key between admin and builder. Without it one is derived from the token. |
| `BUILD_HOOK_URL`, `BUILD_HOOK_TOKEN` | no | Another host that builds when it receives a POST (a deploy hook): the admin calls it after every save, with the token as `Authorization: Bearer`. |
| `ADMIN_ONLY` | no | Netlify only: `true` when the site runs elsewhere. |

The site's name, language and address are not here: they are settings in the admin, stored in
`content/_data/settings.json`. An address set there wins over `SITE_URL`.

## Updating Lichtval

Your photos and texts live in `content/`; everything else is Lichtval. Read the [changelog](../CHANGELOG.md) first:
it says when something needs your attention.

A copy made with **Use this template** is not linked to Lichtval: GitHub copies the files once, and that is it.
So Lichtval brings its own update button:

1. In your repository: **Actions → Update Lichtval → Run workflow**. (The first time, GitHub may ask you to
   allow workflows in this repository.)
2. It takes everything from the newest Lichtval except `content/`, and makes one commit "Update Lichtval to
   0.x.y" on your branch. When nothing changed, it says so and does nothing.
3. Then:
   - **Coolify**: **Redeploy**, so the admin, the builder and the web server get the new version.
   - **Your own server without Coolify**: `git pull` and `docker compose up -d --build`.
   - **Netlify and GitHub Pages** update by themselves.

The workflow cannot change workflows (GitHub does not allow that), so changes in `.github/` are shown as a warning,
to copy by hand if you want them.

**A copy from before this button existed** (before 7 December 2026) does not have it yet. Add it once: in your
repository **Add file → Create new file**, name it `.github/workflows/update-lichtval.yml`, paste the contents of
[that file in Lichtval](https://github.com/nwesterlaken/lichtval/blob/main/.github/workflows/update-lichtval.yml),
and **Commit changes**. Then run it as above.

**A fork** can also use **Sync fork** on the repository's page.

## Try it on your computer

With [Node.js](https://nodejs.org) 22 or newer:

```sh
npm install
npm start             # the site on http://localhost:8080, rebuilt when files change
```

In a second terminal:

```sh
cd admin
npm install
npm run dev           # the admin on http://localhost:4321
```

`npm run dev` starts the admin in **local mode**: it reads and writes the files on your computer and needs no login
or token. Changes appear in the running site within seconds. Commit and push them yourself when you are happy.

## Troubleshooting

| What you see | What to do |
|---|---|
| "The admin is not set up yet" on the login page | Add the settings it names. On Netlify, start a new deploy afterwards. |
| "GitHub refused the admin's token" | The token has expired or was deleted. Make a new one ([step 5](#5-the-token-for-the-admin)) and replace `GITHUB_TOKEN`. |
| "The site repository was not found" | The token was made for another repository, or `GITHUB_REPO` is wrong. |
| "The admin's token may not change this site" | Give the token **Contents: Read and write** (GitHub → the token → Edit). |
| No login mail arrives | Look in the spam folder and in the admin's log. Check `SMTP_URL`, and that `MAIL_FROM` is an address your SMTP account may send from. Only addresses in `EDITORS` get a mail. |
| "This link has expired or was already used" | Links work once, for 15 minutes. Ask for a new one. |
| A save does not show on the site | Your own server: the admin's menu says whether the site is being updated, and why a build failed. GitHub Pages and Netlify take one or two minutes; their build log is under **Actions** on GitHub or **Deploys** on Netlify. A build stops when it finds a broken link or a missing photo; the previous version stays online. |
| "The site is being built" (own server) | The first build after starting takes a minute or two, longer with many photos. If it stays, look at `docker compose logs builder`. |
| "The builder does not answer" in the admin | Saving still works, but the site is not rebuilt. Check `docker compose ps`, and start it again with `docker compose up -d`. |
| "502 Bad Gateway" at `/admin`, while the site works | The admin is not running, or not where the web server looks. Remove a `PORT` variable you added on Coolify (it is not needed there) and redeploy. Still there? The admin's log, on Coolify under the **admin** service, says why. |
| The site gives 503 while Coolify deploys | Coolify stops the old containers before it starts the new ones, so the site is away for a minute. Saves in the admin do not cause this: only deploys, which is why **Auto Deploy** is best off. |
| "port is already allocated" when deploying on Coolify | Your copy is from before 7 December 2026: [update it](#updating-lichtval) and redeploy. |
| "Request from another website refused" when logging in | A reverse proxy in front of Lichtval changes the address. In nginx, add `proxy_set_header Host $host;`. |
| Netlify stopped building | The month's credits are used up. Wait for the next month, take a bigger plan, or move the site to GitHub Pages ([route 3](#3-site-on-github-pages-admin-on-netlify)). |
| Photos from the camera do not upload | Very old browsers cannot read HEIC. Export as JPEG and try again. |
