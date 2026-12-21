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

// One app with its fields in a fixed order and form. Chrome's storage hands objects back with their keys
// sorted, so a list is only ever compared in this form: otherwise the page would not know its own save.
function plain(app) {
  const out = {
    name: String(app.name ?? '').trim(),
    color: app.color,
    hosts: (app.hosts || []).map((h) => String(h).trim().toLowerCase()).filter(Boolean),
  };
  if (app.home) out.home = app.home;
  if (app.single === true) out.single = true;
  return out;
}
const canon = (apps) => JSON.stringify((apps || []).map(plain));

// The list as it is in Chrome, as JSON in that form, and the same list as objects.
let lastSaved = '[]';
const savedApps = () => JSON.parse(lastSaved);

// ----- what just happened, at the bottom of the window -----
let statusTimer;
let draftShown = false; // the note about rows that are not saved yet is what the box shows
// undo: a function that puts things back; error and sticky messages stay until the next one.
function say(text, { error = false, sticky = false, undo = null } = {}) {
  clearTimeout(statusTimer);
  draftShown = false;
  const box = $('snack');
  box.hidden = !text;
  box.classList.toggle('err', error);
  $('msg').textContent = text;
  const btn = $('snackUndo');
  btn.hidden = !undo;
  btn.onclick = undo && (async () => {
    btn.hidden = true;
    await undo();
  });
  if (text && !error && !sticky) statusTimer = setTimeout(() => (box.hidden = true), undo ? 8000 : 1600);
}

function favicon(pageUrl) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', '32');
  return u.href;
}

// ----- rows -----
// saved: true when the app is in Chrome already (the row then remembers it, see saveNow).
function addRow(app = {}, { focus = false, saved = false, before = null } = {}) {
  const row = document.createElement('div');
  row.className = 'row';
  row._saved = saved ? app : null;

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
    saveNow();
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
      saveNow();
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
    i.addEventListener('change', flushSave); // the field was left: do not wait for the timer
    return i;
  };
  // In a narrow window the field's name is shown next to it; in the table the heading names the column.
  const labelled = (cls, input, label) => {
    const wrap = document.createElement('span');
    wrap.className = `fld ${cls}`;
    const name = document.createElement('span');
    name.className = 'fld-label';
    name.setAttribute('aria-hidden', 'true');
    name.textContent = t(label);
    wrap.append(name, input);
    return wrap;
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
    saveNow();
  });
  paint();
  colorCell.append(dot, select);

  const remove = document.createElement('button');
  remove.className = 'remove';
  remove.textContent = '×';
  remove.title = t('remove');
  remove.setAttribute('aria-label', t('remove'));
  remove.addEventListener('click', () => removeRow(row));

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
  single.addEventListener('change', () => saveNow());
  const singleText = document.createElement('span');
  singleText.setAttribute('aria-hidden', 'true');
  singleText.textContent = t('colSingle');
  singleCell.append(single, singleText);

  const name = field('f-name', app.name, 'colName');
  row.append(
    handle,
    name,
    labelled('hosts', field('f-hosts', (app.hosts || []).join(', '), 'colHosts', 'hostsPlaceholder'), 'colHosts'),
    labelled('home', field('f-home', app.home, 'colHome', 'homePlaceholder'), 'colHome'),
    colorCell,
    singleCell,
    remove,
  );
  setFav();
  row._refresh = () => {
    paint();
    setFav();
  };
  $('rows').insertBefore(row, before);
  syncEmpty();
  if (focus) name.focus();
  return row;
}

// Removing takes effect at once and can be undone for a few seconds.
function removeRow(row) {
  const app = row._saved || readRow(row);
  const next = row.nextElementSibling;
  row.remove();
  syncEmpty();
  // Save first, then say what happened: the offer to undo must not be replaced by "Saved."
  saveNow().then((saved) => {
    if (!saved) {
      // Another row holds the save back (its message is showing): this one stays until that is sorted out,
      // or it would vanish from the page while Chrome still has it.
      $('rows').insertBefore(row, next?.isConnected ? next : null);
      syncEmpty();
      return;
    }
    if (!app.name && !app.hosts.length) return; // an empty row: nothing to bring back
    say(t('removedMsg', app.name || app.hosts[0]), {
      undo: async () => {
        addRow(app, { before: next?.isConnected ? next : null });
        if (await saveNow()) say(t('undoneMsg'));
      },
    });
  });
}

