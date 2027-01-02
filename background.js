import {
  loadConfig, saveApps, validateApps, isWeb, normalize, pageKey, jumpTo, modeOf, appOf, isHome, groupTab, focusTab, tidyAll, keepOne,
  normalTabs, duplicatesToClose, closeDuplicates, closeTabs, removeTabs, syncGroupColors, renameGroups, isPaused, inSplit,
  UNGROUPED_KEY, LAST_CLOSED_KEY, LAST_SWITCH_KEY, PAUSED_KEY, SWITCH_NOTE_MS, UNDO_MS,
} from './common.js';

// Only the first page a new tab opens is checked against the tabs you already have.
// Later navigation inside that tab (a sign-in round trip, for example) is left alone.
const SEEN_KEY = 'seenTabs';

async function getSeen() {
  const { [SEEN_KEY]: ids } = await chrome.storage.session.get(SEEN_KEY);
  if (ids) return new Set(ids);
  // The first look since the browser started. Its tabs from last time are back by now, and one of them can start
  // loading before onStartup is reported (below): they were all there before, none of them is a new tab.
  const seen = new Set((await chrome.tabs.query({})).filter((t) => isWeb(t.url) || isWeb(t.pendingUrl)).map((t) => t.id));
  await setSeen(seen);
  return seen;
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
  // First install: open the settings once, with a short tour (see it work, pin the icon, add your sites).
  // An update never opens a tab.
  if (details.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('options.html?welcome=1') }).catch(() => {});
});
chrome.runtime.onStartup.addListener(markExisting);

// Main-frame navigations started in each tab. A check that was queued for one navigation
// is dropped if the tab has started another one since, so a tab that moved on is never closed.
const navCount = new Map();
// The navigation number of a tab's first page, until that page's final address has been checked.
const firstNav = new Map();

// The address a tab's first navigation started with, until that page's final address has been looked at:
// when the server sent the tab on from there, both are checked (see tabs.onUpdated below).
const navUrl = new Map();
// A tab we asked to open a page in: { started, cancel }. started resolves with the number of that navigation when
// it starts there, or with 0 if it does not (the page there asked to stay, for example with unsaved changes).
// Only a navigation to that very address counts (as Chrome spells it); another one of that tab is not taken for it.
// onStart(nav) runs the moment it starts, before anything else about that navigation can be reported.
// cancel(): no longer waited for (the tab could not be asked).
const navWaiters = new Map();
function navStarts(tabId, url, onStart, ms = 4000) {
  let want;
  try {
    want = new URL(url).href;
  } catch {
    return { started: Promise.resolve(0), cancel() {} };
  }
  let cancel;
  const started = new Promise((resolve) => {
    const stop = (nav) => {
      clearTimeout(timer);
      if (navWaiters.get(tabId) === hit) navWaiters.delete(tabId);
      resolve(nav);
    };
    const hit = (begun, nav) => {
      if (begun !== want) return;
      onStart?.(nav);
      stop(nav);
    };
    const timer = setTimeout(() => stop(0), ms);
    cancel = () => stop(0);
    navWaiters.set(tabId, hit);
  });
  return { started, cancel };
}

// Tabs whose address has changed inside their page (history.pushState, a #place) since their latest navigation
// began: someone, or the page itself, has moved on in there. A check still waiting for such a tab is dropped.
const stepped = new Set();
const inPage = (d) => {
  if (d.frameId !== 0 || d.tabId < 0 || d.documentLifecycle === 'prerender') return;
  stepped.add(d.tabId);
  landings.get(d.tabId)?.(d);
};
chrome.webNavigation.onHistoryStateUpdated.addListener(inPage);
chrome.webNavigation.onReferenceFragmentUpdated.addListener(inPage);

// The next page a tab lands on, in another document or at another place of the same one: { url, back }, back:
// it got there by Back or Forward. null if it has not moved within `ms`. cancel(): no longer waited for.
const landings = new Map();
function nextLanding(tabId, ms) {
  let cancel;
  const landed = new Promise((resolve) => {
    const stop = (to) => {
      clearTimeout(timer);
      if (landings.get(tabId) === hit) landings.delete(tabId);
      resolve(to);
    };
    const hit = (d) => stop({ url: d.url, back: (d.transitionQualifiers || []).includes('forward_back') });
    const timer = setTimeout(() => stop(null), ms);
    cancel = () => stop(null);
    landings.set(tabId, hit);
  });
  return { landed, cancel };
}

// Tabs the user asked for as they are, never checked against the tabs already open:
// a tab that already showed a page when it was made (duplicated in Chrome, or a closed tab reopened),
// a page opened again right after its tab was sent back, and a page opened with "Open it anyway" in the menu.
const kept = new Set();
// Tabs made behind the page in view (Ctrl/Cmd-click, middle click). They stay "opened in the background"
// for their first page, also if the user switches to them before the check runs.
const behind = new Set();
// When each tab was made, until its first page has been looked at: two opens within a second are a double click.
const born = new Map();
chrome.tabs.onCreated.addListener((tab) => {
  born.set(tab.id, Date.now());
  if (!tab.active) behind.add(tab.id);
  if (!isWeb(tab.url)) return;
  kept.add(tab.id);
  // Also remembered as checked, in case the worker sleeps before this tab loads (a reopened tab can load late).
  queue(async () => {
    const seen = await getSeen();
    if (!seen.has(tab.id)) await setSeen(seen.add(tab.id));
  });
});

