import {
  loadConfig, saveApps, validateApps, normalTabs, appOf, modeOf, pageKey, normalize, hostOf, isWeb, nameForHost, nextColor,
  duplicateSets, duplicatesToClose, isPaused, inSplit, COLORS, COLOR_HEX, MODES, LAST_SWITCH_KEY,
} from './common.js';
import { t, applyI18n } from './i18n.js';

const $ = (id) => document.getElementById(id);
const FLAGS = ['dedupeAll', 'thisWindow', 'homeReuse', 'groupApps', 'collapseOthers', 'showBadge'];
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
  // How its pages are matched: 'site' is saved as `single` (as before 1.2), the default is not saved at all.
  const mode = modeOf(app);
  if (mode === 'site') out.single = true;
  else if (mode !== 'url') out.match = mode;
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
  // When a new tab for one of the app's pages is sent back to a tab the app already has.
  const mode = document.createElement('select');
  mode.className = 'f-mode';
  mode.title = t('modeHint');
  mode.setAttribute('aria-label', t('colMode'));
  for (const m of MODES) {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = t('mode_' + m);
    mode.append(o);
  }
  mode.value = modeOf(app);
  mode.addEventListener('change', () => saveNow());

  const name = field('f-name', app.name, 'colName');
  row.append(
    handle,
    name,
    labelled('hosts', field('f-hosts', (app.hosts || []).join(', '), 'colHosts', 'hostsPlaceholder'), 'colHosts'),
    labelled('home', field('f-home', app.home, 'colHome', 'homePlaceholder'), 'colHome'),
    colorCell,
    labelled('mode', mode, 'colMode'),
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
  const mode = row.querySelector('.f-mode').value;
  if (mode === 'site') app.single = true;
  else if (mode !== 'url') app.match = mode;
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
  row.querySelector('.f-mode').value = modeOf(app);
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
      if (f === 'showBadge') renderPin();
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
    renderPin();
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
let shownSites = null;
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
  // The same sites as before: leave the buttons alone, one of them may be under the pointer.
  const now = JSON.stringify(top.map((s) => [s.host, s.n]));
  if (now === shownSites) return;
  shownSites = now;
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

// ----- the icon in the toolbar -----
// Chrome keeps a new extension's icon in the puzzle menu. There the number and the mark for a switch cannot
// be seen, so the page says how to pin it for as long as it is not pinned.
let pinWasOff = false;
let pinTimer;
async function renderPin() {
  let pinned = true;
  try {
    pinned = (await chrome.action.getUserSettings()).isOnToolbar !== false;
  } catch {
    // not known in this browser: say nothing
  }
  if (!pinned) pinWasOff = true;
  // Said in one place: in the intro while that is showing, otherwise under the rule about the icon, and there
  // only while the number is switched on (that is what cannot be seen).
  $('pinNote').hidden = pinned || (touring && !$('welcome').hidden) || !$('showBadge').checked;
  // In the tour the step stays once it was shown, ticked when it is done.
  $('stepPin').hidden = !pinWasOff;
  $('stepPin').classList.toggle('done', pinned);
  // The mark for a switch is promised only while the number on the icon is switched on (it is drawn in its place).
  $('pinText').textContent = pinned ? t('pinDone') : t($('showBadge').checked ? 'pinBody' : 'pinBodyPlain');
  // Chrome tells of the change from version 130; before that, look again every two seconds while this page is in view.
  clearTimeout(pinTimer);
  if (!chrome.action.onUserSettingsChanged && document.visibilityState === 'visible') pinTimer = setTimeout(renderPin, 2000);
}
chrome.action.onUserSettingsChanged?.addListener(renderPin);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  renderPin();
  renderSuggestions(); // sites opened while this page was out of view
});

// ----- first run -----
// Opened once by the background worker right after install, with ?welcome=1 (and from the link in the footer).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const touring = new URLSearchParams(location.search).has('welcome');
let dupesClosed = 0; // closed from this card: the step then says so instead of going away
let shownDupes = []; // the duplicates as the card last counted them: its button closes these and nothing that came later

