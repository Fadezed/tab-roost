import {
  loadConfig, saveApps, validateApps, isWeb, normalize, appOf, isHome, groupTab, focusTab, tidyAll, keepOne, normalTabs,
  duplicatesToClose, closeDuplicates, syncGroupColors, renameGroups, isPaused, UNGROUPED_KEY, LAST_CLOSED_KEY, PAUSED_KEY,
} from './common.js';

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

chrome.runtime.onInstalled.addListener(async (details) => {
  await markExisting();
  await seedLocalApps();
  // First install: open the settings once, with a note that it is already at work and what to add.
  if (details.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('options.html?welcome=1') }).catch(() => {});
});
chrome.runtime.onStartup.addListener(markExisting);

// Main-frame navigations started in each tab. A check that was queued for one navigation
// is dropped if the tab has started another one since, so a tab that moved on is never closed.
const navCount = new Map();
// The navigation number of a tab's first page, until that page's final address has been checked.
const firstNav = new Map();

// The address each tab's newest navigation started with, to match an address Chrome reported before that start.
const navUrl = new Map();
// Tabs we asked to open a page in: resolved when that tab's navigation starts (it did not, if the page there
// asked to stay, for example with unsaved changes).
const navWaiters = new Map();
function navStarts(tabId, ms = 4000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      navWaiters.delete(tabId);
      resolve(false);
    }, ms);
    navWaiters.set(tabId, () => {
      clearTimeout(timer);
      navWaiters.delete(tabId);
      resolve(true);
    });
  });
}

// Tabs the user asked for as they are, never checked against the tabs already open:
// a tab that already showed a page when it was made (duplicated in Chrome, or a closed tab reopened),
// and a page opened again right after its tab was sent back.
const kept = new Set();
// Tabs made behind the page in view (Ctrl/Cmd-click, middle click). They stay "opened in the background"
// for their first page, also if the user switches to them before the check runs.
const behind = new Set();
chrome.tabs.onCreated.addListener((tab) => {
  if (!tab.active) behind.add(tab.id);
  if (!isWeb(tab.url)) return;
  kept.add(tab.id);
  // Also remembered as checked, in case the worker sleeps before this tab loads (a reopened tab can load late).
  queue(async () => {
    const seen = await getSeen();
    if (!seen.has(tab.id)) await setSeen(seen.add(tab.id));
  });
});

// Pages a tab was just sent back for (address -> time). Opening the same page again within a few seconds
// means the copy is wanted, and it stays.
const sentBack = new Map();
const AGAIN_MS = 10000;
function noteSentBack(key) {
  const now = Date.now();
  for (const [k, at] of sentBack) if (now - at >= AGAIN_MS) sentBack.delete(k);
  sentBack.set(key, now);
}
function openedAgain(key) {
  const at = sentBack.get(key);
  if (!at) return false;
  sentBack.delete(key);
  return Date.now() - at < AGAIN_MS;
}

// Pages being brought back by Undo: their tabs are not closed again as duplicates.
let restoring = { urls: [], until: 0 };
function takeRestoring(url) {
  if (Date.now() > restoring.until) return false;
  const i = restoring.urls.indexOf(normalize(url));
  if (i < 0) return false;
  restoring.urls.splice(i, 1);
  return true;
}

// Where a new tab's page should go instead: { tab, load }. `load` means open the page in that tab
// (an app set to one tab); otherwise the tab already shows it and is only switched to.
async function findReuseTarget(tab, url, apps, settings) {
  const byRecent = (a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0);
  const candidates = (await normalTabs()).filter((t) => t.id !== tab.id && t.incognito === tab.incognito && isWeb(t.url));
  const app = appOf(url, apps);

  const key = normalize(url);
  if (settings.dedupeAll || app) {
    const same = candidates.filter((t) => normalize(t.url) === key).sort(byRecent);
    if (same.length) return { tab: same[0], load: false, same: true };
  }
  if (app && !app.single && settings.homeReuse && isHome(url, app)) {
    // Same origin only: an app can span several hosts (one per region or environment) and ports.
    const origin = new URL(url).origin;
    const ofApp = candidates.filter((t) => appOf(t.url, apps) === app && new URL(t.url).origin === origin).sort(byRecent);
    if (ofApp.length) return { tab: ofApp[0], load: false };
  }
  if (app?.single) {
    // Any page of the app goes to its one tab; Back there returns to the page it showed.
    // Pinned tabs and tabs playing sound keep what they show.
    const ofApp = candidates.filter((t) => appOf(t.url, apps) === app && !t.pinned && !t.audible).sort(byRecent);
    if (ofApp.length) return { tab: ofApp[0], load: true };
  }
  return null;
}

