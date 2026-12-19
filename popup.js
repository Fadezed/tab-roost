import {
  loadConfig, saveApps, normalTabs, appOf, hostOf, isWeb, nameForHost, nextColor,
  openApp, groupTab, focusTab, duplicatesToClose, keepOneTargets,
} from './common.js';
import { t, applyI18n } from './i18n.js';

const $ = (id) => document.getElementById(id);
applyI18n();

const state = { apps: [], settings: {}, tabs: [], q: '', sel: -1, expanded: new Set() };

const svgChevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>';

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

function shortUrl(url) {
  try {
    const u = new URL(url);
    return u.hostname + (u.pathname === '/' ? '' : u.pathname);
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

// ----- undo -----
let toastTimer;
// urls: addresses of the tabs this action closed, for Undo.
function toast(text, urls = []) {
  const box = $('toast');
  box.hidden = false;
  box.querySelector('.toast-text').textContent = text;
  const undo = box.querySelector('.toast-undo');
  undo.hidden = !urls.length;
  undo.disabled = false;
  undo.onclick = () => attempt(async () => {
    undo.disabled = true;
    await ask({ type: 'undo', urls });
    box.hidden = true;
    refresh();
  });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 8000);
}

// ----- rows -----
// sub: second line under the title (search results); null for a single line (an app's own tabs).
function tabRow(tab, sub) {
  const li = el('li', 'item');
  li.title = tab.url;
  li.append(img(faviconFor(tab.url, tab), hostOf(tab.url) || tab.title || ''));
  const text = el('div', 'text');
  text.append(el('span', 'title', tab.title || shortUrl(tab.url)));
  if (sub !== null) text.append(el('span', 'sub', sub ?? shortUrl(tab.url)));
  li.append(text);
  if (tab.active) li.append(el('span', 'active-dot'));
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

function appRow(app, { withTabs }) {
  const tabs = tabsOf(app);
  const wrap = el('li', 'group');
  const li = el('div', 'item');
  li.title = (app.hosts || []).join(', ');
  li.append(img(faviconFor(tabs[0]?.url || app.home || `https://${app.hosts[0]}/`, tabs[0]), app.name));
  // Name, then the title of the tab you would switch to, so the row says where a click goes.
  const text = el('div', 'text inline');
  text.append(el('span', 'title name', app.name));
  const recent = [...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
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
        const { closed, urls } = await ask({ type: 'keepOne', app: app.name });
        toast(t('keptMsg', app.name, closed), urls);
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
      if (state.expanded.has(app.name)) state.expanded.delete(app.name);
      else state.expanded.add(app.name);
      chrome.storage.local.set({ expanded: [...state.expanded] });
      render();
    });
    li.append(chev);
  }
  li.addEventListener('click', () => attempt(async () => {
    await openApp(app.name);
    window.close();
  }));
  wrap.append(li);
  if (open) {
    wrap.classList.add('open');
    const sub = el('ul', 'sublist');
    for (const tab of tabs) sub.append(tabRow(tab, null));
    wrap.append(sub);
  }
  return wrap;
}

// ----- render -----
function render() {
  const { apps, tabs, q } = state;
  const dupes = duplicatesToClose(tabs, apps).length;
  const stats = $('stats');
  stats.textContent = '';
  stats.append(el('span', '', t('tabsCount', tabs.length)));
  if (dupes) stats.append(el('span', 'warn', t('dupes', dupes)));

  const list = $('list');
  list.textContent = '';
  const query = q.trim().toLowerCase();
  if (query) {
    const matchApps = apps.filter((a) => a.name.toLowerCase().includes(query) || a.hosts.some((h) => String(h).includes(query)));
    for (const a of matchApps) list.append(appRow(a, { withTabs: false }));
    const matchTabs = tabs
      .filter((x) => isWeb(x.url) && ((x.title || '').toLowerCase().includes(query) || x.url.toLowerCase().includes(query)))
      .slice(0, 40);
    for (const x of matchTabs) list.append(tabRow(x, appOf(x.url, apps)?.name ? `${appOf(x.url, apps).name} · ${shortUrl(x.url)}` : undefined));
    $('none').hidden = matchApps.length + matchTabs.length > 0;
    $('empty').hidden = true;
    $('current').hidden = true;
  } else {
    for (const a of apps) list.append(appRow(a, { withTabs: true }));
    $('none').hidden = true;
    $('empty').hidden = apps.length > 0;
    renderCurrent();
  }
  const items = items_();
  if (state.sel >= items.length) state.sel = items.length - 1;
  if (query && state.sel < 0 && items.length) state.sel = 0;
  paintSel();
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

let currentTab;
function renderCurrent() {
  const box = $('current');
  const host = currentTab && isWeb(currentTab.url) ? hostOf(currentTab.url) : null;
  if (!host || appOf(currentTab.url, state.apps)) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const oldFav = box.querySelector('.fav');
  oldFav.replaceWith(img(faviconFor(currentTab.url, currentTab), host));
  box.querySelector('.host').textContent = host;
  box.querySelector('.add').onclick = () => attempt(async () => {
    const { apps, settings } = await loadConfig();
    let name = nameForHost(host);
    while (apps.some((a) => a.name === name)) name += ' 2';
    const app = { name, color: nextColor(apps), hosts: [host], home: new URL(currentTab.url).origin + '/' };
    apps.push(app);
    await saveApps(apps);
    if (settings.groupApps) await groupTab(currentTab, app, apps).catch(() => {});
    toast(t('addedMsg', name));
    refresh();
  });
}

async function refresh() {
  const [{ apps, settings }, tabs, [active], { expanded }] = await Promise.all([
    loadConfig(),
    normalTabs(),
    chrome.tabs.query({ active: true, currentWindow: true }),
    chrome.storage.local.get('expanded'),
  ]);
  Object.assign(state, { apps, settings, tabs });
  state.expanded = new Set(expanded || []);
  currentTab = active;
  render();
}

// ----- keyboard -----
const q = $('q');
q.addEventListener('input', () => {
  state.q = q.value;
  state.sel = state.q.trim() ? 0 : -1;
  render();
});
q.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return; // still choosing characters in an input method
  const items = items_();
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    state.sel = Math.min(items.length - 1, state.sel + 1);
    paintSel();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    state.sel = Math.max(0, state.sel - 1);
    paintSel();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    (items[state.sel] || items[0])?.click();
  } else if (e.key === 'Escape' && q.value) {
    e.preventDefault();
    q.value = '';
    state.q = '';
    state.sel = -1;
    render();
  }
});

$('tidy').addEventListener('click', () => attempt(async () => {
  $('tidy').disabled = true;
  try {
    const { closed, grouped, urls } = await ask({ type: 'tidy' });
    toast(closed ? t('closedMsg', closed, grouped) : t('noDupesMsg', grouped), urls);
  } finally {
    $('tidy').disabled = false;
  }
  refresh();
}));

// Show the tidy-up shortcut as it is set on this computer, or nothing if it has none.
chrome.commands.getAll().then((cmds) => {
  const key = cmds.find((c) => c.name === 'tidy-all')?.shortcut || '';
  $('tidyKey').textContent = key;
  $('tidyKey').hidden = !key;
});
$('opts').addEventListener('click', () => chrome.runtime.openOptionsPage());

refresh().then(() => q.focus());