function syncEmpty() {
  $('emptyApps').hidden = $('rows').children.length > 0;
}

function readRow(row) {
  const app = {
    name: row.querySelector('.f-name').value.trim(),
    color: row.querySelector('.f-color').value,
    hosts: row.querySelector('.f-hosts').value.split(/[,，\s]+/).map((h) => h.trim().toLowerCase()).filter(Boolean),
  };
  const home = row.querySelector('.f-home').value.trim();
  if (home) app.home = home;
  if (row.querySelector('.f-single').checked) app.single = true;
  return app;
}

// True if a row still shows the app as it was saved (whatever the order of the keys in the saved copy).
function unchanged(row) {
  if (!row._saved) return false;
  const now = readRow(row);
  const was = plain(row._saved);
  if (!COLORS.includes(was.color)) was.color = now.color; // saved without a colour: the one the row picked is no edit
  return canon([now]) === canon([was]);
}

// Show an app that changed somewhere else in the row it already has (the row stays where it is,
// with the cursor in it if it had it).
function showApp(row, app) {
  row._saved = app;
  const set = (cls, value) => {
    const i = row.querySelector(cls);
    if (i.value !== value) i.value = value;
    i.classList.remove('bad');
  };
  set('.f-name', app.name || '');
  set('.f-hosts', (app.hosts || []).join(', '));
  set('.f-home', app.home || '');
  if (COLORS.includes(app.color)) row.querySelector('.f-color').value = app.color;
  row.querySelector('.f-single').checked = app.single === true;
  row._refresh();
}

function collect() {
  return [...document.querySelectorAll('#rows .row')].map(readRow);
}

function fill(apps) {
  $('rows').textContent = '';
  for (const a of apps) addRow(a, { saved: true });
  syncEmpty();
}

// ----- save as you type -----
let saveTimer;
let savePending = false;
function scheduleSave() {
  clearTimeout(saveTimer);
  savePending = true;
  saveTimer = setTimeout(saveNow, 500);
}
// Save what is waiting for the timer, now: a field was left, or the page is going away.
function flushSave() {
  if (savePending) saveNow();
}
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSave());

// Saves every app that has a name and a host. A row that is still being filled in does not hold the
// others back: it waits as a draft, and an app whose name or host was cleared for a moment keeps the
// values it was last saved with. Returns true once the list in Chrome matches the finished rows.
async function saveNow() {
  clearTimeout(saveTimer);
  savePending = false;
  const rows = [...document.querySelectorAll('#rows .row')];
  const list = [];
  const done = []; // [row, app] for rows saved as they are now
  let drafts = 0;
  for (const row of rows) {
    const app = readRow(row);
    if (app.name && app.hosts.length) {
      list.push(app);
      done.push([row, app]);
    } else if (app.name || app.hosts.length || app.home) {
      drafts++;
      if (row._saved) list.push(row._saved);
    } else if (row._saved) {
      drafts++; // an app with every field cleared: kept until it is removed with the × button
      list.push(row._saved);
    }
  }
  // Says how many rows are waiting, if any. Returns true if it said so.
  const draftNote = () => {
    if (drafts) {
      say(t('draftMsg', drafts), { sticky: true });
      draftShown = true;
    } else if (draftShown) {
      say(''); // the row it was about has been finished or emptied
    }
    return drafts > 0;
  };
  const err = validateApps(list);
  if (err) {
    const badRow = done.find(([, a]) => a.name === err[1])?.[0];
    const field = { errDupName: '.f-name', errBadHome: '.f-home' }[err[0]];
    badRow?.querySelector(field)?.classList.add('bad');
    say(t(err[0], ...err.slice(1)), { error: true });
    return false;
  }
  if ($('snack').classList.contains('err')) say('');
  const json = canon(list);
  if (json === lastSaved) {
    draftNote();
    return true;
  }
  // Apps renamed on this page: their open tab groups take the new name.
  const pairs = done.filter(([row, a]) => row._saved && row._saved.name !== a.name).map(([row, a]) => [row._saved.name, a.name]);
  const before = lastSaved;
  lastSaved = json; // set first: Chrome reports the change back to this page, which must know it as its own
  try {
    await saveApps(list);
  } catch (e) {
    lastSaved = before;
    say(t('errSave', e.message || String(e)), { error: true });
    return false;
  }
  for (const [row, a] of done) row._saved = a;
  if (pairs.length) chrome.runtime.sendMessage({ type: 'renamed', pairs }).catch(() => {});
  if (!draftNote()) say(t('saved'));
  renderSuggestions();
  return true;
}

