// Shared by the background worker, the popup and the options page.
// An "app" is a site you use every day: a name, the hosts it lives on,
// its home page, the colour of its tab group and, if `single` is set, one tab for all of its pages.

export const DEFAULT_SETTINGS = {
  dedupeAll: true, // any site: a new tab for a page that is already open switches to it
  homeReuse: true, // your apps: a new tab for the home page switches to the app's open tab on the same host
  groupApps: true, // your apps: their tabs collect in a tab group named after the app
  showBadge: true, // show the number of duplicate tabs on the toolbar icon
};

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

// Hash routes (#/orders/1, #!/x) are different pages in single-page apps; other fragments are anchors.
function isRouteHash(hash) {
  return /^#!?\//.test(hash || '');
}

// Drop an anchor #fragment and a trailing slash, so the same page compares equal.
export function normalize(url) {
  if (!isWeb(url)) return null;
  try {
    const u = new URL(url);
    if (!isRouteHash(u.hash)) u.hash = '';
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
    return u.href;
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
  return apps.find((a) => (a.hosts || []).some((p) => hostMatches(host, p))) || null;
}

export function isHome(url, app) {
  try {
    const u = new URL(url);
    if (u.pathname === '/' && !u.search && !isRouteHash(u.hash)) return true;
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

// Which of several tabs to keep: a pinned one (those are never closed), then the one in view, then the most recently used.
export function pickKeeper(tabs) {
  return [...tabs].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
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
export async function groupTab(tab, app, apps) {
  if (!app || tab.pinned) return false;
  if (tab.groupId !== -1) {
    const current = await chrome.tabGroups.get(tab.groupId).catch(() => null);
    if (current && current.title === app.name) return false;
    if (current && !apps.some((a) => a.name === current.title)) return false;
  }
  const [existing] = await chrome.tabGroups.query({ windowId: tab.windowId, title: app.name });
  if (existing) {
    await chrome.tabs.group({ groupId: existing.id, tabIds: [tab.id] });
    return true;
  }
  const groupId = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
  await chrome.tabGroups.update(groupId, { title: app.name, color: COLORS.includes(app.color) ? app.color : 'grey' });
  return true;
}

// Tabs that may be closed are never pinned or playing sound, and never the last tab of their window
// (closing that would close the window).
function closable(all, candidates) {
  const left = new Map();
  for (const t of all) left.set(t.windowId, (left.get(t.windowId) || 0) + 1);
  const out = [];
  for (const t of candidates) {
    if (t.pinned || t.audible || left.get(t.windowId) < 2) continue;
    left.set(t.windowId, left.get(t.windowId) - 1);
    out.push(t);
  }
  return out;
}

// The tabs "Tidy up" would close: every copy of a page that is open more than once, except the one kept,
// and the extra tabs of an app that is set to one tab.
export function duplicatesToClose(tabs, apps = []) {
  const byKey = new Map();
  const add = (k, t) => {
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(t);
  };
  for (const t of tabs) {
    const key = normalize(t.url);
    if (!key) continue;
    const mode = t.incognito ? 'i' : 'n';
    const app = appOf(t.url, apps);
    if (app?.single) add(`${mode}|app|${app.name}`, t);
    else add(`${mode}|${key}`, t);
  }
  const candidates = [];
  for (const same of byKey.values()) {
    if (same.length < 2) continue;
    const keep = pickKeeper(same);
    candidates.push(...same.filter((t) => t.id !== keep.id));
  }
  return closable(tabs, candidates);
}

// The tabs "Keep one" would close for an app.
export function keepOneTargets(tabs, apps, appName) {
  const mine = tabs.filter((t) => appOf(t.url, apps)?.name === appName);
  if (mine.length < 2) return [];
  const keep = pickKeeper(mine);
  return closable(tabs, mine.filter((t) => t.id !== keep.id));
}

// Close tabs whose page is open twice, then group your apps' tabs.
export async function tidyAll() {
  const { apps, settings } = await loadConfig();
  const toClose = duplicatesToClose(await normalTabs(), apps);
  if (toClose.length) await chrome.tabs.remove(toClose.map((t) => t.id));
  let grouped = 0;
  if (settings.groupApps) {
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
  return { closed: toClose.length, grouped, urls: toClose.map((t) => t.url) };
}

// Keep only one tab of an app open.
export async function keepOne(appName) {
  const { apps } = await loadConfig();
  const toClose = keepOneTargets(await normalTabs(), apps, appName);
  if (toClose.length) await chrome.tabs.remove(toClose.map((t) => t.id));
  return { closed: toClose.length, urls: toClose.map((t) => t.url) };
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
  }
  return null;
}