// Pages a tab was just sent back for: address -> { born: when that tab was made, at: when it was sent back }.
// Opening the same page again within ten seconds of being sent back means the copy is wanted, and it stays.
// "Again" is a tab made after the other one was sent back: one made before that (the link clicked a second time
// while the first tab was still waiting for its page) has seen no switch to answer. And a tab made within a
// second of the one that was sent back is the second half of a double click: still one open, no such wish.
// All counted from when the tabs were made, not from when their turn came here.
// An open is known by every address it has (the one it started with, the one the server sent it on to), and
// with "only the current window" by its window as well.
const sentBack = new Map();
const AGAIN_MS = 10000;
const DOUBLE_MS = 1000;
const againKeys = (urls, windowId, settings) => [...new Set(urls.map(normalize).filter(Boolean))].map((k) => `${settings.thisWindow ? windowId : ''}|${k}`);
function noteSentBack(keys, bornAt) {
  const at = Date.now();
  for (const key of keys) {
    if (sentBack.has(key)) continue; // the second half of a double click does not start the ten seconds again
    const note = { born: bornAt || at, at };
    sentBack.set(key, note);
    // Forgotten when the ten seconds are over (or with the worker, if that sleeps first).
    setTimeout(() => sentBack.get(key) === note && sentBack.delete(key), AGAIN_MS);
  }
}
function openedAgain(keys, bornAt) {
  const made = bornAt || Date.now();
  let again = false;
  for (const key of keys) {
    const note = sentBack.get(key);
    if (note && made - note.born >= DOUBLE_MS && made >= note.at && made - note.at < AGAIN_MS) again = true;
  }
  if (again) for (const key of keys) sentBack.delete(key); // the wish is used up
  return again;
}

// What the last switch did, kept for half a minute: the menu says so and offers to open the page after all.
// from: the address asked for and where its tab was; to: the tab that was shown instead;
// kind: 'switched' (you were taken to the open tab), 'closed' (a copy opened in the background was closed),
// 'loaded' (the page was opened in the app's one tab); gave: the address `to` was given, if it was given one,
// and was: the address it showed before that.
// id: names this note, so the menu's button stands for the switch it showed and no other.
async function noteSwitch(note, give = null) {
  const at = Date.now();
  const id = `${at}-${Math.random().toString(36).slice(2, 8)}`;
  if (give) give.id = id;
  given = give;
  await chrome.storage.session.set({ [LAST_SWITCH_KEY]: { ...note, at, id } }).catch(() => {});
  setTimeout(() => queue(dropOldNotes).catch(() => {}), SWITCH_NOTE_MS + 500); // if the worker is still awake by then
}
// The tab that was last given a page or a place in its page, for the menu's offer to take that back:
// { to, nav: which of its navigations that was, landed: the address it ended up on (after redirects), id: the note's }.
// In memory only and no longer than the note. It is the proof that the tab is still where this put it: without
// it (the worker slept in between) the tab is left as it is.
let given = null;
chrome.webNavigation.onCommitted.addListener((d) => {
  if (d.frameId !== 0) return;
  if (given && d.tabId === given.to && !given.landed && navCount.get(d.tabId) === given.nav) given.landed = d.url;
  landings.get(d.tabId)?.(d);
});

// Where a new tab's page should go instead: { tab, same, exact, twin, load }.
// same: the tab already shows that page (for an app matched by document, maybe under another ?query or #place);
// exact: under the very same address; twin: a tab that shows it under the very same address, if there is one
// (`tab` is another one when a tab in this window shows the document under a different address);
// load: open the page in that tab (an app set to one tab).
// On its way to another page: what it shows now is no longer a place to send anyone.
const leaving = (t) => !!t.pendingUrl && normalize(t.pendingUrl) !== normalize(t.url);
// A tab of this app that is staying with it (not on its way to some other site).
const staysWith = (t, app, apps) => appOf(t.url, apps) === app && (!t.pendingUrl || appOf(t.pendingUrl, apps) === app);
// A tab that an app set to one tab can take a page in: one of its own that is staying with it. Pinned tabs,
// tabs playing sound and the two halves of a split view keep what they show.
const loadable = (t, app, apps) => staysWith(t, app, apps) && !t.pinned && !t.audible && !inSplit(t);

