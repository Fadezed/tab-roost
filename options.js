import {
  loadConfig, saveApps, validateApps, normalTabs, appOf, hostOf, isWeb, nameForHost, nextColor,
  COLORS, COLOR_HEX,
} from './common.js';
import { t, applyI18n } from './i18n.js';

const $ = (id) => document.getElementById(id);
const FLAGS = ['dedupeAll', 'homeReuse', 'groupApps', 'showBadge'];
applyI18n();
document.title = t('optTitle');

const gripSvg = '<svg viewBox="0 0 14 14" aria-hidden="true"><circle cx="5" cy="3" r="1.2"/><circle cx="9" cy="3" r="1.2"/><circle cx="5" cy="7" r="1.2"/><circle cx="9" cy="7" r="1.2"/><circle cx="5" cy="11" r="1.2"/><circle cx="9" cy="11" r="1.2"/></svg>';

let lastSaved = '';
let statusTimer;
function say(text, isError = false) {
  const m = $('msg');
  m.textContent = text;
  m.classList.toggle('err', isError);
  clearTimeout(statusTimer);
  if (!isError) statusTimer = setTimeout(() => (m.textContent = ''), 2000);
}

function favicon(pageUrl) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', '32');
  return u.href;
}

// ----- rows -----
function addRow(app = {}, { focus = false } = {}) {
  const row = document.createElement('div');
  row.className = 'row';

  const handle = document.createElement('span');
  handle.className = 'handle';
  handle.title = t('dragHint');
  handle.tabIndex = 0;
  handle.setAttribute('role', 'button');
  handle.setAttribute('aria-label', t('dragHint'));
  // Keyboard: arrow up / down moves the row.
  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const other = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
    if (!other) return;
    if (e.key === 'ArrowUp') other.before(row);
    else other.after(row);
    handle.focus();
    scheduleSave();
  });
  const fav = document.createElement('img');
  fav.alt = '';
  fav.addEventListener('error', () => (fav.style.visibility = 'hidden'));
  fav.addEventListener('load', () => (fav.style.visibility = ''));
  const setFav = () => {
    const host = row.querySelector('.f-hosts')?.value.split(/[,，\s]+/)[0]?.replace(/^\*\./, '');
    const home = row.querySelector('.f-home')?.value.trim();
    fav.src = favicon(/^https?:\/\//.test(home || '') ? home : `https://${host || 'example.com'}/`);
  };
  handle.append(fav);
  handle.insertAdjacentHTML('beforeend', gripSvg);
  // Reorder by dragging the handle (pointer events, so it works the same with mouse, pen and touch).
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    row.classList.add('dragging');
    const move = (ev) => {
      const rows = [...$('rows').querySelectorAll('.row:not(.dragging)')];
      const after = rows.find((r) => ev.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
      if (after) {
        if (row.nextElementSibling !== after) $('rows').insertBefore(row, after);
      } else if ($('rows').lastElementChild !== row) {
        $('rows').append(row);
      }
    };
    // Listen on the window: moving the row in the page drops pointer capture on the handle.
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      row.classList.remove('dragging');
      scheduleSave();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });

  const field = (cls, value, label, placeholder) => {
    const i = document.createElement('input');
    i.type = 'text';
    i.className = cls;
    i.value = value || '';
    i.setAttribute('aria-label', t(label));
    if (placeholder) i.placeholder = t(placeholder);
    i.addEventListener('input', () => {
      i.classList.remove('bad');
      if (cls !== 'f-name') setFav();
      scheduleSave();
    });
    return i;
  };

  const colorCell = document.createElement('span');
  colorCell.className = 'color';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const select = document.createElement('select');
  select.className = 'f-color';
  select.setAttribute('aria-label', t('colColor'));
  for (const c of COLORS) {
    const o = document.createElement('option');
    o.value = c;
    o.textContent = t('color_' + c);
    select.append(o);
  }
  select.value = COLORS.includes(app.color) ? app.color : nextColor(collect());
  const paint = () => (dot.style.background = COLOR_HEX[select.value]);
  select.addEventListener('change', () => {
    paint();
    scheduleSave();
  });
  paint();
  colorCell.append(dot, select);

  const remove = document.createElement('button');
  remove.className = 'remove';
  remove.textContent = '×';
  remove.title = t('remove');
  remove.addEventListener('click', () => {
    row.remove();
    syncEmpty();
    scheduleSave();
  });

  row.addEventListener('focusout', (e) => {
    if (row.contains(e.relatedTarget)) return;
    const n = row.querySelector('.f-name');
    const h = row.querySelector('.f-hosts');
    const started = n.value.trim() || h.value.trim() || row.querySelector('.f-home').value.trim();
    n.classList.toggle('bad', !!started && !n.value.trim());
    h.classList.toggle('bad', !!started && !h.value.trim());
  });
  // One tab for all of the app's pages.
  const singleCell = document.createElement('label');
  singleCell.className = 'single';
  singleCell.title = t('singleHint');
  const single = document.createElement('input');
  single.type = 'checkbox';
  single.className = 'f-single';
  single.checked = app.single === true;
  single.setAttribute('aria-label', t('colSingle'));
  single.addEventListener('change', scheduleSave);
  const singleText = document.createElement('span');
  singleText.textContent = t('colSingle');
  singleCell.append(single, singleText);

  const name = field('f-name', app.name, 'colName');
  row.append(
    handle,
    name,
    field('f-hosts', (app.hosts || []).join(', '), 'colHosts', 'hostsPlaceholder'),
    field('f-home', app.home, 'colHome', 'homePlaceholder'),
    colorCell,
    singleCell,
    remove,
  );
  setFav();
  $('rows').append(row);
  syncEmpty();
  if (focus) name.focus();
  return row;
}

