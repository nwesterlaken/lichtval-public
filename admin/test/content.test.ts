import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import {
  deletePage,
  demoSeries,
  finishWelcome,
  hasDemo,
  validateWelcome,
  deleteSeries,
  listPages,
  readPage,
  savePage,
  validatePageInput,
  readSeries,
  readSettings,
  saveOrder,
  saveSeries,
  saveSettings,
  seriesInOrder,
  validateSeriesInput,
  validateSettings,
  type SaveSeriesInput,
} from '../src/lib/content.ts';
import { AdminError } from '../src/lib/errors.ts';
import { GitHubStore } from '../src/lib/github-store.ts';
import { LocalStore } from '../src/lib/local-store.ts';
import { seriesSlug, slugify } from '../src/lib/slug.ts';
import { MockGitHub, TOKEN } from './mock-github.ts';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const REPO = { owner: 'owner', name: 'site', branch: 'main' };

const md = (front: string) => `---\n${front}\n---\n`;
const SEED = {
  'content/series/harbour-2024.md': md(
    [
      "year: '2024'",
      'title: Harbour',
      'photos:',
      '  - image: /images/harbour-2024/a.jpg',
      '    filename: a.jpg',
      '  - image: /images/harbour-2024/b.jpg',
      '    caption: Boats',
      'layout_style: default',
      'custom_field: kept',
    ].join('\n')
  ),
  'content/series/shadows-2023.md': md("year: '2023'\ntitle: Shadows\ndraft: true\nphotos:\n  - image: /images/shadows-2023/s.jpg"),
  'content/series/new-2025.md': md("year: '2025'\ntitle: New\nphotos: []"),
  'content/series/series.11tydata.mjs': 'export default {};\n',
  'content/images/harbour-2024/a.jpg': JPEG,
  'content/images/harbour-2024/b.jpg': JPEG,
  'content/images/shadows-2023/s.jpg': JPEG,
  'content/_data/order.json': JSON.stringify({ series: ['harbour-2024', 'shadows-2023', 'gone-2020'] }),
  'content/_data/settings.json': JSON.stringify({ site_title: 'Site', theme: 'dark', logo: '/images/logo.png' }),
};

const input = (over: Partial<SaveSeriesInput>): SaveSeriesInput => ({
  slug: null,
  title: 'Test',
  year: '2026',
  draft: false,
  description: '',
  layout: 'default',
  cover: null,
  photos: [],
  ...over,
});

let github: MockGitHub;
let store: GitHubStore;

beforeEach(async () => {
  github = await new MockGitHub(SEED).start();
  store = new GitHubStore(TOKEN, REPO, github.url);
});
afterEach(() => github.stop());

const rejects = (promise: Promise<unknown>, status: number) =>
  assert.rejects(promise, (err) => err instanceof AdminError && err.status === status);

describe('slugs', () => {
  test('a series address is title plus year, without accents', () => {
    assert.equal(seriesSlug('Rêve à Paris', '2024'), 'reve-a-paris-2024');
    assert.equal(seriesSlug('Summer 2024', '2024'), 'summer-2024');
    assert.equal(slugify('  --Hello,  World!-- '), 'hello-world');
  });
});

describe('reading', () => {
  test('series are listed in site order: unordered first, newest year first', async () => {
    const { series, chosen } = await seriesInOrder(store);
    assert.deepEqual(series.map((s) => s.slug), ['new-2025', 'harbour-2024', 'shadows-2023']);
    assert.deepEqual(chosen, ['harbour-2024', 'shadows-2023']);
    const harbour = series[1];
    assert.equal(harbour.photos, 2);
    assert.equal(harbour.coverSha, github.blob(JPEG));
    assert.equal(series[2].draft, true);
  });

  test('a series is read with its photos, captions and blobs', async () => {
    const harbour = await readSeries(store, 'harbour-2024');
    assert.equal(harbour.title, 'Harbour');
    assert.equal(harbour.cover, null);
    assert.deepEqual(
      harbour.photos.map((p) => [p.path, p.filename, p.caption]),
      [
        ['content/images/harbour-2024/a.jpg', 'a.jpg', ''],
        ['content/images/harbour-2024/b.jpg', 'b.jpg', 'Boats'],
      ]
    );
    await rejects(readSeries(store, 'missing-2000'), 404);
  });
});

