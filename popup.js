import {
  loadConfig, saveApps, normalTabs, appOf, hostOf, isWeb, nameForHost, nextColor,
  openApp, groupTab, focusTab, duplicateSets, duplicatesToClose, keepOneTargets,
  LAST_CLOSED_KEY, PAUSED_KEY,
} from './common.js';
import { t, applyI18n } from './i18n.js';

const $ = (id) => document.getElementById(id);
applyI18n();

// view: 'main' (apps, or search results while typing) or 'dupes' (which tabs a tidy-up would close).
const state = { apps: [], settings: {}, tabs: [], q: '', sel: -1, expanded: new Set(), view: 'main', pausedUntil: 0, firstRun: false };

const svgChevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>';
const PAUSE_MIN = 10;
const UNDO_MS = 60000; // how long after a tidy-up the menu still offers Undo for it
const MAX_RESULTS = 40;

// Icons come from Chrome's own favicon cache (or an inline data: icon), never from the site itself.
function faviconFor(url, tab) {
  if (tab && /^data:image\//.test(tab.favIconUrl || '')) return tab.favIconUrl;
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', url || 'https://example.com');
  u.searchParams.set('size', '32');
  return u.href;
}

// Site icon; if it cannot be loaded, the first letter of the label stands in for it.
function img(src, label = '') {
  const i = document.createElement('img');
  i.className = 'fav';
  i.alt = '';
  i.width = 16;
  i.height = 16;
  i.addEventListener('error', () => {
    const letter = el('span', 'fav letter', (label.trim()[0] || '?').toUpperCase());
    i.replaceWith(letter);
  }, { once: true });
  i.src = src;
  return i;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// A small mark after an app's name: this site is set to one tab.
function oneTabMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'one');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', t('singleBadge'));
  const title = document.createElementNS(ns, 'title');
  title.textContent = t('singleBadge');
  const box = document.createElementNS(ns, 'rect');
  for (const [k, v] of Object.entries({ x: 2.5, y: 3.5, width: 11, height: 9, rx: 2 })) box.setAttribute(k, v);
  const one = document.createElementNS(ns, 'path');
  one.setAttribute('d', 'M7 6.6 8.3 6v4');
  svg.append(title, box, one);
  return svg;
}

// Host, path, query and #fragment: in admin tools the query is often all that tells two pages apart.
function shortUrl(url) {
  try {
    const u = new URL(url);
    return u.host + (u.pathname === '/' ? '' : u.pathname) + u.search + u.hash;
  } catch {
    return url;
  }
}

// Drop the site name from a page title ("Board - TAPD" -> "Board"); it is already on the row.
function cleanTitle(title, name) {
  const t0 = (title || '').trim();
  const n = name.toLowerCase();
  const parts = t0.split(/\s+[-–—|·]\s+|-(?=[^-]*$)/).map((p) => p.trim()).filter(Boolean);
  const kept = parts.filter((p) => !p.toLowerCase().includes(n));
  if (!kept.length || kept.length === parts.length) return t0; // nothing to drop: keep the title as it is
  return kept.join(' · ');
}

function tabsOf(app) {
  return state.tabs.filter((x) => appOf(x.url, state.apps)?.name === app.name);
}

const byRecent = (a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0);

// Closing, tidying and undo run in the background worker, in the same queue as its own work.
async function ask(msg) {
  const res = await chrome.runtime.sendMessage(msg);
  if (res?.error) throw new Error(res.error);
  return res;
}

// Run a menu action; if it fails (a tab closed meanwhile, say), say so and redraw.
async function attempt(fn) {
  try {
    await fn();
  } catch (e) {
    console.warn('Tab Roost:', e);
    toast(t('failedMsg'));
    refresh();
  }
}

// ----- result of an action, with Undo -----
let toastTimer;
// urls: addresses of the tabs this action closed, for Undo; id: the note the background worker keeps about
// that action, if it keeps one. The message takes the place of "Tidy up".
function toast(text, urls = [], id = null) {
  const box = $('toast');
  box.hidden = false;
  $('tidy').hidden = true;
  box.querySelector('.toast-text').textContent = text;
  const undo = box.querySelector('.toast-undo');
  undo.hidden = !urls.length;
  undo.disabled = false;
  undo.onclick = () => attempt(async () => {
    undo.disabled = true;
    const { restored = 0, wanted = urls.length } = await ask({ type: 'undo', urls, id });
    if (restored < wanted) toast(t('restoredSome', restored, wanted - restored));
    else hideToast();
    refresh();
  });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 8000);
}
function hideToast() {
  clearTimeout(toastTimer);
  $('toast').hidden = true;
  $('tidy').hidden = false;
}