// noLoad: leave out "open the page in the app's one tab".
async function findReuseTarget(tab, url, apps, settings, noLoad = false) {
  const app = appOf(url, apps);
  const mode = modeOf(app);
  if (mode === 'off') return null; // this site may be open as often as you like
  const here = (t) => (t.windowId === tab.windowId ? 1 : 0);
  // A tab in the same window first, then the most recently used: you stay in the window you are in if you can.
  const order = (a, b) => here(b) - here(a) || (b.lastAccessed || 0) - (a.lastAccessed || 0);
  const candidates = (await normalTabs()).filter((t) => t.id !== tab.id && t.incognito === tab.incognito && isWeb(t.url) && (!settings.thisWindow || here(t)));

  const key = pageKey(url, apps);
  if (key && (settings.dedupeAll || app)) {
    const same = candidates.filter((t) => !leaving(t) && pageKey(t.url, apps) === key).sort(order);
    if (same.length) {
      const twins = same.filter((t) => normalize(t.url) === normalize(url));
      // Of several tabs in the window that comes first, one under the very same address is the one to show.
      const best = twins.find((t) => here(t) === here(same[0])) || same[0];
      return { tab: best, same: true, exact: twins.includes(best), twin: twins[0] || null };
    }
  }
  if (app && mode !== 'site' && settings.homeReuse && isHome(url, app)) {
    // Same origin only: an app can span several hosts (one per region or environment) and ports.
    const origin = new URL(url).origin;
    const ofApp = candidates.filter((t) => staysWith(t, app, apps) && new URL(t.url).origin === origin).sort(order);
    if (ofApp.length) return { tab: ofApp[0] };
  }
  if (mode === 'site' && !noLoad) {
    // Any page of the app goes to its one tab; Back there returns to the page it showed.
    const ofApp = candidates.filter((t) => loadable(t, app, apps)).sort(order);
    if (ofApp.length) return { tab: ofApp[0], load: true };
  }
  return null;
}

// Switch to the tab that is already open (opening the page there if it is an app's one tab) and close this one.
// Returns true if it did. opt:
//   sameOnly  only for a tab that already shows this page (no home page traded, nothing loaded)
//   noLoad    the page is not opened in another tab on account of this address
//   shows     the address this tab's page arrived at, where that is known: it is closed only while it shows just that
//   also      the other addresses of this same open (the one it started with, the one the server sent it on to)
async function reuseIfPossible(tab, url, apps, settings, nav, opt = {}) {
  if (tab.pinned || kept.has(tab.id)) return false;
  if (await isPaused()) return false;
  // Asked for again right after being sent back: decided once for this open, whichever of its addresses says so.
  const keys = againKeys([url, ...(opt.also || [])], tab.windowId, settings);
  const bornAt = born.get(tab.id); // read now: it is forgotten with the tab
  if (openedAgain(keys, bornAt)) {
    kept.add(tab.id); // also for the later looks at this tab
    return false;
  }
  const target = await findReuseTarget(tab, url, apps, settings, opt.noLoad);
  if (!target || (opt.sameOnly && !target.same)) return false;
  const now = await mayClose(tab.id, nav, opt.shows);
  if (!now) return false;
  // Opened behind the page in view (Ctrl/Cmd-click, middle click), or no longer in view: only a copy under the
  // very same address is closed, no home page is traded for another tab, and nothing is opened or moved in another tab.
  const strict = behind.has(tab.id) || !now.active;
  const pick = strict ? target.twin : target.tab;
  if (!pick) return false;
  const key = normalize(url);
  const app = appOf(url, apps);
  const from = { url, windowId: now.windowId, index: now.index };
  const sent = () => noteSentBack(keys, bornAt);
  // Look at the other tab again: it may have moved on, been pinned or closed since it was picked.
  const there = await chrome.tabs.get(pick.id).catch(() => null);
  if (!there || there.incognito !== now.incognito || (settings.thisWindow && there.windowId !== now.windowId)) return false;
  if (!now.active) {
    // Still behind: the user is staying where they are, so nothing is switched to. The copy goes only while
    // the other tab still shows that very address and is not on its way elsewhere.
    if (leaving(there) || normalize(there.url) !== key) return false;
    if (!(await mayClose(tab.id, nav, opt.shows))) return false;
    await removeTabs([tab.id]);
    sent();
    await noteSwitch({ ...from, to: there.id, kind: 'closed' });
    flashBadge();
    return true;
  }
  if (target.load) {
    if (!loadable(there, app, apps)) return false;
    // Noted the moment the page starts there, so where it ends up (after redirects) is not missed.
    let mine = null;
    const wait = navStarts(there.id, url, (n) => {
      mine = { to: there.id, nav: n, landed: null };
      given = mine;
    });
    const moved = await chrome.tabs.update(there.id, { url, active: true }).catch(() => null);
    if (!moved) wait.cancel();
    // Close this tab only once the page is on its way in the other one. If that tab kept its page
    // (it asked to stay, or went away), this tab stays with the page.
    const startedNav = await wait.started;
    if (!startedNav) return false;
    await chrome.windows.update(moved.windowId, { focused: true }).catch(() => {});
    if (navCount.get(there.id) !== startedNav) {
      // Something took that tab elsewhere in the same moment: the page stays here, in view again.
      given = null;
      await focusTab(now).catch(() => {});
      return false;
    }
    sent();
    await noteSwitch({ ...from, to: there.id, kind: 'loaded', gave: url, was: there.url }, mine);
    flashBadge();
    if (await mayClose(tab.id, nav, opt.shows)) await removeTabs([tab.id]);
    return true;
  }
  // The other tab must still show that page and not be leaving it (for a home page: still be staying with the app).
  const stays = (t) => (target.same ? !leaving(t) && pageKey(t.url, apps) === pageKey(url, apps) : staysWith(t, app, apps));
  if (!stays(there)) return false;
  if (!(await mayClose(tab.id, nav, opt.shows))) return false;
  await focusTab(there);
  // One more look at both, now that the other tab is in view: this one goes only if neither has changed meanwhile.
  const [mine, other] = await Promise.all([mayClose(tab.id, nav, opt.shows), chrome.tabs.get(there.id).catch(() => null)]);
  if (!mine || !other || !stays(other)) {
    // One of the two has changed after all (the other tab is off elsewhere, or this one has moved on): this tab
    // stays, and it is the one in view again.
    await focusTab(now).catch(() => {});
    return false;
  }
  await removeTabs([tab.id]);
  // An app matched by document: its tab goes to the place the link points at. Only the #part changes,
  // so nothing loads and nothing typed there is lost; Back returns to where it was. Only while the tab is
  // still exactly where it was a moment ago: one that has moved on is not taken back to this page.
  let jumped = null;
  if (target.same && !strict && !target.exact) {
    const jump = jumpTo(there.url, url);
    const cur = jump ? await chrome.tabs.get(there.id).catch(() => null) : null;
    if (cur && cur.url === there.url && !cur.pendingUrl && (await chrome.tabs.update(there.id, { url: jump }).catch(() => null))) jumped = jump;
  }
  sent();
  if (jumped) await noteSwitch({ ...from, to: there.id, kind: 'switched', gave: jumped, was: there.url }, { to: there.id, nav: navCount.get(there.id), landed: jumped });
  else await noteSwitch({ ...from, to: there.id, kind: 'switched' });
  flashBadge();
  return true;
}

