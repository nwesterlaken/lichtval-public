// The site's rebuild, shown in the menu when Lichtval's own builder runs it
// (compose.yaml). After a save it follows the build until the change is
// online, and tells when it is not.

import { t } from '../lib/i18n.ts';
import { api, escapeHtml, hasBuilder } from './api.ts';

type Status = { available: boolean; state?: string; building?: boolean; error?: string | null };

export function watchBuild() {
  if (!hasBuilder()) return;
  const box = document.getElementById('site-status');
  if (!box) return;
  let timer: number | undefined;
  let afterSave = false;
  let tries = 0;

  function render(s: Status) {
    box!.hidden = false;
    if (s.building) {
      box!.className = 'site-status is-busy';
      box!.innerHTML = `<span class="dot"></span>${t('build.building')}`;
    } else if (s.state === 'ready') {
      box!.className = 'site-status is-ok';
      box!.innerHTML = `<span class="dot"></span>${t('build.ready')}`;
    } else if (s.state === 'failed' || s.state === 'unreachable') {
      const title = s.state === 'failed' ? t('build.failed') : t('build.unreachable');
      box!.className = 'site-status is-bad';
      box!.innerHTML = `<details><summary><span class="dot"></span>${title}</summary><p>${t(
        s.state === 'failed' ? 'build.failed_hint' : 'build.unreachable_hint'
      )}</p>${s.error ? `<pre>${escapeHtml(s.error)}</pre>` : ''}</details>`;
    } else {
      box!.className = 'site-status is-busy';
      box!.innerHTML = `<span class="dot"></span>${t('build.starting')}`;
    }
  }

  /** The save message on the page follows the build: "online", or "not online". */
  function settleSaveMessage(s: Status) {
    const waiting = t('common.saved_building');
    const done = s.state === 'ready' ? t('common.saved_online') : t('common.saved_failed');
    document.querySelectorAll<HTMLElement>('.status, #saved').forEach((el) => {
      if (el.textContent === waiting) {
        el.textContent = done;
        el.classList.toggle('is-ok', s.state === 'ready');
      }
    });
  }

  async function check() {
    clearTimeout(timer);
    let s: Status;
    try {
      s = await api('/api/build');
    } catch {
      timer = window.setTimeout(check, 10_000);
      return;
    }
    if (!s.available) return;
    render(s);
    // Follow a build every two seconds, for at most ten minutes.
    if ((s.building || s.state === 'starting') && tries++ < 300) {
      timer = window.setTimeout(check, 2000);
    } else if (afterSave) {
      afterSave = false;
      settleSaveMessage(s);
    }
  }

  document.addEventListener('lichtval:saved', () => {
    afterSave = true;
    tries = 0;
    render({ available: true, building: true });
    timer = window.setTimeout(check, 1000);
  });
  check();
}
