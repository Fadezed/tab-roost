// Shared by the background worker, the popup and the options page.
// An "app" is a site you use every day: a name, the hosts it lives on, its home page,
// the colour of its tab group and how its pages are matched (see modeOf).

export const DEFAULT_SETTINGS = {
  dedupeAll: true, // any site: a new tab for a page that is already open switches to it
  thisWindow: false, // only a tab in the same window counts as "already open"
  homeReuse: true, // your apps: a new tab for the home page switches to the app's open tab on the same host
  groupApps: true, // your apps: their tabs collect in a tab group named after the app
  collapseOthers: false, // switching tabs collapses the tab groups that are not in use
  showBadge: true, // show the number of duplicate tabs on the toolbar icon
};

// Keys in chrome.storage.session / local that more than one part reads.
export const UNGROUPED_KEY = 'ungrouped'; // session: tabs the user took out of their app's group
export const LAST_CLOSED_KEY = 'lastClosed'; // session: what the last tidy-up closed, for Undo
export const LAST_SWITCH_KEY = 'lastSwitch'; // session: the page a tab was last sent back for, so the menu can open it after all
export const PAUSED_KEY = 'pausedUntil'; // local: automatic switching is off until this time

// How long the menu offers to open the page after all, once a tab was sent back for it,
// and how long it offers Undo for the tabs a tidy-up closed.
export const SWITCH_NOTE_MS = 30000;
export const UNDO_MS = 60000;

// True while the user has paused automatic switching (from the toolbar menu).
export async function isPaused() {
  const { [PAUSED_KEY]: until } = await chrome.storage.local.get(PAUSED_KEY);
  return typeof until === 'number' && until > Date.now();
}

export const COLORS = ['blue', 'green', 'orange', 'purple', 'pink', 'cyan', 'yellow', 'red', 'grey'];

export const COLOR_HEX = {
  grey: '#8e8e93', blue: '#1a73e8', red: '#d93025', yellow: '#f9ab00', green: '#188038',
  pink: '#d01884', purple: '#a142f4', cyan: '#007b83', orange: '#fa903e',
};

export async function loadConfig() {
  const { apps, settings } = await chrome.storage.sync.get(['apps', 'settings']);
  return {
    apps: Array.isArray(apps) ? apps : [],
    settings: { ...DEFAULT_SETTINGS, ...(settings || {}) },
  };
}

export async function saveApps(apps) {
  await chrome.storage.sync.set({ apps });
}

export function isWeb(url) {
  return /^https?:\/\//i.test(url || '');
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

// When a new tab for one of an app's pages is sent back to a tab the app already has:
//   'url'  the same address is open (the default)
//   'path' the same document is open, whatever follows ? and # (docs, tickets: one page per path)
//   'site' always: the whole site keeps to one tab (saved as `single: true`, as before 1.2)
//   'off'  never: the site may be open as often as you like
export const MODES = ['url', 'path', 'site', 'off'];
export function modeOf(app) {
  if (!app) return 'url';
  if (app.single === true || app.match === 'site') return 'site';
  return app.match === 'path' || app.match === 'off' ? app.match : 'url';
}

// Tags in an address that say where a link was clicked, not which page it is.
// Two addresses that differ only in these are the same page. Names are compared in lower case.
const TRACKING = new Set([
  'gclid', 'gclsrc', 'gbraid', 'wbraid', 'dclid', 'srsltid', 'fbclid', 'igshid', 'msclkid', 'twclid', 'ttclid', 'yclid',
  'li_fat_id', 'mc_cid', 'mc_eid', 'mkt_tok', '_hsenc', '_hsmi', '__hssc', '__hstc', '__hsfp', 'hsctatracking',
  'oly_anon_id', 'oly_enc_id', 'vero_id', 'vero_conv', 'spm', 'gad_source', 'gad_campaignid', '_gl',
]);
// The same for single sites: the tags their own Share buttons and notification mails add. A short name that
// could mean something else elsewhere on the site counts only on the pages that are shared (the third entry).
const SITE_TRACKING = [
  ['docs.google.com', ['usp']],
  ['drive.google.com', ['usp']],
  ['youtube.com', ['si', 'feature', 'pp', 'ab_channel']],
  ['youtu.be', ['si', 'feature']],
  ['github.com', ['notification_referrer_id', 'email_source', 'email_token']],
  ['notion.so', ['pvs']],
  ['atlassian.net', ['atlorigin']],
  ['bilibili.com', ['spm_id_from', 'vd_source', 'from_spmid']],
  ['x.com', ['s', 't'], /\/status\/\d/],
  ['twitter.com', ['s', 't'], /\/status\/\d/],
  ['spotify.com', ['si']],
];
function isTracking(name, host, path) {
  let k = name;
  try {
    k = decodeURIComponent(name);
  } catch {
    // not valid percent-encoding: compare it as written
  }
  k = k.toLowerCase();
  if (k.startsWith('utm_') || TRACKING.has(k)) return true;
  return SITE_TRACKING.some(([site, keys, where]) => (host === site || host.endsWith('.' + site)) && keys.includes(k) && (!where || where.test(path)));
}

// Google Docs and Sheets write the first tab or sheet into the address by themselves once they have loaded
// (…/edit?usp=sharing turns into …/edit?tab=t.0, or …/edit?gid=0#gid=0). An address that names no tab opens that
// one too, so the two are the same page. Slides does the same, but with an id that differs in every file.
const isFirstTab = (part, host, path) => host === 'docs.google.com' && ((part === 'tab=t.0' && path.startsWith('/document/')) || (part === 'gid=0' && path.startsWith('/spreadsheets/')));

// One spelling for one address, so the same page compares equal: no trailing slash, no bare # at the end,
// and none of the tags above. Everything else in the query stays as written, in its order.
// The #fragment is kept: many web apps (mail, dashboards, admin tools) keep the page in it,
// and two views of one app are not duplicates.
export function normalize(url) {
  if (!isWeb(url)) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (isFirstTab(u.hash.slice(1), host, u.pathname)) u.hash = '';
    if (u.search.length > 1) {
      const parts = u.search.slice(1).split('&');
      const kept = parts.filter((p) => !isTracking(p.split('=')[0], host, u.pathname) && !isFirstTab(p, host, u.pathname));
      if (kept.length !== parts.length) u.search = kept.join('&');
    }
    if (u.hash.length <= 1) u.hash = ''; // a bare # at the end is no fragment
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
    return u.href;
  } catch {
    return null;
  }
}