// Switch to the tab that is already open (opening the page there if it is an app's one tab) and close this one.
// Returns true if it did.
async function reuseIfPossible(tab, url, apps, settings, nav) {
  if (tab.pinned || kept.has(tab.id)) return false;
  if (await isPaused()) return false;
  const key = normalize(url);
  if (openedAgain(key)) {
    kept.add(tab.id); // also for the second look at this page, once its final address is known
    return false;
  }
  const target = await findReuseTarget(tab, url, apps, settings);
  if (!target) return false;
  const now = await chrome.tabs.get(tab.id).catch(() => null);
  // A tab that is pinned or playing sound by now is never closed.
  if (!now || now.pinned || now.audible || kept.has(tab.id) || navCount.get(tab.id) !== nav) return false;
  const siblings = await chrome.tabs.query({ windowId: now.windowId });
  if (siblings.length < 2) return false; // closing the only tab would close the window
  // Opened behind the page in view (Ctrl/Cmd-click, middle click): only an exact copy is closed,
  // no home page is traded for another tab, and no page is loaded into another tab.
  if (behind.has(tab.id) && !target.same) return false;
  if (!now.active) {
    // Still behind: the user is staying where they are, so nothing is switched to.
    if (!target.same) return false;
    await chrome.tabs.remove(tab.id);
    noteSentBack(key);
    flashBadge();
    return true;
  }
  if (target.load) {
    // Look at the app's tab again: it may have moved on, been pinned or closed since it was picked.
    const there = await chrome.tabs.get(target.tab.id).catch(() => null);
    if (!there || there.pinned || there.audible || there.incognito !== now.incognito || appOf(there.url, apps) !== appOf(url, apps)) return false;
    const started = navStarts(there.id);
    const moved = await chrome.tabs.update(there.id, { url, active: true }).catch(() => null);
    // Close this tab only once the page is on its way in the other one. If that tab kept its page
    // (it asked to stay, or went away), this tab stays with the page.
    if (!moved || !(await started)) return false;
    await chrome.windows.update(moved.windowId, { focused: true });
    noteSentBack(key);
    flashBadge();
    const last = await chrome.tabs.get(tab.id).catch(() => null);
    if (!last || last.pinned || last.audible || navCount.get(tab.id) !== nav) return true;
    await chrome.tabs.remove(tab.id);
    return true;
  }
  await focusTab(target.tab);
  if (navCount.get(tab.id) !== nav) return false;
  await chrome.tabs.remove(tab.id);
  noteSentBack(key);
  flashBadge();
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
  navUrl.set(tabId, url);
  navWaiters.get(tabId)?.();
  queue(async () => {
    const seen = await getSeen();
    if (seen.has(tabId)) return;
    seen.add(tabId);
    await setSeen(seen);
    if (takeRestoring(url) || kept.has(tabId)) return;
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
  let nav = navCount.get(tabId);
  queue(async () => {
    const seen = await getSeen();
    let check = false;
    if (!seen.has(tabId)) {
      // The start of this navigation was not seen: the worker was asleep, or the tab was made with its address
      // (by another extension or app), when Chrome reports the address before the navigation starts.
      // Its first navigation may have started since: count it only if it is that first one, to this address.
      const n = navCount.get(tabId);
      const first = n === nav || (nav === undefined && n === 1 && normalize(navUrl.get(tabId)) === normalize(url));
      nav = n;
      seen.add(tabId);
      await setSeen(seen);
      check = first && !takeRestoring(url) && !kept.has(tabId);
    } else {
      // Only the page the tab first opened, after its redirects, and only if the tab has not moved on.
      check = nav !== undefined && firstNav.get(tabId) === nav;
    }
    firstNav.delete(tabId);
    const tab = await tabInNormalWindow(tabId);
    if (!tab) return;
    const { apps, settings } = await loadConfig();
    if (check && (await reuseIfPossible(tab, url, apps, settings, nav))) return;
    behind.delete(tabId); // its first page has been looked at: from here on it is a tab like any other
    if (settings.groupApps) {
      const app = appOf(url, apps);
      if (app && !(await keptOutOfGroup(tabId, app))) await groupTab(tab, app, apps);
    }
  });
});

// Tabs the user took out of their app's group (tab id -> app name). They are left ungrouped while they stay
// on that app; "Tidy up" groups them again, because that asks for it.
async function getUngrouped() {
  const { [UNGROUPED_KEY]: map } = await chrome.storage.session.get(UNGROUPED_KEY);
  return map || {};
}
// Tabs that left a group a moment ago, before the note about it is written: a grouping task already
// waiting in the queue must not put them straight back.
const justLeft = new Set();
async function keptOutOfGroup(tabId, app) {
  if (justLeft.has(tabId)) return true;
  const map = await getUngrouped();
  if (!(tabId in map)) return false;
  if (map[tabId] === app.name) return true;
  delete map[tabId]; // moved on to another app: group as usual
  await chrome.storage.session.set({ [UNGROUPED_KEY]: map });
  return false;
}
// Tab Roost never takes a tab out of a group, so a tab that leaves one was moved by the user (or pinned).
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.groupId === undefined) return;
  if (changeInfo.groupId === -1) justLeft.add(tabId);
  queue(async () => {
    const map = await getUngrouped();
    if (changeInfo.groupId === -1) {
      justLeft.delete(tabId);
      const { apps } = await loadConfig();
      const app = appOf(tab.url, apps);
      if (!app) return;
      map[tabId] = app.name;
    } else if (tabId in map) {
      delete map[tabId];
    } else {
      return;
    }
    await chrome.storage.session.set({ [UNGROUPED_KEY]: map });
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  navCount.delete(tabId);
  navUrl.delete(tabId);
  firstNav.delete(tabId);
  kept.delete(tabId);
  behind.delete(tabId);
  justLeft.delete(tabId);
  queue(async () => {
    const seen = await getSeen();
    if (seen.delete(tabId)) await setSeen(seen);
    const map = await getUngrouped();
    if (tabId in map) {
      delete map[tabId];
      await chrome.storage.session.set({ [UNGROUPED_KEY]: map });
    }
  });
});