describe('saving series', () => {
  test('a new series is one commit with its photos, and goes to the top of the order', async () => {
    const sha = await store.createBlob(JPEG);
    const result = await saveSeries(
      store,
      input({
        title: 'Morning light',
        year: '2025',
        draft: true,
        description: 'Early',
        cover: 1,
        photos: [
          { upload: sha, filename: 'IMG 001.JPG', caption: 'First' },
          { upload: sha, filename: 'IMG 001.JPG' },
          { upload: sha, filename: '' },
        ],
      })
    );
    assert.deepEqual(result, { slug: 'morning-light-2025', created: true });
    const files = github.files();
    const doc = files['content/series/morning-light-2025.md'];
    assert.match(doc, /title: Morning light/);
    assert.match(doc, /draft: true/);
    assert.match(doc, /cover: \/images\/morning-light-2025\/img-001-2\.jpg/);
    assert.match(doc, /image: \/images\/morning-light-2025\/img-001\.jpg\n\s+filename: IMG 001\.JPG\n\s+caption: First/);
    assert.ok(files['content/images/morning-light-2025/img-001.jpg']);
    assert.ok(files['content/images/morning-light-2025/img-001-2.jpg']);
    assert.ok(files['content/images/morning-light-2025/photo.jpg']);
    assert.deepEqual(JSON.parse(files['content/_data/order.json']).series.slice(0, 2), ['morning-light-2025', 'harbour-2024']);
    assert.equal(github.log()[0], 'Add series "Morning light"');
    assert.equal(github.log().length, 2);
  });

  test('a new series cannot take the address of an existing one', async () => {
    await rejects(saveSeries(store, input({ title: 'Harbour', year: '2024' })), 409);
  });

  test('editing reorders, removes photos from the series folder and keeps unknown fields', async () => {
    await saveSeries(
      store,
      input({
        slug: 'harbour-2024',
        title: 'Harbour',
        year: '2024',
        layout: 'pairs',
        cover: 0,
        photos: [{ path: 'content/images/harbour-2024/b.jpg', filename: 'b.jpg', caption: 'Boats at night' }],
      })
    );
    const files = github.files();
    const doc = files['content/series/harbour-2024.md'];
    assert.equal(files['content/images/harbour-2024/a.jpg'], undefined, 'removed photo is deleted');
    assert.ok(files['content/images/harbour-2024/b.jpg']);
    assert.match(doc, /cover: \/images\/harbour-2024\/b\.jpg/);
    assert.match(doc, /caption: Boats at night/);
    assert.match(doc, /layout_style: pairs/);
    assert.match(doc, /custom_field: kept/);
    assert.equal(files['content/_data/order.json'], SEED['content/_data/order.json'], 'order untouched');
  });

  test('a photo from another series cannot be slipped in', async () => {
    await rejects(
      saveSeries(store, input({ slug: 'harbour-2024', title: 'Harbour', year: '2024', photos: [{ path: 'content/images/shadows-2023/s.jpg' }] })),
      409
    );
  });

  test('when someone else saves at the same moment, the change is rebuilt on top of theirs', async () => {
    github.beforeUpdate = () => github.push('content/pages/about.md', 'Edited elsewhere');
    await saveSeries(store, input({ slug: 'harbour-2024', title: 'Harbour!', year: '2024', photos: [{ path: 'content/images/harbour-2024/a.jpg' }] }));
    const files = github.files();
    assert.equal(files['content/pages/about.md'], 'Edited elsewhere');
    assert.match(files['content/series/harbour-2024.md'], /title: Harbour!/);
    assert.deepEqual(github.log().slice(0, 2), ['Update series "Harbour!"', 'Someone else']);
  });

  test('deleting removes the series, its photos and its place in the order', async () => {
    await deleteSeries(store, 'harbour-2024');
    const files = github.files();
    assert.equal(files['content/series/harbour-2024.md'], undefined);
    assert.equal(files['content/images/harbour-2024/b.jpg'], undefined);
    assert.ok(files['content/images/shadows-2023/s.jpg']);
    assert.deepEqual(JSON.parse(files['content/_data/order.json']).series, ['shadows-2023', 'gone-2020']);
  });
});