for (const f of FLAGS) {
  $(f).addEventListener('change', async () => {
    try {
      // Only this switch changes: the others may have been set in another window since this page loaded.
      const { settings } = await loadConfig();
      await chrome.storage.sync.set({ settings: { ...settings, [f]: $(f).checked } });
      say(t('saved'));
    } catch (e) {
      $(f).checked = !$(f).checked; // not saved: show the switch as it still is
      say(t('errSave', e.message || String(e)), { error: true });
    }
  });
}

// The list or the rules changed somewhere else (the toolbar menu, another settings window, another device):
// this page follows, so its next save does not bring back what was removed or changed there.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'sync') return;
  if (changes.settings) {
    const { settings } = await loadConfig();
    for (const f of FLAGS) $(f).checked = !!settings[f];
  }
  if (!changes.apps) return;
  const incoming = changes.apps.newValue || [];
  const json = canon(incoming);
  if (json === lastSaved) return;
  lastSaved = json;
  // Rows changed here since they were saved, and rows not saved yet, stay as they are. Every other row
  // takes what the new list says, in the new list's order; a row whose app is gone from the list goes too.
  const rows = [...$('rows').children];
  const edited = new Set(rows.filter((r) => !unchanged(r)));
  // Each app in the new list gets the row that was saved under its name. An app without one may be a row
  // here that says exactly the same and is not tied to the list yet: a row just added or renamed whose
  // save is on its way back, or the same app made in two places. Only then is the row taken as that app;
  // a row that merely has the same name stays a separate row.
  const bySaved = new Map(rows.filter((r) => r._saved).map((r) => [r._saved.name, r]));
  const slots = incoming.map((app) => bySaved.get(app.name) || null);
  const used = new Set(slots.filter(Boolean));
  incoming.forEach((app, i) => {
    if (slots[i]) return;
    const key = canon([app]);
    const row = rows.find((r) => !used.has(r) && canon([readRow(r)]) === key);
    if (!row) return;
    used.add(row);
    slots[i] = row;
    row._saved = app;
    edited.delete(row);
  });
  const next = incoming.map((app, i) => {
    const row = slots[i];
    if (!row) return addRow(app, { saved: true });
    if (edited.has(row)) row._saved = app; // what Chrome has for it now; what is typed here is saved over it next
    else showApp(row, app);
    return row;
  });
  const rest = rows.filter((r) => !next.includes(r) && edited.has(r));
  for (const r of rows) if (!next.includes(r) && !rest.includes(r)) r.remove();
  const want = [...next, ...rest];
  const have = [...$('rows').children];
  if (want.length !== have.length || want.some((r, i) => r !== have[i])) {
    // Moving a row takes the cursor out of it: put it back where it was.
    const at = document.activeElement;
    const sel = at?.matches?.('input[type=text]') ? [at.selectionStart, at.selectionEnd] : null;
    $('rows').append(...want);
    if (at && $('rows').contains(at)) {
      at.focus();
      if (sel) at.setSelectionRange(...sel);
    }
  }
  syncEmpty();
  if (want.some((r) => r._saved && !unchanged(r))) scheduleSave();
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