// What makes two tabs "the same page": the address, or for an app matched by document only its path.
// null for a page that is never a duplicate (not a web page, or an app set to "never").
export function pageKey(url, apps) {
  const mode = modeOf(appOf(url, apps));
  if (mode === 'off') return null;
  if (mode !== 'path') return normalize(url);
  try {
    const u = new URL(url);
    u.search = '';
    u.hash = '';
    return normalize(u.href);
  } catch {
    return null;
  }
}

// For an app matched by document: the address that takes its open tab to the place the new link points at,
// without loading anything (only the #fragment changes). null if the link names no place, or the same one.
export function jumpTo(openUrl, newUrl) {
  try {
    const open = new URL(openUrl);
    const hash = new URL(newUrl).hash;
    if (hash.length <= 1 || hash === open.hash) return null;
    open.hash = hash;
    return open.href;
  } catch {
    return null;
  }
}

export function hostMatches(host, pattern) {
  pattern = String(pattern).trim().toLowerCase();
  if (!pattern) return false;
  if (pattern.startsWith('*.')) {
    const base = pattern.slice(2);
    return host === base || host.endsWith('.' + base);
  }
  return host === pattern;
}

export function appOf(url, apps) {
  const host = isWeb(url) ? hostOf(url) : null;
  if (!host) return null;
  // A host listed by name wins over a wildcard that also covers it, whatever the order of the list.
  const named = apps.find((a) => (a.hosts || []).some((p) => String(p).trim().toLowerCase() === host));
  return named || apps.find((a) => (a.hosts || []).some((p) => hostMatches(host, p))) || null;
}

export function isHome(url, app) {
  try {
    const u = new URL(normalize(url));
    if (u.pathname === '/' && !u.search && !u.hash) return true;
    return !!app.home && normalize(url) === normalize(app.home);
  } catch {
    return false;
  }
}

const GENERIC_LABELS = new Set(['app', 'apps', 'admin', 'console', 'dashboard', 'developer', 'developers', 'docs', 'my', 'portal', 'web', 'm', 'en', 'zh', 'cn', 'online', 'secure', 'login', 'accounts']);