describe('pages', () => {
  test('pages are listed menu first, and saved with unknown fields kept', async () => {
    github.push('content/pages/about.md', md('title: About\nnav_order: 1\nextra: yes') + 'Hello\n');
    github.push('content/pages/colophon.md', md('title: Colophon') + 'Small print\n');
    assert.deepEqual(
      (await listPages(store)).map((p) => [p.slug, p.nav_order]),
      [['about', 1], ['colophon', null]]
    );
    await savePage(store, validatePageInput({ slug: 'about', title: 'About me', nav_order: null, body: 'Hi\r\nthere' }));
    const about = await readPage(store, 'about');
    assert.equal(about.title, 'About me');
    assert.equal(about.nav_order, null);
    assert.equal(about.body, 'Hi\nthere\n');
    assert.match(github.files()['content/pages/about.md'], /extra: yes/);
  });

  test('a new page gets its own address, never one of a series or the site itself', async () => {
    const result = await savePage(store, validatePageInput({ slug: null, title: 'Contact & Prints', nav_order: 2, body: 'Write me' }));
    assert.deepEqual(result, { slug: 'contact-prints', created: true });
    await rejects(savePage(store, validatePageInput({ slug: null, title: 'Harbour 2024', nav_order: null, body: '' })), 409);
    await rejects(savePage(store, validatePageInput({ slug: null, title: 'Img', nav_order: null, body: '' })), 409);
    await deletePage(store, 'contact-prints');
    assert.equal(github.files()['content/pages/contact-prints.md'], undefined);
  });

  test('a new series cannot take the address of a page', async () => {
    github.push('content/pages/summer-2026.md', md('title: Summer 2026'));
    await rejects(saveSeries(store, input({ title: 'Summer' })), 409);
  });

  test('page input is checked', () => {
    assert.throws(() => validatePageInput({ slug: null, title: 'A', nav_order: -1, body: '' }), AdminError);
    assert.throws(() => validatePageInput({ slug: null, title: 'A', nav_order: null, body: 'x'.repeat(100_001) }), AdminError);
    assert.throws(() => validatePageInput({ slug: '../x', title: 'A', nav_order: null, body: '' }), AdminError);
  });
});

describe('order and settings', () => {
  test('the order must list exactly the series that exist', async () => {
    await rejects(saveOrder(store, ['harbour-2024', 'shadows-2023']), 409);
    await saveOrder(store, ['shadows-2023', 'new-2025', 'harbour-2024']);
    assert.deepEqual(JSON.parse(github.files()['content/_data/order.json']).series, ['shadows-2023', 'new-2025', 'harbour-2024']);
  });

  test('settings are validated, and keys the admin does not edit are kept', async () => {
    const current = await readSettings(store);
    assert.equal(current.theme, 'dark');
    assert.equal(current.home_layout, 'archive', 'missing choice falls back to the first option');
    await saveSettings(store, validateSettings({ ...current, typography: 'editorial', social: { email: 'a@b.c', instagram: '' } }));
    const saved = JSON.parse(github.files()['content/_data/settings.json']);
    assert.equal(saved.typography, 'editorial');
    assert.equal(saved.logo, '/images/logo.png');
    assert.throws(() => validateSettings({ ...current, theme: 'purple' }), AdminError);
    assert.throws(() => validateSettings({ ...current, social: { instagram: 'javascript:alert(1)' } }), AdminError);
  });

  test('language and address are settings too', async () => {
    const current = await readSettings(store);
    assert.equal(current.language, 'en', 'English when not set');
    assert.equal(current.site_url, '');
    await saveSettings(store, validateSettings({ ...current, language: 'nl', site_url: 'https://www.example.com/' }));
    const saved = JSON.parse(github.files()['content/_data/settings.json']);
    assert.equal(saved.language, 'nl');
    assert.equal(saved.site_url, 'https://www.example.com', 'without the slash at the end');
    assert.equal(validateSettings({ ...current, site_url: 'https://name.github.io/repo/' }).site_url, 'https://name.github.io/repo');
    assert.equal(validateSettings({ ...current, site_url: '' }).site_url, '');
    for (const bad of ['javascript:alert(1)', 'www.example.com', 'https://example.com/?x=1', 'ftp://example.com']) {
      assert.throws(() => validateSettings({ ...current, site_url: bad }), AdminError, bad);
    }
    assert.throws(() => validateSettings({ ...current, language: 'de' }), AdminError);
  });
});