// Bring back the tabs one action closed: only closed tabs with those addresses, never other closed tabs or windows.
async function undoClose(urls, id) {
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
  // The note for the menu is dropped only if it is about these tabs (a single tab closed in the menu has its own Undo).
  const { [LAST_CLOSED_KEY]: last } = await chrome.storage.session.get(LAST_CLOSED_KEY);
  if (id && last?.id === id) await chrome.storage.session.remove(LAST_CLOSED_KEY);
  return { restored, wanted: (urls || []).length };
}

// What the last tidy-up or "keep one" closed, kept for a while so the menu can still offer Undo
// after it was closed, or after the keyboard shortcut was used.
async function remember(result) {
  if (!result?.closed) return result;
  // id: so that Undo for something else (one tab closed in the menu, say) does not drop this note.
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await chrome.storage.session.set({ [LAST_CLOSED_KEY]: { urls: result.urls, at: Date.now(), id } });
  return { ...result, id };
}

chrome.commands.onCommand.addListener((command) => {
  if (command === 'tidy-all') queue(async () => remember(await tidyAll()));
});

// The toolbar menu asks for these, so they run in the same queue as everything else
// and finish even if the menu closes.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  const jobs = {
    tidy: async () => remember(await tidyAll()),
    keepOne: async () => remember(await keepOne(msg.app)),
    // From the list of duplicates in the menu: close them, leave the groups as they are.
    closeDupes: async () => remember(await closeDuplicates()),
    undo: () => undoClose(msg.urls, msg.id),
    // Apps were renamed in the settings: their tab groups follow, then take their colour,
    // and tabs taken out of a group stay out under the new name.
    renamed: async () => {
      const pairs = (msg.pairs || []).filter((p) => Array.isArray(p) && p.length === 2);
      await renameGroups(pairs);
      const to = new Map(pairs.map(([from, name]) => [String(from), String(name)]));
      const map = await getUngrouped();
      let moved = false;
      for (const id of Object.keys(map)) {
        if (!to.has(map[id])) continue;
        map[id] = to.get(map[id]);
        moved = true;
      }
      if (moved) await chrome.storage.session.set({ [UNGROUPED_KEY]: map });
      await syncGroupColors((await loadConfig()).apps);
      return {};
    },
  };
  const job = jobs[msg?.type];
  if (!job) return;
  queue(job).then(sendResponse, (e) => sendResponse({ error: String(e?.message || e) }));
  return true;
});

