import { loadConfig, saveApps, validateApps, isWeb, normalize, appOf, isHome, groupTab, focusTab, tidyAll, keepOne, normalTabs, duplicatesToClose } from './common.js';

// Only the first page a new tab opens is checked against the tabs you already have.
// Later navigation inside that tab (a sign-in round trip, for example) is left alone.
const SEEN_KEY = 'seenTabs';

async function getSeen() {
  const { [SEEN_KEY]: ids } = await chrome.storage.session.get(SEEN_KEY);
  return new Set(ids || []);
}

async function setSeen(set) {
  await chrome.storage.session.set({ [SEEN_KEY]: [...set] });
}

let chain = Promise.resolve();
// All tab work runs one task at a time. Returns the task's result.
function queue(fn) {
  const run = chain.then(fn);
  chain = run.catch((e) => console.warn('Tab Roost:', e));
  return run;
}

// Tabs that are already open when the browser starts or the extension is installed are not touched.
function markExisting() {
  return queue(async () => {
    const seen = await getSeen();
    for (const t of await chrome.tabs.query({})) if (isWeb(t.url) || isWeb(t.pendingUrl)) seen.add(t.id);
    await setSeen(seen);
  });
}

// A copy unpacked for one person can carry its own app list in systems.local.json.
// The store package does not include that file, so this does nothing there.
async function seedLocalApps() {
  const { apps } = await chrome.storage.sync.get('apps');
  if (Array.isArray(apps)) return;
  try {
    const res = await fetch(chrome.runtime.getURL('systems.local.json'));
    if (!res.ok) return;
    const list = await res.json();
    if (!validateApps(list)) await saveApps(list);
  } catch {
    // no local file: start with an empty list
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await markExisting();
  await seedLocalApps();
});
chrome.runtime.onStartup.addListener(markExisting);

// Main-frame navigations started in each tab. A check that was queued for one navigation
// is dropped if the tab has started another one since, so a tab that moved on is never closed.
const navCount = new Map();
// The navigation number of a tab's first page, until that page's final address has been checked.
const firstNav = new Map();

// Pages being brought back by Undo: their tabs are not closed again as duplicates.
let restoring = { urls: [], until: 0 };
function takeRestoring(url) {
  if (Date.now() > restoring.until) return false;
  const i = restoring.urls.indexOf(normalize(url));
  if (i < 0) return false;
  restoring.urls.splice(i, 1);
  return true;
}

async function findReuseTarget(tab, url, apps, settings) {
  const byRecent = (a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0);
  const candidates = (await normalTabs()).filter((t) => t.id !== tab.id && t.incognito === tab.incognito && isWeb(t.url));
  const app = appOf(url, apps);

  const key = normalize(url);
  if (settings.dedupeAll || app) {
    const same = candidates.filter((t) => normalize(t.url) === key).sort(byRecent);
    if (same.length) return same[0];
  }
  if (app && settings.homeReuse && isHome(url, app)) {
    // Same origin only: an app can span several hosts (one per region or environment) and ports.
    const origin = new URL(url).origin;
    const ofApp = candidates.filter((t) => appOf(t.url, apps) === app && new URL(t.url).origin === origin).sort(byRecent);
    if (ofApp.length) return ofApp[0];
  }
  return null;
}

// Switch to the tab that is already open and close this one. Returns true if it did.
async function reuseIfPossible(tab, url, apps, settings, nav) {
  if (tab.pinned) return false;
  const target = await findReuseTarget(tab, url, apps, settings);
  if (!target) return false;
  const now = await chrome.tabs.get(tab.id).catch(() => null);
  if (!now || now.pinned || navCount.get(tab.id) !== nav) return false;
  const siblings = await chrome.tabs.query({ windowId: now.windowId });
  if (siblings.length < 2) return false; // closing the only tab would close the window
  await focusTab(target);
  if (navCount.get(tab.id) !== nav) return false;
  await chrome.tabs.remove(tab.id);
  return true;
}

async function tabInNormalWindow(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return null;
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  return win && win.type === 'normal' ? tab : null; // sign-in pop-ups and other small windows are skipped
}