describe('welcome', () => {
  test('sets name, language and address, removes the examples, and is shown once', async () => {
    assert.ok(demoSeries.includes('harbour-2024'), 'the seed uses two of the example series');
    assert.equal(await hasDemo(store), true);
    await finishWelcome(store, validateWelcome({ site_title: 'Ries Westerlaken', language: 'nl', site_url: '', remove_demo: true }));
    const files = github.files();
    const settings = JSON.parse(files['content/_data/settings.json']);
    assert.equal(settings.site_title, 'Ries Westerlaken');
    assert.equal(settings.footer_text, 'Ries Westerlaken');
    assert.equal(settings.language, 'nl');
    assert.equal(settings.welcome, undefined);
    assert.equal(settings.logo, '/images/logo.png', 'other keys are kept');
    assert.equal(files['content/series/harbour-2024.md'], undefined);
    assert.equal(files['content/images/harbour-2024/a.jpg'], undefined);
    assert.ok(files['content/series/new-2025.md'], 'own series stay');
    assert.deepEqual(JSON.parse(files['content/_data/order.json']).series, ['gone-2020']);
    assert.match(files['content/pages/about.md'], /title: Over mij/);
    assert.equal(github.commits.size, 2, 'one commit after the initial one');
    assert.equal(await hasDemo(store), false);
  });

  test('can keep the examples', async () => {
    await finishWelcome(store, validateWelcome({ site_title: 'Me', language: 'en', site_url: 'https://me.example', remove_demo: false }));
    assert.ok(github.files()['content/series/harbour-2024.md']);
    assert.equal(JSON.parse(github.files()['content/_data/settings.json']).site_url, 'https://me.example');
  });

  test('needs a name and a known language', () => {
    assert.throws(() => validateWelcome({ site_title: ' ', language: 'en' }), AdminError);
    assert.throws(() => validateWelcome({ site_title: 'Me', language: 'fr' }), AdminError);
  });
});

describe('access', () => {
  test('a refused token and a token without write access are reported as setup problems', async () => {
    await rejects(new GitHubStore('wrong', REPO, github.url).assertCanWrite(), 502);
    github.canPush = false;
    await rejects(store.assertCanWrite(), 403);
  });

  test('commits name the editor as their author', async () => {
    const ries = new GitHubStore(TOKEN, REPO, github.url, { name: 'Ries', email: 'ries@example.com' });
    await saveOrder(ries, ['shadows-2023', 'new-2025', 'harbour-2024']);
    assert.deepEqual(
      { name: github.last().author?.name, email: github.last().author?.email },
      { name: 'Ries', email: 'ries@example.com' }
    );
  });
});

describe('input checks', () => {
  const valid = { slug: null, title: 'A', year: '2024', photos: [] };
  test('accepts a plain request and fills in defaults', () => {
    const out = validateSeriesInput(valid);
    assert.equal(out.layout, 'default');
    assert.equal(out.draft, false);
  });
  for (const [name, body] of Object.entries({
    'a slug with a path in it': { ...valid, slug: '../x' },
    'a year that is not a year': { ...valid, year: '24' },
    'an empty title': { ...valid, title: ' ' },
    'an unknown layout': { ...valid, layout: 'carousel' },
    'a photo with both a path and an upload': { ...valid, photos: [{ path: 'a', upload: 'b'.repeat(40) }] },
    'an upload that is not a blob sha': { ...valid, photos: [{ upload: 'nope' }] },
    'a cover outside the photos': { ...valid, cover: 3 },
    'a caption that is too long': { ...valid, photos: [{ upload: 'a'.repeat(40), caption: 'x'.repeat(201) }] },
  })) {
    test(`refuses ${name}`, () => assert.throws(() => validateSeriesInput(body), AdminError));
  }
});

describe('local mode', () => {
  let root: string;
  before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'lichtval-local-'));
    for (const [file, content] of Object.entries(SEED)) {
      fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), content);
    }
  });
  after(() => fs.rmSync(root, { recursive: true, force: true }));

  test('saves a new series to the files on disk', async () => {
    const local = new LocalStore(root);
    const sha = await local.createBlob(JPEG);
    await saveSeries(local, input({ title: 'Local', photos: [{ upload: sha, filename: 'x.jpg' }] }));
    assert.deepEqual(fs.readFileSync(path.join(root, 'content/images/local-2026/x.jpg')), JPEG);
    assert.match(fs.readFileSync(path.join(root, 'content/series/local-2026.md'), 'utf8'), /title: Local/);
    const again = await readSeries(local, 'local-2026');
    assert.equal(again.photos[0].sha, sha);
  });

  test('refuses to write outside content/', async () => {
    const local = new LocalStore(root);
    const snap = await local.snapshot();
    await rejects(local.commit(snap, [{ path: 'admin/evil.js', content: 'x' }], 'x'), 400);
  });
});