// Number of duplicate tabs on the toolbar icon, so you know when a tidy-up is worth it.
let badgeTimer;
let flashUntil = 0;
function updateBadgeSoon() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(updateBadge, 400);
}
let pauseTimer;
async function updateBadge() {
  const flashing = () => Date.now() < flashUntil; // the mark below is showing; it calls this again when it is over
  if (flashing()) return;
  const { settings } = await loadConfig();
  const { [PAUSED_KEY]: until } = await chrome.storage.local.get(PAUSED_KEY);
  const paused = typeof until === 'number' && until > Date.now();
  // Show the count again when the pause runs out (if the worker is asleep by then, the next tab event does it).
  clearTimeout(pauseTimer);
  if (paused) pauseTimer = setTimeout(updateBadge, until - Date.now() + 200);
  const dupes = paused ? 0 : duplicatesToClose(await normalTabs()).length;
  if (flashing()) return; // the mark came up while this was looking things up
  if (!settings.showBadge) return chrome.action.setBadgeText({ text: '' });
  chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
  chrome.action.setBadgeBackgroundColor({ color: paused ? '#6b6b6b' : '#b5532b' });
  await chrome.action.setBadgeText({ text: paused ? 'II' : dupes ? String(dupes) : '' });
}
// A short mark on the toolbar icon when Tab Roost sent you back to a tab (or closed a copy opened in the
// background), so the jump has a visible cause. Not shown when the badge is switched off.
const FLASH_MS = 1500;
async function flashBadge() {
  try {
    const { settings } = await loadConfig();
    if (!settings.showBadge) return;
    flashUntil = Date.now() + FLASH_MS;
    chrome.action.setBadgeBackgroundColor({ color: '#b5532b' });
    chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setBadgeText({ text: '\u21A9\uFE0E' });
    setTimeout(updateBadge, FLASH_MS + 50);
  } catch (e) {
    console.warn('Tab Roost:', e);
  }
}
chrome.tabs.onCreated.addListener(updateBadgeSoon);
chrome.tabs.onRemoved.addListener(updateBadgeSoon);
chrome.tabs.onUpdated.addListener((_id, info) => (info.url || info.pinned !== undefined || info.audible !== undefined) && updateBadgeSoon());
chrome.tabs.onAttached.addListener(updateBadgeSoon);
chrome.storage.onChanged.addListener((changes, area) => {
  if (changes.settings || changes.apps || changes.pausedUntil) updateBadgeSoon();
  // A colour changed in the list reaches the groups that are already open.
  if (area === 'sync' && changes.apps) queue(() => syncGroupColors(changes.apps.newValue || []));
});
chrome.runtime.onStartup.addListener(updateBadgeSoon);
chrome.runtime.onInstalled.addListener(updateBadgeSoon);