// The last look at a new tab before it is closed, or before anything is done on its account: the tab as it is
// now, or null if it has to stay. It stays if it is gone, pinned, playing sound or half of a split view by now,
// kept on purpose, on another navigation than the one that was looked at, moved on inside its page, or the only
// tab left in its window. shows: the address its page arrived at, where that is known. It must still show just
// that and not be on its way elsewhere.
async function mayClose(tabId, nav, shows) {
  const t = await chrome.tabs.get(tabId).catch(() => null);
  if (!t || t.pinned || t.audible || inSplit(t) || kept.has(tabId) || navCount.get(tabId) !== nav || stepped.has(tabId)) return null;
  if (shows && (t.url !== shows || (t.pendingUrl && t.pendingUrl !== shows))) return null;
  return (await chrome.tabs.query({ windowId: t.windowId })).length > 1 ? t : null;
}

async function tabInNormalWindow(tabId) {
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return null;
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  return win && win.type === 'normal' ? tab : null; // sign-in pop-ups and other small windows are skipped
}

// A look at a new tab that only gets its turn this long after the event it is about is dropped: by then the tab
// may be in use. (Looks normally follow within a few hundredths of a second; they wait longer only behind a
// page that is asked to make room and does not answer.)
const LATE_MS = 3000;

// A page's arrival can be reported a moment before the start of its navigation (see tabs.onUpdated below). The
// look at the arrival waits for that start to be reported, so the navigation has its number before anything is
// decided on it: resolves when one has been reported for the tab, or after `ms`.
const navAwaited = new Map();
function navReported(tabId, ms) {
  if (navCount.has(tabId)) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (navAwaited.get(tabId) === done) navAwaited.delete(tabId);
      resolve();
    };
    const timer = setTimeout(done, ms);
    navAwaited.set(tabId, done);
  });
}

// First check, before the server redirects: home pages often redirect elsewhere.
chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0 || details.tabId < 0) return;
  if (details.documentLifecycle === 'prerender') return; // address-bar preloading, not a real open
  const { tabId, url } = details;
  const at = Date.now();
  const nav = (navCount.get(tabId) || 0) + 1;
  navCount.set(tabId, nav);
  stepped.delete(tabId);
  if (nav === 1) navUrl.set(tabId, url);
  else navUrl.delete(tabId);
  navWaiters.get(tabId)?.(url, nav);
  navAwaited.get(tabId)?.();
  queue(async () => {
    try {
      const seen = await getSeen();
      if (seen.has(tabId)) return;
      seen.add(tabId);
      await setSeen(seen);
      if (kept.has(tabId)) return;
      firstNav.set(tabId, nav);
      if (Date.now() - at > LATE_MS) return;
      const tab = await tabInNormalWindow(tabId);
      if (!tab) return;
      const { apps, settings } = await loadConfig();
      if (await reuseIfPossible(tab, url, apps, settings, nav)) firstNav.delete(tabId);
    } finally {
      // The start address is only needed when the page's arrival is reported first (see tabs.onUpdated below), and
      // that job has run by now. So no address is held for a tab once it has had its turn here.
      navUrl.delete(tabId);
    }
  });
}, { url: [{ schemes: ['http', 'https'] }] });