// ----- rows -----
// sub: second line under the title (search results, duplicates); null for a single line (an app's own tabs).
// tag: a word at the end of the row ("duplicate", "stays").
function tabRow(tab, sub, { icon = true, tag } = {}) {
  const li = el('li', sub === null ? 'item' : 'item two');
  li.title = tab.url;
  if (icon) li.append(img(faviconFor(tab.url, tab), hostOf(tab.url) || tab.title || ''));
  const text = el('div', 'text');
  text.append(el('span', 'title', tab.title || shortUrl(tab.url)));
  if (sub !== null) text.append(el('span', 'sub', sub ?? shortUrl(tab.url)));
  li.append(text);
  if (tag) li.append(el('span', tag.dupe ? 'tag dupe' : 'tag', tag.text));
  else if (tab.active) li.append(el('span', 'active-dot'));
  const close = el('button', 'close', '×');
  close.title = t('closeTab');
  close.setAttribute('aria-label', t('closeTab'));
  close.addEventListener('click', (e) => {
    e.stopPropagation();
    attempt(async () => {
      await chrome.tabs.remove(tab.id);
      toast(t('closedTabs', 1), [tab.url]);
      refresh();
    });
  });
  li.append(close);
  li.addEventListener('click', () => attempt(async () => {
    await focusTab(tab);
    window.close();
  }));
  return li;
}

function appRow(app, { withTabs, dupeIds }) {
  const tabs = tabsOf(app);
  const wrap = el('li', 'group');
  const li = el('div', 'item');
  li.dataset.app = app.name;
  li.title = (app.hosts || []).join(', ');
  li.append(img(faviconFor(tabs[0]?.url || app.home || `https://${app.hosts[0]}/`, tabs[0]), app.name));
  // Name, then the title of the tab you would switch to, so the row says where a click goes.
  const text = el('div', 'text inline');
  text.append(el('span', 'title name', app.name));
  if (app.single) text.append(oneTabMark());
  const recent = [...tabs].sort(byRecent)[0];
  text.append(el('span', recent ? 'peek' : 'peek idle', recent ? cleanTitle(recent.title, app.name) : t('notOpen')));
  li.append(text);

  const extra = keepOneTargets(state.tabs, state.apps, app.name).length;
  if (extra > 0) {
    const one = el('button', 'act', t('keepOne'));
    one.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!one.classList.contains('confirm')) {
        one.classList.add('confirm');
        one.textContent = t('closeN', extra);
        return;
      }
      attempt(async () => {
        const { closed, urls, id } = await ask({ type: 'keepOne', app: app.name });
        toast(t('keptMsg', app.name, closed), urls, id);
        refresh();
      });
    });
    li.append(one);
  }
  li.append(el('span', 'count', tabs.length ? String(tabs.length) : ''));

  const open = withTabs && state.expanded.has(app.name) && tabs.length > 0;
  if (withTabs && tabs.length) {
    const chev = el('button', 'chev');
    chev.innerHTML = svgChevron;
    chev.title = t('toggleTabs');
    chev.setAttribute('aria-label', t('toggleTabs'));
    chev.setAttribute('aria-expanded', String(open));
    chev.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleApp(app.name);
    });
    li.append(chev);
  } else {
    li.append(el('span', 'nochev'));
  }
  li.addEventListener('click', () => attempt(async () => {
    await openApp(app.name);
    window.close();
  }));
  wrap.append(li);
  if (open) {
    wrap.classList.add('open');
    const sub = el('ul', 'sublist');
    for (const tab of tabs) sub.append(tabRow(tab, null, { icon: false, tag: dupeIds.has(tab.id) ? { dupe: true, text: t('tagDupe') } : undefined }));
    wrap.append(sub);
  }
  return wrap;
}