// A readable default name for a host: www.notion.so -> Notion, developer.mozilla.org -> Mozilla, abc.example.com -> ABC.
export function nameForHost(host) {
  const labels = host.split('.').filter((l) => l && l !== 'www');
  const strip = (l) => (l || '').replace(/^((test|staging|dev|i)-)+/, '');
  let name = strip(labels[0]) || host;
  // developer.mozilla.org -> Mozilla, app.example.com -> Example
  if (labels.length > 2 && GENERIC_LABELS.has(name)) name = strip(labels[1]) || name;
  if (name.length <= 3) return name.toUpperCase(); // dms -> DMS
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function nextColor(apps) {
  const used = new Set(apps.map((a) => a.color));
  return COLORS.find((c) => !used.has(c)) || COLORS[apps.length % COLORS.length];
}

// One half of a split view (Chrome 140 and later): closing it would break up the two pages shown side by side.
export function inSplit(tab) {
  return typeof tab.splitViewId === 'number' && tab.splitViewId !== -1;
}

// Which of several tabs to keep: a pinned one (those are never closed), then one in a split view,
// then the one in view, then the most recently used.
export function pickKeeper(tabs) {
  return [...tabs].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (inSplit(a) !== inSplit(b)) return inSplit(a) ? -1 : 1;
    if (a.active !== b.active) return a.active ? -1 : 1;
    return (b.lastAccessed || 0) - (a.lastAccessed || 0);
  })[0];
}

export async function normalTabs() {
  const wins = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
  return wins.flatMap((w) => w.tabs || []);
}