// Second check with the final address of the first page, then grouping.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo.url || !isWeb(changeInfo.url)) return;
  const url = changeInfo.url;
  const at = Date.now();
  let nav = navCount.get(tabId);
  queue(async () => {
    const seen = await getSeen();
    let check = false;
    let begun = null;
    if (!seen.has(tabId)) {
      // The start of this navigation was not seen. That is the usual order for a tab that is made with its
      // address (a link from another program, Ctrl/Cmd-click, a bookmark, another extension): Chrome reports the
      // page's final address here first and the start of the navigation right after it. Or the worker was asleep.
      // The one navigation reported for the tab since then is that first one. "Right after" can be after this job
      // has begun, so it waits a moment for that report: without it the navigation would have no number here, and
      // would look like another one as soon as the report came in.
      await navReported(tabId, 150);
      const n = navCount.get(tabId);
      const first = n === nav || (nav === undefined && n === 1);
      // The address it started with, if the server sent it on from there (a link to an app's home page often is).
      if (first && n === 1 && normalize(navUrl.get(tabId)) !== normalize(url)) begun = navUrl.get(tabId) || null;
      nav = n;
      seen.add(tabId);
      await setSeen(seen);
      check = first && !kept.has(tabId);
    } else {
      // Only the page the tab first opened, after its redirects, and only if the tab has not moved on.
      check = nav !== undefined && firstNav.get(tabId) === nav;
    }
    if (Date.now() - at > LATE_MS) check = false;
    firstNav.delete(tabId);
    navUrl.delete(tabId); // no longer needed: no address is held for a tab whose first page has been looked at
    const tab = await tabInNormalWindow(tabId);
    if (!tab) return;
    const { apps, settings } = await loadConfig();
    // The page has arrived: this tab is closed only while it still shows the address it arrived at.
    const opt = { shows: url, also: begun ? [begun] : [] };
    if (check && begun) {
      // Both ends of a redirect are known here. A tab that already shows the page it ended on comes first; then
      // the app's tab, if the address it started with is the app's home page. The page is here already, so
      // nothing is asked for a second time under the address it started with: an app set to one tab takes it
      // under the address it ended on, in the look that follows.
      if (await reuseIfPossible(tab, url, apps, settings, nav, { ...opt, sameOnly: true })) return;
      if (await reuseIfPossible(tab, begun, apps, settings, nav, { shows: url, also: [url], noLoad: true })) return;
    }
    if (check && (await reuseIfPossible(tab, url, apps, settings, nav, opt))) return;
    behind.delete(tabId); // its first page has been looked at: from here on it is a tab like any other
    born.delete(tabId);
    if (settings.groupApps) {
      const app = appOf(url, apps);
      if (app && !(await keptOutOfGroup(tabId, app)) && (await groupTab(tab, app, apps))) {
        // The tab in view joined a group: with "collapse the others" that is now the group in use.
        if (settings.collapseOthers && tab.active) await collapseOthers(tab.windowId);
      }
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

// The list changed: every open tab that now belongs to another app than before (a new app, an app that covers
// other hosts now, or the app that takes over from one that was removed) is grouped at once, as if it had just
// loaded, instead of waiting for its next page. An app that was only renamed is left to renameGroups, and tabs
// the user took out of their group stay out. `before`: the list as it was.
const hostsOf = (app) => JSON.stringify((app.hosts || []).map((h) => String(h).trim().toLowerCase()).filter(Boolean).sort());
async function groupNewApps(before) {
  const { apps, settings } = await loadConfig(); // as it is now: it may have changed again while this waited
  if (!settings.groupApps) return;
  const known = [...apps, ...before]; // the group of an app that was just removed is not one the user made
  let any = false;
  for (const t of await normalTabs()) {
    const app = appOf(t.url, apps);
    if (!app) continue;
    const was = appOf(t.url, before);
    // The same app as before, or the same hosts under a name that is new to the list: renamed, not replaced.
    // (Two apps that list the same hosts: when the first goes, the second was there before, and takes the tabs.)
    if (was && hostsOf(was) === hostsOf(app) && (was.name === app.name || !before.some((b) => b.name === app.name))) continue;
    if (await keptOutOfGroup(t.id, app)) continue;
    // As the tab is now: it may have gone on to another page while the ones before it were grouped.
    const cur = await chrome.tabs.get(t.id).catch(() => null);
    if (!cur || appOf(cur.url, apps) !== app) continue;
    if (await groupTab(cur, app, apps, known).catch((e) => console.warn('Tab Roost: could not group a tab', e))) any = true;
  }
  if (any && settings.collapseOthers) await collapseEverywhere();
}

// With "collapse the groups you are not using": in a window, every group is collapsed except the one that
// holds the tab in view (and the other half of its split view). Chrome opens a collapsed group by itself
// when one of its tabs comes into view; a group the tab in view was moved into is opened here.
async function groupsInUse(windowId) {
  const all = await chrome.tabs.query({ windowId });
  const active = all.find((t) => t.active);
  if (!active) return null;
  const inUse = new Set([active.groupId]);
  if (inSplit(active)) for (const t of all) if (t.splitViewId === active.splitViewId) inUse.add(t.groupId);
  return inUse;
}
async function collapseOthers(windowId) {
  let inUse = await groupsInUse(windowId);
  if (!inUse) return;
  for (const g of await chrome.tabGroups.query({ windowId })) {
    if (g.collapsed === !inUse.has(g.id)) continue;
    if (!inUse.has(g.id)) {
      // About to close a group: look once more, the user may have stepped into it this very moment.
      inUse = (await groupsInUse(windowId)) || inUse;
      if (inUse.has(g.id)) continue;
    }
    // Refused while a tab is being dragged: the next switch sets it right.
    await chrome.tabGroups.update(g.id, { collapsed: !inUse.has(g.id) }).catch(() => {});
  }
  // And should the tab in view have ended up in a closed group after all, that group is opened again.
  const now = await groupsInUse(windowId);
  if (!now) return;
  for (const g of await chrome.tabGroups.query({ windowId, collapsed: true })) {
    if (now.has(g.id)) await chrome.tabGroups.update(g.id, { collapsed: false }).catch(() => {});
  }
}
async function collapseEverywhere() {
  for (const w of await chrome.windows.getAll({ windowTypes: ['normal'] })) await collapseOthers(w.id);
}
// One look per window, however fast the tabs are switched: it reads what is in view when its turn comes.
const collapseWaiting = new Set();
chrome.tabs.onActivated.addListener(({ windowId }) => {
  if (collapseWaiting.has(windowId)) return;
  collapseWaiting.add(windowId);
  queue(async () => {
    collapseWaiting.delete(windowId);
    const { settings } = await loadConfig();
    if (settings.collapseOthers) await collapseOthers(windowId);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  navCount.delete(tabId);
  navUrl.delete(tabId);
  firstNav.delete(tabId);
  kept.delete(tabId);
  behind.delete(tabId);
  born.delete(tabId);
  stepped.delete(tabId);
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

// Chrome can give a tab another id when it puts the tab to sleep to save memory. It is still the same tab: when it
// wakes up and loads its page, it is not a new one.
chrome.tabs.onReplaced.addListener((addedId, removedId) => {
  if (kept.delete(removedId)) kept.add(addedId);
  for (const m of [navCount, navUrl, firstNav, behind, born, stepped, justLeft]) m.delete(removedId);
  queue(async () => {
    const seen = await getSeen();
    const known = seen.delete(removedId);
    const tab = await chrome.tabs.get(addedId).catch(() => null);
    if (known || isWeb(tab?.url)) seen.add(addedId);
    await setSeen(seen);
    const map = await getUngrouped();
    if (removedId in map) {
      map[addedId] = map[removedId];
      delete map[removedId];
      await chrome.storage.session.set({ [UNGROUPED_KEY]: map });
    }
  });
});

// One step back in a tab that this extension took on from `was` and that still shows `from`. Chrome's Back passes
// over a page the user never clicked or typed in when an extension took the tab on from it, and lands further
// back: `was` is then opened in the tab again (nothing was typed there to lose).
// Only what Back itself did is followed up. If the tab lands somewhere by other means in that moment (the user,
// the page), or does not move, it is left as it is.
// Not run in the queue: it waits for the page, and it looks at the tab again before each thing it does.
async function stepBack(tabId, from, was) {
  const { landed, cancel } = nextLanding(tabId, 4000);
  const went = await chrome.tabs.goBack(tabId).then(() => true, () => false);
  if (!went) cancel(); // nothing to go back to
  const to = await landed;
  if (went && (!to || !to.back)) return;
  if (to && normalize(to.url) === normalize(was)) return; // back on the page it showed
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || tab.pendingUrl || tab.url !== (to ? to.url : from) || !isWeb(was)) return;
  await chrome.tabs.update(tabId, { url: was }).catch(() => {});
}

// Bring back the tabs one action closed. list: [{ url, windowId, index, sid }] as closeTabs() noted them.
// A tab with a `sid` comes back from Chrome's list of recently closed tabs, as it was (its history, its group):
// that entry is the very tab that was closed, never another one with the same address. A tab without one, or
// whose entry is gone by now, is opened again by its address, where it was.
// id: the action. A second Undo for the same action does nothing, so no tab comes back twice; the ids of the
// last few actions that were undone are kept for the session, so that holds after the worker has slept too.
const UNDONE_KEY = 'undone';
async function undoClose(list, id) {
  const { [UNDONE_KEY]: used = [] } = await chrome.storage.session.get(UNDONE_KEY);
  if (id && used.includes(id)) return { restored: 0, wanted: 0, again: true };
  if (id) await chrome.storage.session.set({ [UNDONE_KEY]: [...used, id].slice(-20) });
  const want = (Array.isArray(list) ? list : []).filter((x) => x && normalize(x.url));
  // The tabs that come back stay as they are: these very tabs, by their ids, are not checked against the tabs
  // that are open. (A tab opened by hand for the same address in the meantime still is.)
  const seen = await getSeen();
  const came = new Set();
  const back = (tab) => {
    kept.add(tab.id);
    seen.add(tab.id);
    came.add(tab.id);
  };
  // Chrome brings a tab back in front, one after the other. Undo puts tabs back, it does not take you anywhere:
  // afterwards each window shows the tab it showed, and the window you were in is in front. Only the tab in view
  // that was closed from its row in the menu comes back in view (`inView`).
  const views = (want.length ? await chrome.tabs.query({ active: true }) : []).filter((v) => !want.some((x) => x.inView && x.windowId === v.windowId));
  const front = views.length ? await chrome.windows.getLastFocused().catch(() => null) : null;
  const left = [];
  let restored = 0;
  for (const x of want) {
    const session = x.sid ? await chrome.sessions.restore(String(x.sid)).catch(() => null) : null;
    if (!session) {
      left.push(x);
      continue;
    }
    if (session.tab) back(session.tab);
    restored++;
  }
  left.sort((a, b) => (a.index || 0) - (b.index || 0));
  for (const x of left) {
    const props = { url: x.url, active: !!x.inView };
    const tab = await chrome.tabs.create({ ...props, windowId: x.windowId, index: x.index })
      .catch(() => chrome.tabs.create(props)) // its window is gone: in the current one
      .catch(() => null);
    if (!tab) continue;
    back(tab);
    restored++;
  }
  await setSeen(seen);
  for (const v of views) {
    const [now] = await chrome.tabs.query({ active: true, windowId: v.windowId }).catch(() => []);
    if (now && came.has(now.id)) await chrome.tabs.update(v.id, { active: true }).catch(() => {});
  }
  if (front && (await chrome.windows.getLastFocused().catch(() => front)).id !== front.id) await chrome.windows.update(front.id, { focused: true }).catch(() => {});
  // The menu closes as soon as another tab comes in front, so its icon says how many came back.
  if (restored) flashBadge(`+${restored}`);
  // The note for the menu is dropped only if it is about these tabs (a single tab closed in the menu has its own Undo).
  const { [LAST_CLOSED_KEY]: last } = await chrome.storage.session.get(LAST_CLOSED_KEY);
  if (id && last?.id === id) await chrome.storage.session.remove(LAST_CLOSED_KEY);
  return { restored, wanted: want.length };
}

// What the last tidy-up, "keep one" or "close duplicates" closed, kept for a minute so the menu can still offer
// Undo after it was closed, or after the keyboard shortcut was used.
// id: names the action, so that Undo for something else (one tab closed in the menu, say) does not drop this note.
const stamp = (result) => {
  const at = Date.now();
  return { ...result, at, id: `${at}-${Math.random().toString(36).slice(2, 8)}` };
};
async function remember(result) {
  if (!result?.closed) return result;
  const noted = stamp(result);
  await chrome.storage.session.set({ [LAST_CLOSED_KEY]: { tabs: noted.tabs, at: noted.at, id: noted.id } });
  setTimeout(() => queue(dropOldNotes).catch(() => {}), UNDO_MS + 500); // if the worker is still awake by then
  return noted;
}

// A tidy-up may have grouped the tab in view: with "collapse the others", the groups follow.
async function tidy() {
  const result = await remember(await tidyAll());
  if ((await loadConfig()).settings.collapseOthers) await collapseEverywhere();
  return result;
}

chrome.commands.onCommand.addListener((command) => {
  if (command === 'tidy-all') queue(tidy);
});

// The toolbar menu and the settings page ask for these, so they run in the same queue as everything else
// and finish even if the menu closes.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  const jobs = {
    tidy,
    // Only the tabs the menu listed when it asked are closed, and only while they still show what it listed.
    keepOne: async () => remember(await keepOne(msg.app, msg.only)),
    // From a list of duplicates (in the menu, in the intro): close those, leave the groups as they are.
    closeDupes: async () => remember(await closeDuplicates(msg.only)),
    // One tab, closed from its row in the menu: the tab that row stood for, while it still shows the page the row
    // named. Not kept as a note: its Undo is offered right there.
    closeTab: async () => {
      const tab = await chrome.tabs.get(msg.id).catch(() => null);
      const still = !!tab && (!msg.url || tab.url === msg.url);
      if (!still) return stamp({ closed: 0, tabs: [] });
      const { closed, tabs } = await closeTabs([tab]);
      return stamp({ closed, tabs: tabs.map((x) => ({ ...x, inView: tab.active })) });
    },
    undo: () => undoClose(msg.tabs, msg.id),
    // Notes whose time is over are dropped (the menu asks when it opens).
    forget: async () => {
      await dropOldNotes();
      return {};
    },
    // The page a tab was just sent back for, opened after all. This tab stays, whatever is open already.
    // id: the note the menu showed. Not acted on if another switch has replaced that note, or long after its time.
    openAnyway: async () => {
      const { [LAST_SWITCH_KEY]: last } = await chrome.storage.session.get(LAST_SWITCH_KEY);
      if (!last || !isWeb(last.url) || !msg.id || msg.id !== last.id || Date.now() - last.at > SWITCH_NOTE_MS + 15000) return { opened: false };
      const props = { url: last.url, active: last.kind !== 'closed' };
      const tab = await chrome.tabs.create({ ...props, windowId: last.windowId, index: last.index })
        .catch(() => chrome.tabs.create(props)) // its window is gone: in the current one
        .catch(() => null);
      if (!tab) return { opened: false, failed: true }; // the note stays, so it can be asked for again
      kept.add(tab.id);
      await setSeen((await getSeen()).add(tab.id));
      await chrome.storage.session.remove(LAST_SWITCH_KEY);
      const mine = given && given.id === last.id ? given : null;
      given = null;
      // The ten seconds for this page are used up with it: the next open is sent back as usual.
      const page = `|${normalize(last.url)}`;
      for (const key of [...sentBack.keys()]) if (key.endsWith(page)) sentBack.delete(key);
      if (last.gave && mine?.landed) {
        // The tab that was given the page (or a place in it) goes back to what it showed. Only on proof that it
        // is still exactly where that put it: the same navigation, the very address it ended up on, nothing on its
        // way. After one more step there, inside the page or away from it, while the page is still on its way,
        // or when the proof is gone (the worker slept since), it is left as it is.
        const there = await chrome.tabs.get(last.to).catch(() => null);
        const still = !!there && !there.pendingUrl && there.url === mine.landed && navCount.get(last.to) === mine.nav;
        if (still) stepBack(there.id, there.url, last.was).catch((e) => console.warn('Tab Roost:', e));
      }
      return { opened: true };
    },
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

// Notes that are too old to be offered are dropped, so no address stays longer than it is of use
// (the worker may have been asleep when their time ran out; this runs with the next tab event).
// Always run in the queue, like everything that writes these notes: a note written while this was looking
// must not be the one that is removed.
async function dropOldNotes() {
  const { [LAST_SWITCH_KEY]: sw, [LAST_CLOSED_KEY]: closed } = await chrome.storage.session.get([LAST_SWITCH_KEY, LAST_CLOSED_KEY]);
  const old = [];
  if (sw && Date.now() - sw.at >= SWITCH_NOTE_MS) old.push(LAST_SWITCH_KEY);
  if (closed && Date.now() - closed.at >= UNDO_MS) old.push(LAST_CLOSED_KEY);
  if (old.length) await chrome.storage.session.remove(old);
  if (!sw || old.includes(LAST_SWITCH_KEY)) given = null;
}

// Number of duplicate tabs on the toolbar icon, so you know when a tidy-up is worth it.
let badgeTimer;
let flashUntil = 0;
function updateBadgeSoon() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(updateBadge, 400);
}
let pauseTimer;
async function updateBadge() {
  queue(dropOldNotes).catch(() => {});
  const flashing = () => Date.now() < flashUntil; // the mark below is showing; it calls this again when it is over
  if (flashing()) return;
  const { apps, settings } = await loadConfig();
  const { [PAUSED_KEY]: until } = await chrome.storage.local.get(PAUSED_KEY);
  const paused = typeof until === 'number' && until > Date.now();
  // Show the count again when the pause runs out (if the worker is asleep by then, the next tab event does it).
  clearTimeout(pauseTimer);
  if (paused) pauseTimer = setTimeout(updateBadge, until - Date.now() + 200);
  const dupes = paused ? 0 : duplicatesToClose(await normalTabs(), apps, settings).length;
  if (flashing()) return; // the mark came up while this was looking things up
  if (!settings.showBadge) return chrome.action.setBadgeText({ text: '' });
  chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
  chrome.action.setBadgeBackgroundColor({ color: paused ? '#6b6b6b' : '#b5532b' });
  await chrome.action.setBadgeText({ text: paused ? 'II' : dupes ? String(dupes) : '' });
}
// A short mark on the toolbar icon when Tab Roost sent you back to a tab (or closed a copy opened in the
// background), so the jump has a visible cause. Not shown when the badge is switched off.
const FLASH_MS = 1500;
async function flashBadge(text = '\u21A9\uFE0E') {
  try {
    const { settings } = await loadConfig();
    if (!settings.showBadge) return;
    flashUntil = Date.now() + FLASH_MS;
    chrome.action.setBadgeBackgroundColor({ color: '#b5532b' });
    chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setBadgeText({ text });
    setTimeout(updateBadge, FLASH_MS + 50);
  } catch (e) {
    console.warn('Tab Roost:', e);
  }
}
chrome.tabs.onCreated.addListener(updateBadgeSoon);
chrome.tabs.onRemoved.addListener(updateBadgeSoon);
chrome.tabs.onUpdated.addListener((_id, info) => (info.url || info.pinned !== undefined || info.audible !== undefined || info.splitViewId !== undefined) && updateBadgeSoon());
chrome.tabs.onAttached.addListener(updateBadgeSoon);
chrome.storage.onChanged.addListener((changes, area) => {
  if (changes.settings || changes.apps || changes.pausedUntil) updateBadgeSoon();
  if (area !== 'sync') return;
  if (changes.apps) {
    const before = changes.apps.oldValue || [];
    queue(async () => {
      // A colour changed in the list reaches the groups that are already open. From the list as it is when this
      // runs: it may have changed again while this waited.
      await syncGroupColors((await loadConfig()).apps);
      await groupNewApps(before);
    });
  }
  // "Collapse the groups you are not using" was switched on: it shows at once, in every window.
  if (changes.settings?.newValue?.collapseOthers && !changes.settings.oldValue?.collapseOthers) queue(collapseEverywhere);
});
chrome.runtime.onStartup.addListener(updateBadgeSoon);
chrome.runtime.onInstalled.addListener(updateBadgeSoon);