// want: true to open the app's tabs, false to close them, undefined to flip.
function toggleApp(name, want) {
  const open = state.expanded.has(name);
  if (want === open) return;
  if (open) state.expanded.delete(name);
  else state.expanded.add(name);
  chrome.storage.local.set({ expanded: [...state.expanded] });
  render();
}

// A site that is not an app yet, with a button to add it. `tab`: one of its open tabs.
function suggestRow(host, tab) {
  const li = el('li', 'item current');
  li.append(img(faviconFor(tab.url, tab), host));
  li.append(el('span', 'host', host));
  const add = el('button', 'textbtn add');
  add.title = t('addThisSiteHint');
  const plus = el('span', '', '+');
  plus.setAttribute('aria-hidden', 'true');
  add.append(plus, ' ', el('span', '', t('addThisSite')));
  add.addEventListener('click', () => attempt(() => addSite(host, tab)));
  li.append(add);
  return li;
}

// One at a time: two quick clicks must not both start from the same list and lose one of the sites.
let adding = Promise.resolve();
function addSite(host, tab) {
  const run = adding.then(() => addSiteNow(host, tab));
  adding = run.catch(() => {});
  return run;
}
async function addSiteNow(host, tab) {
  const { apps, settings } = await loadConfig();
  if (appOf(tab.url, apps)) return refresh(); // added a moment ago
  let name = nameForHost(host);
  while (apps.some((a) => a.name === name)) name += ' 2';
  const app = { name, color: nextColor(apps), hosts: [host], home: new URL(tab.url).origin + '/' };
  apps.push(app);
  await saveApps(apps);
  if (settings.groupApps) {
    for (const x of state.tabs) if (hostOf(x.url) === host) await groupTab(x, app, apps).catch(() => {});
  }
  toast(t('addedMsg', name));
  refresh();
}

// Sites in the open tabs that are not apps yet: the one in view first, then by number of tabs.
function suggestions() {
  const counts = new Map();
  for (const tab of state.tabs) {
    if (!isWeb(tab.url) || appOf(tab.url, state.apps)) continue;
    const host = hostOf(tab.url);
    const entry = counts.get(host) || { host, n: 0, tab };
    entry.n++;
    if (currentTab && tab.id === currentTab.id) entry.current = true;
    counts.set(host, entry);
  }
  return [...counts.values()].sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || b.n - a.n).slice(0, 5);
}

// ----- render -----
function render() {
  const { apps, tabs } = state;
  const sets = duplicateSets(tabs);
  const closing = duplicatesToClose(tabs);
  const dupeIds = new Set(closing.map((x) => x.id));
  const dupes = closing.length;
  if (state.view === 'dupes' && !sets.length) state.view = 'main';
  const query = state.view === 'main' ? state.q.trim().toLowerCase() : '';

  const stats = $('stats');
  stats.textContent = '';
  stats.append(el('span', '', t('tabsCount', tabs.length)));
  if (dupes) {
    const b = el('button', 'dupes', t('dupes', dupes));
    b.title = t('dupesHint');
    b.setAttribute('aria-pressed', String(state.view === 'dupes'));
    b.addEventListener('click', () => setView(state.view === 'dupes' ? 'main' : 'dupes'));
    stats.append(b);
  }
  $('tidyLabel').textContent = '';
  if (state.view === 'dupes') {
    $('tidyLabel').textContent = t('closeDupes', dupes);
  } else {
    $('tidyLabel').append(t('tidyAll'));
    if (dupes) $('tidyLabel').append(' · ', el('span', 'n', t('dupes', dupes)));
  }

  renderPause();

  $('dupeHead').hidden = state.view !== 'dupes';
  document.querySelector('.search').hidden = state.view === 'dupes';
  $('clear').hidden = !state.q;

  const list = $('list');
  list.textContent = '';
  $('more').hidden = true;
  $('suggest').hidden = true;
  $('current').hidden = true;
  $('empty').hidden = true;
  $('none').hidden = true;

  if (state.view === 'dupes') {
    for (const set of sets) {
      if (list.children.length) list.append(el('li', 'gap'));
      set.forEach((tab, i) => {
        const tag = i === 0 ? { text: t('tagKeep') } : dupeIds.has(tab.id) ? { dupe: true, text: t('tagDupe') } : { text: t('tagHeld') };
        list.append(tabRow(tab, shortUrl(tab.url), { tag }));
      });
    }
  } else if (query) {
    const matchApps = apps.filter((a) => a.name.toLowerCase().includes(query) || a.hosts.some((h) => String(h).includes(query)));
    for (const a of matchApps) list.append(appRow(a, { withTabs: false, dupeIds }));
    const all = tabs
      .filter((x) => isWeb(x.url) && ((x.title || '').toLowerCase().includes(query) || x.url.toLowerCase().includes(query)))
      .sort(byRecent);
    const matchTabs = all.slice(0, MAX_RESULTS);
    for (const x of matchTabs) list.append(tabRow(x, appOf(x.url, apps)?.name ? `${appOf(x.url, apps).name} · ${shortUrl(x.url)}` : undefined));
    $('none').hidden = matchApps.length + matchTabs.length > 0;
    if (all.length > matchTabs.length) {
      $('more').hidden = false;
      $('more').textContent = t('moreResults', all.length - matchTabs.length);
    }
  } else {
    for (const a of apps) list.append(appRow(a, { withTabs: true, dupeIds }));
    if (state.firstRun) {
      // No apps yet when the menu opened: offer the sites that are open, and keep offering them
      // while this menu stays open, so several can be added in a row.
      const sug = suggestions();
      $('empty').hidden = apps.length > 0;
      $('suggest').hidden = false;
      $('suggest').querySelector('.section').hidden = !sug.length || apps.length === 0;
      $('suggestList').textContent = '';
      for (const s of sug) $('suggestList').append(suggestRow(s.host, s.tab));
    } else {
      renderCurrent();
    }
  }
  const items = items_();
  if (state.sel >= items.length) state.sel = items.length - 1;
  if (query && state.sel < 0 && items.length) state.sel = 0;
  paintSel();
}