export async function focusTab(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

// Put a tab in its app's group. Groups the user made for other things are left alone.
// Chrome keeps both halves of a split view in one group: moving one half moves the other. So a pair that is in
// the group of either half stays there, or two apps side by side would swap groups every time.
// `known`: the apps whose groups are not the user's own, if that is more than the list (one was just removed).
export async function groupTab(tab, app, apps, known = apps) {
  if (!app || tab.pinned) return false;
  // A split tab is looked at again: it may have moved along with its other half since `tab` was read.
  const open = inSplit(tab) ? await chrome.tabs.query({ windowId: tab.windowId }) : [];
  const cur = open.find((t) => t.id === tab.id) || tab;
  if (cur.groupId !== -1) {
    const current = await chrome.tabGroups.get(cur.groupId).catch(() => null);
    if (current && current.title === app.name) return false;
    if (current && !known.some((a) => a.name === current.title)) return false;
    const other = inSplit(cur) && open.find((t) => t.id !== cur.id && t.splitViewId === cur.splitViewId);
    if (current && other && appOf(other.url, apps)?.name === current.title) return false;
  }
  const [existing] = await chrome.tabGroups.query({ windowId: tab.windowId, title: app.name });
  if (existing) {
    await chrome.tabs.group({ groupId: existing.id, tabIds: [tab.id] });
    return true;
  }
  const groupId = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
  await chrome.tabGroups.update(groupId, { title: app.name, color: colorOf(app) });
  return true;
}

function colorOf(app) {
  return COLORS.includes(app.color) ? app.color : 'grey';
}

// Groups named after an app take the colour the app has in the list (after the colour was changed there).
export async function syncGroupColors(apps) {
  for (const g of await chrome.tabGroups.query({})) {
    const app = apps.find((a) => a.name === g.title);
    if (app && g.color !== colorOf(app)) await chrome.tabGroups.update(g.id, { color: colorOf(app) }).catch(() => {});
  }
}

// Apps were renamed in the list ([old name, new name] pairs): their groups take the new names, so their tabs
// stay together. Every group is read once and renamed by the name it had, so A -> B together with B -> C
// does not turn both into C.
export async function renameGroups(pairs) {
  const to = new Map(pairs.map(([from, name]) => [String(from), String(name)]));
  for (const g of await chrome.tabGroups.query({})) {
    if (to.has(g.title)) await chrome.tabGroups.update(g.id, { title: to.get(g.title) }).catch(() => {});
  }
}

// Tabs that may be closed are never pinned, playing sound or half of a split view, and never the last tab
// of their window (closing that would close the window).
function closable(all, candidates) {
  const left = new Map();
  for (const t of all) left.set(t.windowId, (left.get(t.windowId) || 0) + 1);
  const out = [];
  for (const t of candidates) {
    if (t.pinned || t.audible || inSplit(t) || left.get(t.windowId) < 2) continue;
    left.set(t.windowId, left.get(t.windowId) - 1);
    out.push(t);
  }
  return out;
}

// Tabs showing the same page, as lists of two or more: the one that stays first, then its copies.
// Windows of the two modes (normal, incognito) are kept apart, and with `thisWindow` every window is.
export function duplicateSets(tabs, apps = [], settings = {}) {
  const byKey = new Map();
  for (const t of tabs) {
    const key = pageKey(t.url, apps);
    if (!key) continue;
    const k = `${t.incognito ? 'i' : 'n'}|${settings.thisWindow ? t.windowId : ''}|${key}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(t);
  }
  const sets = [];
  for (const same of byKey.values()) {
    if (same.length < 2) continue;
    const keep = pickKeeper(same);
    sets.push([keep, ...same.filter((t) => t.id !== keep.id)]);
  }
  return sets;
}

// The tabs "Tidy up" would close: every copy of a page that is open more than once, except the one kept.
// Different pages of one site are never duplicates, also when the site is set to one tab.
export function duplicatesToClose(tabs, apps = [], settings = {}) {
  return closable(tabs, duplicateSets(tabs, apps, settings).flatMap((set) => set.slice(1)));
}

// The tabs "Keep one" would close for an app. The one that stays is pickKeeper() of the app's tabs.
export function keepOneTargets(tabs, apps, appName) {
  const mine = tabs.filter((t) => appOf(t.url, apps)?.name === appName);
  if (mine.length < 2) return [];
  const keep = pickKeeper(mine);
  return closable(tabs, mine.filter((t) => t.id !== keep.id));
}

// What Undo needs to bring a closed tab back: its address, where it was and, as `sid`, its entry in Chrome's
// list of recently closed tabs. That entry gives the tab back as it was (its history, its group).
const placeOf = (t) => ({ url: t.url, windowId: t.windowId, index: t.index });
// Chrome's list of recently closed tabs, or null if it could not be read.
const recentlyClosed = async () => {
  const list = await chrome.sessions.getRecentlyClosed({ maxResults: 25 }).catch(() => null);
  return list ? list.map((s) => s.tab).filter(Boolean) : null;
};

// chrome.tabs.remove() answers once the tabs are gone. A page that asks "Leave site?" keeps it waiting, and it never
// answers if the user stays there; everything else would wait behind it. So it is given up on when none of the
// tabs has gone away for a while: what did close is closed, the page that asked stays.
const STAYS_MS = 2500;
export async function removeTabs(ids) {
  let over = false;
  const asked = chrome.tabs.remove(ids).finally(() => { over = true; });
  asked.catch(() => {}); // it may still fail after it was given up on
  let left = ids.length;
  for (let since = Date.now(); !over && Date.now() - since < STAYS_MS; ) {
    await Promise.race([asked, new Promise((r) => setTimeout(r, 250))]);
    if (over) break;
    const open = new Set((await chrome.tabs.query({})).map((t) => t.id));
    const now = ids.filter((id) => open.has(id)).length;
    if (now < left) since = Date.now();
    left = now;
  }
  if (over) await asked;
}

// Close these tabs (as they were listed: id, url, windowId).
// The last look comes right before they are closed, after everything that had to be waited for: a tab goes only
// if it still shows the address it was listed with, in the window it was in, and is not on its way to another page.
// again(tabs): for tabs closed in one go on the user's behalf (tidy up, keep one, close duplicates), the question
// that picked them is asked once more of the tabs as they are in that moment, and a tab it no longer names stays:
// one that is pinned, playing sound, half of a split view or the last of its window by now, and a copy whose
// other tab (the one that was to stay) has gone or moved on meanwhile.
// Chrome's list of recently closed tabs is read before and after: what is new in it are the tabs just closed, so
// Undo brings back those very tabs and never another closed tab with the same address. An entry is only taken
// where that is beyond doubt: both lists could be read, and for an address there are exactly as many new entries
// as tabs closed here (someone closing a tab with that address in the same moment makes one too many). Every
// other tab is opened again by its address. The list holds 25.
// A tab that is still there afterwards (its page asked to stay) is not counted.
export async function closeTabs(toClose, { again } = {}) {
  if (!toClose.length) return { closed: 0, tabs: [] };
  const before = await recentlyClosed();
  const all = await normalTabs();
  const now = new Map(all.map((t) => [t.id, t]));
  const still = (t, n) => !!n && n.url === t.url && n.windowId === t.windowId && !(n.pendingUrl && normalize(n.pendingUrl) !== normalize(n.url));
  let go = toClose.filter((t) => still(t, now.get(t.id))).map((t) => now.get(t.id));
  if (again) {
    const named = new Set(again(all).map((t) => t.id));
    go = go.filter((t) => named.has(t.id));
  }
  if (!go.length) return { closed: 0, tabs: [] };
  // Chrome stops at the first tab it cannot close (one closed by hand in this very moment). The rest are then closed
  // one by one, so that what was closed is still told, and still there for Undo.
  let failed = null;
  const ids = go.map((t) => t.id);
  await removeTabs(ids).catch(async () => {
    for (const id of ids) await removeTabs([id]).catch((e) => { failed = e; });
  });
  const after = await recentlyClosed();
  const open = new Set((await chrome.tabs.query({})).map((t) => t.id));
  const gone = go.filter((t) => !open.has(t.id));
  if (failed && !gone.length) throw failed;
  const fresh = new Map(); // address -> the entries that are new in Chrome's list
  if (before && after) {
    const old = new Set(before.map((s) => s.sessionId));
    for (const s of after) if (!old.has(s.sessionId)) fresh.set(s.url, [...(fresh.get(s.url) || []), s.sessionId]);
  }
  const closedHere = new Map();
  for (const t of gone) closedHere.set(t.url, (closedHere.get(t.url) || 0) + 1);
  const sure = new Set([...closedHere].filter(([url, n]) => fresh.get(url)?.length === n).map(([url]) => url));
  const tabs = gone.map((t) => (sure.has(t.url) ? { ...placeOf(t), sid: fresh.get(t.url).shift() } : placeOf(t)));
  return { closed: tabs.length, tabs };
}

// `only`: the tabs a list showed when the user said yes to it ([{ id, url }]). A tab that was not in that list,
// or that shows another page by now, is not closed. Without it (the shortcut, "Tidy up") nothing is left out.
// (closeTabs() asks once more, right before it closes them.)
function listed(tabs, only) {
  if (!Array.isArray(only)) return tabs;
  const shown = new Map(only.filter(Boolean).map((x) => [x.id, x.url]));
  return tabs.filter((t) => shown.get(t.id) === t.url);
}

// Close tabs whose page is open twice, and nothing else.
export async function closeDuplicates(only) {
  const { apps, settings } = await loadConfig();
  const pick = (tabs) => listed(duplicatesToClose(tabs, apps, settings), only);
  return { ...(await closeTabs(pick(await normalTabs()), { again: pick })), grouped: 0 };
}

// Close tabs whose page is open twice, then group your apps' tabs.
export async function tidyAll() {
  const { apps, settings } = await loadConfig();
  const { closed, tabs } = await closeDuplicates();
  let grouped = 0;
  if (settings.groupApps) {
    await chrome.storage.session.remove(UNGROUPED_KEY); // asked for: tabs taken out of their group go back in
    for (const t of await normalTabs()) {
      const app = appOf(t.url, apps);
      if (!app) continue;
      try {
        if (await groupTab(t, app, apps)) grouped++;
      } catch (e) {
        console.warn('Tab Roost: could not group a tab', e);
      }
    }
  }
  return { closed, grouped, tabs };
}

// Keep only one tab of an app open. `only`: the tabs the menu listed when it asked (see listed()); nothing else
// is closed, also if the app has opened more tabs since.
export async function keepOne(appName, only) {
  const { apps } = await loadConfig();
  const pick = (tabs) => listed(keepOneTargets(tabs, apps, appName), only);
  return closeTabs(pick(await normalTabs()), { again: pick });
}

// Where to open an app that has no tab: its home page, or else the root of its first host.
export function homeOf(app) {
  if (app.home) return app.home;
  const host = (app.hosts || []).map((h) => String(h).trim().replace(/^\*\./, '')).find(Boolean);
  return host ? `https://${host}/` : null;
}

export async function openApp(appName) {
  const { apps } = await loadConfig();
  const app = apps.find((a) => a.name === appName);
  if (!app) return;
  const tabs = (await normalTabs()).filter((t) => appOf(t.url, apps)?.name === appName);
  if (tabs.length) {
    await focusTab([...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0]);
  } else if (homeOf(app)) {
    await chrome.tabs.create({ url: homeOf(app) });
  }
}

function validHome(home) {
  try {
    return typeof home === 'string' && /^https?:$/.test(new URL(home).protocol);
  } catch {
    return false;
  }
}

// Check an app list read from a file or the editor. Returns an error message key, or null.
export function validateApps(apps) {
  if (!Array.isArray(apps)) return ['errNotList'];
  const names = new Set();
  for (const [i, a] of apps.entries()) {
    if (!a || typeof a.name !== 'string' || !a.name.trim()) return ['errNoName', String(i + 1)];
    const name = a.name.trim();
    if (names.has(name)) return ['errDupName', name];
    names.add(name);
    const hostsOk = Array.isArray(a.hosts) && a.hosts.every((h) => typeof h === 'string') && a.hosts.some((h) => h.trim());
    if (!hostsOk) return ['errNoHosts', name];
    if (a.home != null && a.home !== '' && !validHome(a.home)) return ['errBadHome', name];
    if (a.single != null && typeof a.single !== 'boolean') return ['errNotList'];
    if (a.match != null && !MODES.includes(a.match)) return ['errNotList'];
  }
  return null;
}