// First check, before the server redirects: home pages often redirect elsewhere.
chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0 || details.tabId < 0) return;
  if (details.documentLifecycle === 'prerender') return; // address-bar preloading, not a real open
  const { tabId, url } = details;
  const nav = (navCount.get(tabId) || 0) + 1;
  navCount.set(tabId, nav);
  queue(async () => {
    const seen = await getSeen();
    if (seen.has(tabId)) return;
    seen.add(tabId);
    await setSeen(seen);
    if (takeRestoring(url)) return;
    firstNav.set(tabId, nav);
    const tab = await tabInNormalWindow(tabId);
    if (!tab) return;
    const { apps, settings } = await loadConfig();
    if (await reuseIfPossible(tab, url, apps, settings, nav)) firstNav.delete(tabId);
  });
}, { url: [{ schemes: ['http', 'https'] }] });

// Second check with the final address of the first page, then grouping.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo.url || !isWeb(changeInfo.url)) return;
  const url = changeInfo.url;
  const nav = navCount.get(tabId);
  queue(async () => {
    const seen = await getSeen();
    let check = false;
    if (!seen.has(tabId)) {
      // The start of this navigation was not seen (the worker was asleep, for example).
      seen.add(tabId);
      await setSeen(seen);
      check = !takeRestoring(url);
    } else {
      // Only the page the tab first opened, after its redirects, and only if the tab has not moved on.
      check = nav !== undefined && firstNav.get(tabId) === nav;
    }
    firstNav.delete(tabId);
    const tab = await tabInNormalWindow(tabId);
    if (!tab) return;
    const { apps, settings } = await loadConfig();
    if (check && (await reuseIfPossible(tab, url, apps, settings, nav))) return;
    if (settings.groupApps) {
      const app = appOf(url, apps);
      if (app) await groupTab(tab, app, apps);
    }
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  navCount.delete(tabId);
  firstNav.delete(tabId);
  queue(async () => {
    const seen = await getSeen();
    if (seen.delete(tabId)) await setSeen(seen);
  });
});

// Bring back the tabs one action closed: only closed tabs with those addresses, never other closed tabs or windows.
async function undoClose(urls) {
  const want = (urls || []).map(normalize).filter(Boolean);
  restoring = { urls: [...want], until: Date.now() + 15000 };
  let restored = 0;
  for (const s of await chrome.sessions.getRecentlyClosed({ maxResults: 25 })) {
    if (!want.length) break;
    const i = s.tab ? want.indexOf(normalize(s.tab.url)) : -1;
    if (i < 0) continue;
    want.splice(i, 1);
    if (await chrome.sessions.restore(s.tab.sessionId).then(() => true, () => false)) restored++;
  }
  return { restored };
}

chrome.commands.onCommand.addListener((command) => {
  if (command === 'tidy-all') queue(tidyAll);
});

// The toolbar menu asks for these, so they run in the same queue as everything else
// and finish even if the menu closes.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  const jobs = {
    tidy: () => tidyAll(),
    keepOne: () => keepOne(msg.app),
    undo: () => undoClose(msg.urls),
  };
  const job = jobs[msg?.type];
  if (!job) return;
  queue(job).then(sendResponse, (e) => sendResponse({ error: String(e?.message || e) }));
  return true;
});

// Number of duplicate tabs on the toolbar icon, so you know when a tidy-up is worth it.
let badgeTimer;
function updateBadgeSoon() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(updateBadge, 400);
}
async function updateBadge() {
  const { settings } = await loadConfig();
  if (!settings.showBadge) return chrome.action.setBadgeText({ text: '' });
  const dupes = duplicatesToClose(await normalTabs()).length;
  await chrome.action.setBadgeBackgroundColor({ color: '#b5532b' });
  await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text: dupes ? String(dupes) : '' });
}
chrome.tabs.onCreated.addListener(updateBadgeSoon);
chrome.tabs.onRemoved.addListener(updateBadgeSoon);
chrome.tabs.onUpdated.addListener((_id, info) => (info.url || info.pinned !== undefined || info.audible !== undefined) && updateBadgeSoon());
chrome.tabs.onAttached.addListener(updateBadgeSoon);
chrome.storage.onChanged.addListener((changes) => changes.settings && updateBadgeSoon());
chrome.runtime.onStartup.addListener(updateBadgeSoon);
chrome.runtime.onInstalled.addListener(updateBadgeSoon);