// The note about a pause and its button, on their own: the minutes count down without the list being redrawn.
function renderPause() {
  const mins = Math.ceil((state.pausedUntil - Date.now()) / 60000);
  $('paused').hidden = mins <= 0;
  $('paused').querySelector('.note-text').textContent = mins > 0 ? t('pausedMsg', mins) : '';
  $('pause').setAttribute('aria-pressed', String(mins > 0));
  $('pause').title = mins > 0 ? t('resume') : t('pauseHint', PAUSE_MIN);
}

function setView(view) {
  state.view = view;
  state.sel = -1;
  render();
  if (view === 'main') q.focus();
}

function items_() {
  return [...document.querySelectorAll('#list .item')];
}

function paintSel() {
  items_().forEach((x, i) => {
    x.classList.toggle('sel', i === state.sel);
    if (i === state.sel) x.setAttribute('aria-current', 'true');
    else x.removeAttribute('aria-current');
  });
  items_()[state.sel]?.scrollIntoView({ block: 'nearest' });
}

// The arrow keys move a mark, not the focus (that stays in the search box, so typing goes on working):
// the marked row is read out for screen readers, and Enter then acts on that row.
function moveSel(to) {
  state.sel = to;
  paintSel();
  const cur = items_()[state.sel];
  $('live').textContent = cur ? [...cur.querySelectorAll('.title, .peek, .sub, .host, .tag')].map((x) => x.textContent).join(', ') : '';
  const a = document.activeElement;
  if (a && a !== q && a !== document.body) (q.offsetParent ? q : a)[q.offsetParent ? 'focus' : 'blur']();
}

// The site in view, if it is not an app yet: one quiet row under the list.
let currentTab;
function renderCurrent() {
  const box = $('current');
  const host = currentTab && isWeb(currentTab.url) ? hostOf(currentTab.url) : null;
  if (!host || appOf(currentTab.url, state.apps)) return;
  box.hidden = false;
  box.querySelector('.fav').replaceWith(img(faviconFor(currentTab.url, currentTab), host));
  box.querySelector('.host').textContent = host;
  const tab = currentTab;
  box.querySelector('.add').onclick = () => attempt(() => addSite(host, tab));
}