// The file holds the list as it is saved, so it can always be imported again.
$('export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(savedApps(), null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tab-roost-apps.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// An app in a file counts as one you have if it has the same name (whatever the capitals) or shares a host.
function alreadyHave(app, mine) {
  const name = app.name.trim().toLowerCase();
  const hosts = new Set(app.hosts.map((h) => h.trim().toLowerCase()));
  return mine.some((m) => m.name.trim().toLowerCase() === name || m.hosts.some((h) => hosts.has(String(h).trim().toLowerCase())));
}

// Chrome gets the new list first; the page changes only once that worked. Undo puts back the rows as they
// were, with rows that were not saved yet.
async function replaceList(list) {
  const apps = list.map((a) => ({ ...a, name: a.name.trim() }));
  const rows = [...$('rows').children];
  const before = lastSaved;
  lastSaved = canon(apps);
  try {
    await saveApps(apps);
  } catch (e) {
    lastSaved = before;
    return say(t('errSave', e.message || String(e)), { error: true });
  }
  fill(apps);
  renderSuggestions();
  say(before === '[]' ? t('imported', list.length) : t('importedReplaced', list.length), {
    undo: async () => {
      $('rows').replaceChildren(...rows);
      syncEmpty();
      if (await saveNow()) say(t('undoneMsg'));
    },
  });
}

$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async () => {
  const file = $('file').files[0];
  $('file').value = '';
  $('importAsk').hidden = true;
  if (!file) return;
  let list;
  try {
    list = JSON.parse(await file.text());
  } catch (e) {
    return say(t('badFile', e.message), { error: true });
  }
  const err = validateApps(list);
  if (err) return say(t('badFile', t(err[0], ...err.slice(1))), { error: true });
  if (!(await saveNow())) return; // finish what is on the page first
  const mine = savedApps();
  if (!mine.length) return replaceList(list);
  // You have a list already: adding the new ones is the safe choice, replacing has to be chosen.
  const fresh = list.filter((a) => !alreadyHave(a, mine));
  $('importText').textContent = t('importAsk', list.length, fresh.length, list.length - fresh.length);
  $('importAdd').textContent = t('importAdd', fresh.length);
  $('importAdd').hidden = !fresh.length;
  $('importAsk').hidden = false;
  $('importAdd').onclick = async () => {
    $('importAsk').hidden = true;
    const names = new Set(mine.map((a) => a.name));
    const rows = fresh.map((a) => {
      let name = a.name.trim();
      while (names.has(name)) name += ' 2';
      names.add(name);
      return addRow({ ...a, name });
    });
    if (await saveNow()) {
      say(t('importedAdded', fresh.length), {
        undo: async () => {
          for (const r of rows) r.remove();
          syncEmpty();
          if (await saveNow()) say(t('undoneMsg'));
        },
      });
    }
  };
  $('importReplace').onclick = () => {
    $('importAsk').hidden = true;
    replaceList(list);
  };
  $('importAsk').scrollIntoView({ block: 'nearest' });
  ($('importAdd').hidden ? $('importReplace') : $('importAdd')).focus();
});
$('importCancel').addEventListener('click', () => ($('importAsk').hidden = true));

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

// ----- first run, footer -----
// Opened once by the background worker right after install, with ?welcome=1.
if (new URLSearchParams(location.search).has('welcome')) {
  $('welcome').hidden = false;
  $('welcomeClose').addEventListener('click', () => {
    $('welcome').hidden = true;
    history.replaceState(null, '', location.pathname);
  });
}
$('version').textContent = `Tab Roost ${chrome.runtime.getManifest().version}`;
$('footSite').href = chrome.i18n.getUILanguage().startsWith('zh') ? 'https://www.fadezed.com/zh/tab-roost/' : 'https://www.fadezed.com/tab-roost/';

// ----- start -----
loadConfig().then(({ apps, settings }) => {
  lastSaved = canon(apps);
  fill(apps);
  for (const f of FLAGS) $(f).checked = !!settings[f];
  renderSuggestions();
  renderShortcuts();
});