function syncEmpty() {
  $('emptyApps').hidden = $('rows').children.length > 0;
}

function collect() {
  return [...document.querySelectorAll('#rows .row')].map((row) => {
    const app = {
      name: row.querySelector('.f-name').value.trim(),
      color: row.querySelector('.f-color').value,
      hosts: row.querySelector('.f-hosts').value.split(/[,，\s]+/).map((h) => h.trim().toLowerCase()).filter(Boolean),
    };
    const home = row.querySelector('.f-home').value.trim();
    if (home) app.home = home;
    if (row.querySelector('.f-single').checked) app.single = true;
    return app;
  });
}

function fill(apps) {
  $('rows').textContent = '';
  for (const a of apps) addRow(a);
  syncEmpty();
}

// ----- save as you type -----
let saveTimer;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
}

// Returns true once the list in Chrome matches the page.
async function saveNow() {
  clearTimeout(saveTimer);
  const rows = [...document.querySelectorAll('#rows .row')];
  const apps = collect();
  // A row that is still being filled in (or emptied to be retyped) holds the save back,
  // so an app is never dropped just because its name was cleared for a moment.
  if (apps.some((a) => (a.name || a.hosts.length || a.home) && !(a.name && a.hosts.length))) return false;
  const keep = apps.filter((a) => a.name && a.hosts.length);
  const err = validateApps(keep);
  if (err) {
    const badRow = rows[apps.findIndex((a) => a.name === err[1])];
    const field = { errDupName: '.f-name', errBadHome: '.f-home' }[err[0]];
    badRow?.querySelector(field)?.classList.add('bad');
    say(t(err[0], ...err.slice(1)), true);
    return false;
  }
  $('msg').classList.contains('err') && say('');
  const json = JSON.stringify(keep);
  if (json === lastSaved) return true;
  try {
    await saveApps(keep);
  } catch (e) {
    say(t('errSave', e.message || String(e)), true);
    return false;
  }
  lastSaved = json;
  say(t('saved'));
  renderSuggestions();
  return true;
}

for (const f of FLAGS) {
  $(f).addEventListener('change', async () => {
    const settings = Object.fromEntries(FLAGS.map((k) => [k, $(k).checked]));
    try {
      await chrome.storage.sync.set({ settings });
      say(t('saved'));
    } catch (e) {
      say(t('errSave', e.message || String(e)), true);
    }
  });
}

// An app added from the toolbar while this page is open shows up here too.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !changes.apps) return;
  const incoming = changes.apps.newValue || [];
  const json = JSON.stringify(incoming);
  if (json === lastSaved) return;
  const editing = $('rows').contains(document.activeElement) || collect().some((a) => !(a.name && a.hosts.length));
  if (editing) {
    // Keep what is being typed; just add the apps that were added elsewhere since the last save
    // (an app renamed on this page is not one of them).
    const known = new Set([...JSON.parse(lastSaved || '[]'), ...collect()].map((a) => a.name));
    for (const a of incoming) if (!known.has(a.name)) addRow(a);
    scheduleSave();
  } else {
    lastSaved = json;
    fill(incoming);
  }
  renderSuggestions();
});

// ----- suggestions from open tabs -----
async function renderSuggestions() {
  const apps = collect().filter((a) => a.hosts.length);
  const counts = new Map();
  for (const tab of await normalTabs()) {
    if (!isWeb(tab.url) || appOf(tab.url, apps)) continue;
    const host = hostOf(tab.url);
    const entry = counts.get(host) || { host, n: 0, url: tab.url };
    entry.n++;
    counts.set(host, entry);
  }
  const top = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 12);
  $('suggest').hidden = top.length === 0;
  const chips = $('chips');
  chips.textContent = '';
  for (const s of top) {
    const b = document.createElement('button');
    b.className = 'chip';
    const img = document.createElement('img');
    img.alt = '';
    img.addEventListener('error', () => img.remove(), { once: true });
    img.src = favicon(s.url);
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = s.n > 1 ? String(s.n) : '';
    b.append(img, document.createTextNode(s.host), n);
    b.addEventListener('click', () => {
      let name = nameForHost(s.host);
      const names = new Set(collect().map((a) => a.name));
      while (names.has(name)) name += ' 2';
      addRow({ name, hosts: [s.host], home: new URL(s.url).origin + '/' });
      saveNow();
    });
    chips.append(b);
  }
}

// ----- import / export -----
$('addApp').addEventListener('click', () => addRow({}, { focus: true }));

$('export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(collect(), null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tab-roost-apps.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  let list;
  try {
    list = JSON.parse(await file.text());
  } catch (e) {
    return say(t('badFile', e.message), true);
  }
  const err = validateApps(list);
  if (err) return say(t('badFile', t(err[0], ...err.slice(1))), true);
  fill(list);
  if (await saveNow()) say(t('imported', list.length));
});

// ----- shortcuts -----
async function renderShortcuts() {
  const cmds = await chrome.commands.getAll();
  const label = { _execute_action: 'shortcutOpen', 'tidy-all': 'shortcutTidy' };
  const dl = $('keys');
  dl.textContent = '';
  for (const c of cmds) {
    if (!label[c.name]) continue;
    const dt = document.createElement('dt');
    const kbd = document.createElement('kbd');
    kbd.textContent = c.shortcut || t('notSet');
    dt.append(kbd);
    const dd = document.createElement('dd');
    dd.textContent = t(label[c.name]);
    dl.append(dt, dd);
  }
}
$('shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

// ----- start -----
loadConfig().then(({ apps, settings }) => {
  lastSaved = JSON.stringify(apps);
  fill(apps);
  for (const f of FLAGS) $(f).checked = !!settings[f];
  renderSuggestions();
  renderShortcuts();
});