let opened = false;
async function refresh() {
  const [{ apps, settings }, tabs, [active], { expanded, [PAUSED_KEY]: pausedUntil }, { [LAST_CLOSED_KEY]: last }] = await Promise.all([
    loadConfig(),
    normalTabs(),
    chrome.tabs.query({ active: true, currentWindow: true }),
    chrome.storage.local.get(['expanded', PAUSED_KEY]),
    chrome.storage.session.get(LAST_CLOSED_KEY),
  ]);
  Object.assign(state, { apps, settings, tabs, pausedUntil: pausedUntil || 0 });
  state.expanded = new Set(expanded || []);
  currentTab = active;
  if (!opened) {
    opened = true;
    state.firstRun = apps.length === 0;
    // Tabs closed a moment ago (by the shortcut, or before this menu was closed) can still be brought back.
    if (last?.urls?.length && Date.now() - last.at < UNDO_MS) toast(t('justClosed', last.urls.length), last.urls, last.id);
    else if (last) chrome.storage.session.remove(LAST_CLOSED_KEY); // too old to offer: no need to keep the addresses
    // A pause that has run out: clear it, which also puts the count back on the toolbar icon.
    if (pausedUntil && pausedUntil <= Date.now()) chrome.storage.local.remove(PAUSED_KEY);
  }
  render();
}

// ----- keyboard -----
const q = $('q');
function clearSearch() {
  q.value = '';
  state.q = '';
  state.sel = -1;
  render();
  q.focus();
}
q.addEventListener('input', () => {
  state.q = q.value;
  state.sel = state.q.trim() ? 0 : -1;
  render();
});
$('clear').addEventListener('click', clearSearch);
document.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return; // still choosing characters in an input method
  const items = items_();
  const cur = items[state.sel];
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    moveSel(Math.min(items.length - 1, state.sel + 1));
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    moveSel(Math.max(0, state.sel - 1));
  } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !state.q && cur?.dataset.app && state.view === 'main') {
    // With nothing typed there is no caret to move: right opens the marked app's tabs, left closes them.
    e.preventDefault();
    const name = cur.dataset.app;
    toggleApp(name, e.key === 'ArrowRight');
    moveSel(items_().findIndex((x) => x.dataset.app === name));
  } else if (e.key === 'Enter' && (e.target === q || e.target === document.body)) {
    // Enter acts on the marked row; with nothing typed and nothing marked it does nothing.
    e.preventDefault();
    cur?.click();
  } else if (e.key === 'Escape') {
    if (document.querySelector('.act.confirm')) {
      e.preventDefault();
      render();
    } else if (state.view === 'dupes') {
      e.preventDefault();
      setView('main');
    } else if (q.value) {
      e.preventDefault();
      clearSearch();
    }
  }
});

$('back').addEventListener('click', () => setView('main'));

$('tidy').addEventListener('click', () => attempt(async () => {
  $('tidy').disabled = true;
  try {
    if (state.view === 'dupes') {
      // From the list of duplicates: close what it shows, leave the groups as they are.
      const { closed, urls, id } = await ask({ type: 'closeDupes' });
      toast(t('closedTabs', closed), urls, id);
    } else {
      const { closed, grouped, urls, id } = await ask({ type: 'tidy' });
      toast(closed ? t('closedMsg', closed, grouped) : t('noDupesMsg', grouped), urls, id);
    }
  } finally {
    $('tidy').disabled = false;
  }
  state.view = 'main';
  refresh();
}));

// Pause: for a while no tab is switched or closed for you (to open a second copy of a page, say).
async function setPaused(on) {
  if (on) await chrome.storage.local.set({ [PAUSED_KEY]: Date.now() + PAUSE_MIN * 60000 });
  else await chrome.storage.local.remove(PAUSED_KEY);
  refresh();
}
$('pause').addEventListener('click', () => attempt(() => setPaused(state.pausedUntil <= Date.now())));
$('resume').addEventListener('click', () => attempt(() => setPaused(false)));

// Show the tidy-up shortcut as it is set on this computer, or nothing if it has none.
chrome.commands.getAll().then((cmds) => {
  const key = cmds.find((c) => c.name === 'tidy-all')?.shortcut || '';
  $('tidyKey').textContent = key;
  $('tidyKey').hidden = !key;
});
$('opts').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('manual').addEventListener('click', () => chrome.runtime.openOptionsPage());

refresh().then(() => q.focus());
// While the menu stays open: the minutes left of a pause count down, and the note goes when it is over.
setInterval(() => {
  if (!state.pausedUntil) return;
  if (state.pausedUntil <= Date.now()) setPaused(false);
  else renderPause();
}, 20000);