async function renderWelcome() {
  if (!touring || $('welcome').hidden) return;
  const [{ apps, settings }, tabs] = await Promise.all([loadConfig(), normalTabs()]);
  const sets = duplicateSets(tabs, apps, settings);
  const closing = duplicatesToClose(tabs, apps, settings);
  const ids = new Set(closing.map((x) => x.id));
  shownDupes = closing.map((x) => ({ id: x.id, url: x.url }));
  $('welcomeNow').textContent = closing.length ? t('welcomeNowDupes', tabs.length, closing.length) : t('welcomeNow', tabs.length);
  $('stepDupes').hidden = !closing.length && !dupesClosed;
  $('stepDupes').classList.toggle('done', !closing.length && dupesClosed > 0);
  $('dupesText').textContent = closing.length ? t('dupesBody', closing.length) : t('dupesDone', dupesClosed);
  $('dupesBtn').hidden = !closing.length;
  $('dupesBtn').textContent = t('closeN', closing.length);
  $('dupesWhich').hidden = !closing.length;
  $('stepAdd').classList.toggle('done', apps.length > 0);
  // Which pages they are: the title of each, and how many of its tabs would close. The numbers add up to the
  // one on the button.
  const list = $('dupesList');
  list.textContent = '';
  const rows = sets.map((set) => [set[0], set.filter((x) => ids.has(x.id)).length]).filter(([, n]) => n > 0);
  for (const [tab, n] of rows.slice(0, 8)) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = tab.title || tab.url;
    name.title = tab.url;
    const count = document.createElement('span');
    count.className = 'n';
    count.textContent = t('dupesClose', n);
    li.append(name, count);
    list.append(li);
  }
  if (rows.length > 8) {
    const li = document.createElement('li');
    li.className = 'rest';
    li.textContent = t('dupesMore', rows.length - 8);
    list.append(li);
  }
}

// The duplicates that are open now, closed from the card. The background worker does it, as for the menu.
async function closeDupesNow() {
  $('dupesBtn').disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'closeDupes', only: shownDupes });
    if (res?.error) throw new Error(res.error);
    dupesClosed += res.closed || 0;
    say(t('closedTabs', res.closed || 0), {
      undo: res.closed ? async () => {
        const back = await chrome.runtime.sendMessage({ type: 'undo', tabs: res.tabs, id: res.id });
        if (back?.again) return; // already brought back
        dupesClosed = Math.max(0, dupesClosed - (back?.restored || 0));
        say(back?.restored < back?.wanted ? t('restoredSome', back.restored, back.wanted - back.restored) : t('restoredMsg', back?.restored || 0));
        setTimeout(renderWelcome, 600);
      } : null,
    });
  } catch (e) {
    say(t('failedMsg'), { error: true });
  }
  $('dupesBtn').disabled = false;
  renderWelcome();
}

// Show a switch for real: a page that is open is opened again in a new tab, the background worker sends it
// back as it does every time, and then this page comes back into view and says what happened.
// Opening a page again asks its site for it once more, as Reload would. So only a page that is safe to ask for
// again is used: an extension's page in the Chrome Web Store (the one this was installed from is often still
// open), or else the front page of a site (an address that ends at the first /, with no ?query and no #place).
// It must have finished loading.
let triedAt = 0;
let trying = false;
async function tryOnce() {
  if (trying) return; // a second click while the first is still at work
  trying = true;
  $('tryBtn').disabled = true;
  try {
    await showSwitch();
  } finally {
    trying = false;
    $('tryBtn').disabled = false;
  }
}
async function showSwitch() {
  const result = (key, done = false) => {
    $('tryText').textContent = t(key);
    $('stepTry').classList.toggle('done', done);
    $('tryBtn').textContent = t(done ? 'tryAgain' : 'tryBtn');
    $('tryBtn').className = done ? 'ghost' : 'primary';
  };
  // Within ten seconds of a switch, the same page opened again is kept on purpose: showing that would look broken.
  if (Date.now() - triedAt < 10500) return result('tryWait', $('stepTry').classList.contains('done'));
  if (await isPaused()) return result('tryPaused'); // nothing would be sent back: no tab is opened to show it
  const [me, { apps, settings }, tabs] = await Promise.all([chrome.tabs.getCurrent(), loadConfig(), normalTabs()]);
  const here = (x) => (x.windowId === me.windowId ? 1 : 0);
  const store = (x) => {
    const u = new URL(x.url);
    return (u.hostname === 'chromewebstore.google.com' && u.pathname.startsWith('/detail/'))
      || (u.hostname === 'microsoftedge.microsoft.com' && u.pathname.startsWith('/addons/detail/')) ? 1 : 0;
  };
  const front = (x) => {
    const u = new URL(x.url);
    return u.pathname === '/' && !u.search && u.hash.length <= 1;
  };
  const page = tabs
    .filter((x) => x.id !== me.id && isWeb(x.url) && !x.pendingUrl && x.status === 'complete' && (store(x) || front(x))
      && pageKey(x.url, apps) && (settings.dedupeAll || appOf(x.url, apps)) && (!settings.thisWindow || here(x)))
    // The store page first, then a page in this window, then the most recently used.
    .sort((a, b) => store(b) - store(a) || here(b) - here(a) || (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  if (!page) return result('tryNoPage');
  $('tryText').textContent = t('tryRunning');
  try {
    const started = Date.now();
    const copy = await chrome.tabs.create({ url: page.url, windowId: me.windowId, index: me.index + 1 });
    triedAt = started;
    // The proof that it was sent back: the new tab is gone, and the background worker has noted a switch for this
    // address, from this window, from this moment on. (That the tab is gone would not do by itself: it may have
    // been closed by hand. Nor would the note: it could be about another tab.)
    // The worker can act only once the page has arrived in the new tab (Chrome reports a tab that is made with
    // its address no sooner), so this waits for that: until the proof is there, or the tab has shown its page for
    // a moment and is still open, or has been gone for a moment without a note; eight seconds at the most.
    const noted = async () => {
      const { [LAST_SWITCH_KEY]: note } = await chrome.storage.session.get(LAST_SWITCH_KEY);
      return note && note.at >= started && note.windowId === copy.windowId && normalize(note.url) === normalize(page.url) ? note : null;
    };
    let note = null;
    let shown = 0;
    let gone = 0;
    while (Date.now() - started < 8000) {
      const c = await chrome.tabs.get(copy.id).catch(() => null);
      if (!c) {
        gone ||= Date.now();
        if ((note = await noted())) break;
      } else if (!c.pendingUrl && isWeb(c.url)) shown ||= Date.now();
      if ((gone && Date.now() - gone > 700) || (shown && Date.now() - shown > 1500)) break;
      await sleep(120);
    }
    if (note) await sleep(1100); // long enough to see where the switch led
    // Where the user is now. If that is not where this left them (they went to another tab or window while it
    // ran), they are not pulled back here.
    const front_ = await chrome.windows.getLastFocused({ populate: true }).catch(() => null);
    const inView = front_?.tabs?.find((x) => x.active)?.id;
    const stayed = inView === undefined || [me.id, copy.id, page.id, note?.to].includes(inView);
    if (!note) {
      // Nothing sent it back (the page took too long, or the site answered with another page this time). The
      // copy is closed again, but only as this made it: still under that very address, and not pinned, playing
      // sound or put in a split view meanwhile.
      const left = await chrome.tabs.get(copy.id).catch(() => null);
      if (left && !left.pinned && !left.audible && !inSplit(left) && (left.pendingUrl || left.url) === page.url) await chrome.tabs.remove(copy.id).catch(() => {});
    }
    if (stayed) {
      await chrome.tabs.update(me.id, { active: true }).catch(() => {});
      await chrome.windows.update(me.windowId, { focused: true }).catch(() => {});
    }
    result(note ? 'tryDone' : 'tryNotSwitched', !!note);
  } catch (e) {
    result('tryNotSwitched');
  }
}

if (touring) {
  $('welcome').hidden = false;
  $('welcomeClose').addEventListener('click', () => {
    $('welcome').hidden = true;
    history.replaceState(null, '', location.pathname);
    renderPin(); // how to pin the icon is now said under its rule, if it is still not pinned
  });
  $('tryBtn').addEventListener('click', tryOnce);
  $('dupesBtn').addEventListener('click', closeDupesNow);
  // Tabs were opened or closed, here or while this page was out of view: the numbers follow.
  // So do the sites to pick from: the last step sends you there.
  let welcomeTimer;
  const welcomeSoon = () => {
    clearTimeout(welcomeTimer);
    welcomeTimer = setTimeout(() => {
      renderWelcome();
      renderSuggestions();
    }, 500);
  };
  chrome.tabs.onCreated.addListener(welcomeSoon);
  chrome.tabs.onRemoved.addListener(welcomeSoon);
  // Pinning a tab, sound, a split view, a move to another window and the rules all change what counts as a
  // duplicate to close.
  chrome.tabs.onUpdated.addListener((_id, info) => (info.url || info.pinned !== undefined || info.audible !== undefined || info.splitViewId !== undefined) && welcomeSoon());
  chrome.tabs.onAttached.addListener(welcomeSoon);
  chrome.tabs.onDetached.addListener(welcomeSoon);
  chrome.storage.onChanged.addListener((changes, area) => area === 'sync' && (changes.settings || changes.apps) && welcomeSoon());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && renderWelcome());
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
  renderPin();
  renderWelcome();
});
