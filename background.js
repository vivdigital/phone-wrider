// Phone Wrider background service worker.
// Opens the simulator, applies per-tab DNR header rules (mobile UA + Client
// Hints + strip frame-blocking headers for simulator sub-frames only),
// persists simulator state in chrome.storage.session, and injects per-pane
// device overrides into each simulator sub-frame. (0.2.x behavior, kept in
// 0.3.0 unchanged.)
"use strict";

const STORAGE_KEY = "pwTabConfigs";
const RULE_SLOT_MOD = 200_000_000; // keeps rule IDs within signed 32-bit int

// Deterministic per-tab DNR rule IDs: simulator tabs never overwrite or
// delete each other's rules.
function ruleIdsForTab(tabId) {
  const n = Math.abs(Math.trunc(Number(tabId) || 0));
  const slot = (n % RULE_SLOT_MOD) + 1;
  const base = slot * 10;
  return { ua: base, frame: base + 1 };
}

// Session DNR rules for one simulator tab. MV3 scopes rules by tabIds (not
// frameIds), so request headers reflect the tab's active pane while JS
// device APIs are isolated per pane. modifyHeaders cannot edit a single
// CSP directive, so CSP/X-Frame-Options are removed strictly for sub_frame
// requests inside this simulator tab.
// `headerPane` is the pane whose document is loading right now. Chrome MV3
// scopes DNR rules by tab, not by frame, so side-by-side panes would all
// send the active pane's UA. Loads are therefore serialized: before each
// pane document loads, the rule is switched to that pane (see the load
// queue below). Without a header pane the rule follows the active pane.
function buildSessionRules(tabId, cfg, headerPane) {
  const ids = ruleIdsForTab(tabId);
  const removeRuleIds = [ids.ua, ids.frame];
  const addRules = [];
  const active = headerPane || (cfg && cfg.active) || cfg;
  if (active && active.ua) {
    const requestHeaders = [
      { header: "user-agent", operation: "set", value: active.ua },
      { header: "sec-ch-ua-mobile", operation: "set", value: active.mobile ? "?1" : "?0" }
    ];
    if (active.chPlatform) {
      requestHeaders.push({
        header: "sec-ch-ua-platform", operation: "set",
        value: `"${active.chPlatform}"`
      });
    }
    addRules.push({
      id: ids.ua, priority: 1,
      action: { type: "modifyHeaders", requestHeaders },
      condition: { tabIds: [tabId], resourceTypes: ["sub_frame"] }
    });
  }
  addRules.push({
    id: ids.frame, priority: 1,
    action: {
      type: "modifyHeaders",
      responseHeaders: [
        { header: "x-frame-options", operation: "remove" },
        { header: "content-security-policy", operation: "remove" }
      ]
    },
    condition: { tabIds: [tabId], resourceTypes: ["sub_frame"] }
  });
  return { removeRuleIds, addRules };
}

// History delta for a per-pane navigation request. Reload is go(0), which
// reloads that frame's current page without touching other panes.
function historyDeltaForDirection(dir) {
  if (dir === "forward") return 1;
  if (dir === "reload") return 0;
  return -1;
}

function paneIdFromName(frameName) {
  if (!frameName || typeof frameName !== "string") return "";
  if (frameName.startsWith("pw:")) {
    try { return JSON.parse(frameName.slice(3)).paneId || ""; } catch { return ""; }
  }
  return frameName;
}

// Pick the pane config matching an iframe's window.name, else viewport size.
function resolvePaneConfig(cfg, frameName, innerW, innerH) {
  if (!cfg) return null;
  const panes = Array.isArray(cfg.panes) ? cfg.panes : [];
  const pid = paneIdFromName(frameName);
  if (pid) {
    const byName = panes.find((p) => p.paneId === pid);
    if (byName) return byName;
  }
  if (innerW && innerH) {
    const bySize = panes.find((p) => p.w === innerW && p.h === innerH);
    if (bySize) return bySize;
  }
  return cfg.active || panes[0] || cfg;
}


// Toolbar-icon desktop toggle helpers.
// A simulator tab's URL is the extension's simulator.html (optionally ?url=).
function isSimulatorTabUrl(tabUrl, simulatorUrl) {
  return typeof tabUrl === "string" && typeof simulatorUrl === "string" &&
    simulatorUrl.length > 0 && tabUrl.startsWith(simulatorUrl);
}

// Only http(s) pages can be opened as the desktop view.
function httpUrlOrEmpty(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const u = new URL(value.trim());
    return (u.protocol === "http:" || u.protocol === "https:") ? u.href : "";
  } catch (e) {
    return "";
  }
}

function simulatorQueryUrl(tabUrl) {
  try {
    return httpUrlOrEmpty(new URL(tabUrl).searchParams.get("url") || "");
  } catch (e) {
    return "";
  }
}

// Prefer the live URL the simulator reports (the user may have navigated
// inside the active device); fall back to the ?url= on the simulator tab.
function resolveDesktopUrl(liveUrl, tabUrl) {
  return httpUrlOrEmpty(liveUrl) || simulatorQueryUrl(tabUrl);
}

const tabConfig = new Map();
let hydrated = false;
let hydratePromise = null;

async function ensureHydrated() {
  if (hydrated) return;
  if (!hydratePromise) {
    hydratePromise = (async () => {
      try {
        const stored = await chrome.storage.session.get(STORAGE_KEY);
        const raw = (stored && stored[STORAGE_KEY]) || {};
        for (const [k, v] of Object.entries(raw)) {
          const id = Number(k);
          if (Number.isFinite(id) && v) tabConfig.set(id, v);
        }
      } catch (e) { /* storage.session unavailable */ }
      hydrated = true;
    })();
  }
  await hydratePromise;
}

async function persistTabConfig() {
  const obj = {};
  for (const [id, cfg] of tabConfig.entries()) obj[String(id)] = cfg;
  try { await chrome.storage.session.set({ [STORAGE_KEY]: obj }); } catch (e) {}
}

// Per tab: which pane the UA rule currently describes, and the pane whose
// controlled load is in flight.
const headerPaneByTab = new Map();
const expectedLoad = new Map(); // tabId -> { paneId, frameId, timer }

function paneById(cfg, paneId) {
  const panes = (cfg && Array.isArray(cfg.panes)) ? cfg.panes : [];
  return panes.find((p) => p.paneId === paneId) || null;
}

async function applyRules(tabId, cfg, headerPaneId) {
  const headerPane = headerPaneId ? paneById(cfg, headerPaneId) : null;
  const { removeRuleIds, addRules } = buildSessionRules(tabId, cfg, headerPane);
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds, addRules });
  const effective = headerPane || (cfg && cfg.active) || cfg;
  headerPaneByTab.set(tabId, effective ? { paneId: effective.paneId || "", ua: effective.ua || "" } : null);
}

function clearExpectedLoad(tabId) {
  const e = expectedLoad.get(tabId);
  if (e && e.timer) clearTimeout(e.timer);
  expectedLoad.delete(tabId);
}

// UA key for comparisons: desktop/laptop panes send the browser's own UA.
const uaKey = (pane) => (pane && pane.ua) || "";

async function pruneStaleState() {
  await ensureHydrated();
  try {
    const tabs = await chrome.tabs.query({});
    const openIds = new Set(tabs.map((t) => t.id));
    let changed = false;
    for (const tabId of [...tabConfig.keys()]) {
      if (!openIds.has(tabId)) { tabConfig.delete(tabId); changed = true; }
    }
    if (changed) await persistTabConfig();
    const rules = await chrome.declarativeNetRequest.getSessionRules();
    const stale = rules
      .filter((r) => Array.isArray(r.condition?.tabIds) && r.condition.tabIds.length &&
        r.condition.tabIds.every((id) => !openIds.has(id)))
      .map((r) => r.id);
    if (stale.length) {
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: stale });
    }
  } catch (e) { /* ignore */ }
}

// Self-contained; injected into simulator sub-frames in the MAIN world.
function injectDeviceOverrides(cfg) {
  const panes = Array.isArray(cfg && cfg.panes) ? cfg.panes : [];
  let pid = window.name || "";
  if (pid.startsWith("pw:")) {
    try { pid = JSON.parse(pid.slice(3)).paneId || ""; } catch { pid = ""; }
  }
  let c = (pid && panes.find((p) => p.paneId === pid)) ||
    panes.find((p) => p.w === window.innerWidth && p.h === window.innerHeight) ||
    (cfg && cfg.active) || panes[0] || cfg;
  if (!c) return window.name || "";
  const def = (obj, prop, value) => {
    try { Object.defineProperty(obj, prop, { get: () => value, configurable: true }); } catch (e) {}
  };
  if (c.ua) def(navigator, "userAgent", c.ua);
  if (c.platform) def(navigator, "platform", c.platform);
  def(navigator, "maxTouchPoints", c.touch ? 5 : 0);
  def(window, "devicePixelRatio", c.dpr || 1);
  if (c.w) { def(screen, "width", c.w); def(screen, "availWidth", c.w); }
  if (c.h) { def(screen, "height", c.h); def(screen, "availHeight", c.h); }
  if (c.touch) window.ontouchstart = window.ontouchstart || null;
  if (c.chPlatform) {
    const apple = c.chPlatform === "iOS" || c.chPlatform === "macOS";
    const brands = apple
      ? [{ brand: "Safari", version: "26" }, { brand: "Not?A_Brand", version: "99" }]
      : [{ brand: "Chromium", version: "145" }, { brand: "Google Chrome", version: "145" },
         { brand: "Not?A_Brand", version: "99" }];
    const mobile = Boolean(c.mobile);
    const platform = c.chPlatform;
    def(navigator, "userAgentData", {
      brands, mobile, platform,
      getHighEntropyValues: async (hints) => {
        const res = { brands, mobile, platform };
        const all = Array.isArray(hints) ? hints : [];
        if (all.includes("platformVersion")) res.platformVersion = platform === "Android" ? "16.0.0" : "26.0.0";
        if (all.includes("model")) res.model = c.name || "";
        if (all.includes("architecture")) res.architecture = "arm";
        if (all.includes("bitness")) res.bitness = "64";
        if (all.includes("fullVersionList")) {
          res.fullVersionList = brands.map((b) => ({ brand: b.brand, version: b.version + ".0.0.0" }));
        }
        return res;
      },
      toJSON: () => ({ brands, mobile, platform })
    });
  } else if ((c.type === "desktop" || c.type === "laptop") && navigator.userAgentData) {
    const orig = navigator.userAgentData;
    def(navigator, "userAgentData", {
      brands: orig.brands || [], mobile: false, platform: orig.platform || "",
      getHighEntropyValues: (h) => orig.getHighEntropyValues(h),
      toJSON: () => ({ brands: orig.brands || [], mobile: false, platform: orig.platform || "" })
    });
  }
  return pid || "";
}

if (typeof chrome !== "undefined" && chrome.action) {
  chrome.action.onClicked.addListener(async (tab) => {
    const simBase = chrome.runtime.getURL("simulator.html");
    // On a Phone Wrider simulator tab, the toolbar icon switches back to the
    // desktop page in that same tab.
    if (tab && tab.id != null && isSimulatorTabUrl(tab.url, simBase)) {
      await ensureHydrated();
      let live = "";
      try {
        const res = await chrome.tabs.sendMessage(tab.id, { type: "pw-current-url" });
        live = (res && res.url) || "";
      } catch (e) { /* simulator not responding; use ?url= */ }
      const dest = resolveDesktopUrl(live, tab.url);
      // No http(s) page loaded (empty simulator): leave the tab as it is.
      if (!dest) return;
      if (tabConfig.delete(tab.id)) await persistTabConfig();
      const ids = ruleIdsForTab(tab.id);
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ids.ua, ids.frame]
      }).catch(() => {});
      await chrome.tabs.update(tab.id, { url: dest });
      return;
    }
    const url = tab && tab.url && /^https?:/.test(tab.url) ? tab.url : "";
    const sim = simBase + (url ? `?url=${encodeURIComponent(url)}` : "");
    await chrome.tabs.create({ url: sim });
  });

  chrome.runtime.onStartup.addListener(() => { pruneStaleState().then(() => syncContentScripts()).catch(() => {}); });
  chrome.runtime.onInstalled.addListener(() => { syncContentScripts().catch(() => {}); });
  // The simulator tab's URL is known once it commits; register before its
  // panes start loading their pages.
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url || changeInfo.status === "loading") {
      const simBase = chrome.runtime.getURL("simulator.html");
      if (isSimulatorTabUrl(changeInfo.url || (tab && tab.url), simBase) || tabConfig.has(tabId)) {
        syncContentScripts().catch(() => {});
      }
    }
  });
  pruneStaleState().then(() => syncContentScripts()).catch(() => {});

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    (async () => {
      try {
        await ensureHydrated();
        if (msg.type === "pw-config" && sender.tab) {
          const tabId = sender.tab.id;
          tabConfig.set(tabId, msg.cfg);
          await persistTabConfig();
          let ready = false;
          try { ready = await syncContentScripts(tabId); } catch (e) { ready = false; }
          // Keep the header rule on the pane that is loading, if any.
          const pending = expectedLoad.get(tabId);
          await applyRules(tabId, msg.cfg, pending ? pending.paneId : undefined);
          if (msg.reinject) await reinjectOverrides(tabId, msg.cfg);
          sendResponse(ready ? { ok: true } : { ok: false, error: "device scripts could not be registered" });
        } else if (msg.type === "pw-prepare-load" && sender.tab) {
          // Serialized load: point the tab's UA rule at this pane before its
          // document request goes out.
          const tabId = sender.tab.id;
          const cfg = tabConfig.get(tabId);
          const ready = await syncContentScripts(tabId);
          if (!ready) {
            sendResponse({ ok: false, error: "device scripts could not be registered" });
            return;
          }
          clearExpectedLoad(tabId);
          const entry = { paneId: msg.paneId, frameId: null, timer: null };
          entry.timer = setTimeout(() => {
            if (expectedLoad.get(tabId) === entry) expectedLoad.delete(tabId);
          }, 20000);
          expectedLoad.set(tabId, entry);
          if (cfg) await applyRules(tabId, cfg, msg.paneId);
          sendResponse({ ok: true });
        } else if (msg.type === "pw-load-done" && sender.tab) {
          clearExpectedLoad(sender.tab.id);
          sendResponse({ ok: true });
        } else if (msg.type === "pw-capture" && sender.tab) {
          const dataUrl = await chrome.tabs.captureVisibleTab(
            sender.tab.windowId, { format: "png" });
          sendResponse({ ok: true, dataUrl });
        } else if (msg.type === "pw-history" && sender.tab && msg.dir === "reload") {
          const frames = await chrome.webNavigation.getAllFrames({ tabId: sender.tab.id });
          const dir = historyDeltaForDirection(msg.dir);
          let navigated = false;
          for (const f of frames || []) {
            if (f.parentFrameId !== 0) continue;
            try {
              const res = await chrome.scripting.executeScript({
                target: { tabId: sender.tab.id, frameIds: [f.frameId] },
                world: "MAIN",
                func: (want, delta) => {
                  let pid = window.name || "";
                  if (pid.startsWith("pw:")) {
                    try { pid = JSON.parse(pid.slice(3)).paneId || ""; } catch { pid = ""; }
                  }
                  if (pid !== want) return false;
                  history.go(delta);
                  return true;
                },
                args: [msg.paneId, dir]
              });
              if (res && res[0] && res[0].result) { navigated = true; break; }
            } catch (e) { /* restricted frame */ }
          }
          sendResponse(navigated
            ? { ok: true }
            : { ok: false, error: "pane frame not reachable" });
        } else {
          sendResponse({ ok: false, error: "unknown message" });
        }
      } catch (e) {
        sendResponse({ ok: false, error: String((e && e.message) || e) });
      }
    })();
    return true;
  });

  chrome.tabs.onRemoved.addListener(async (tabId) => {
    await ensureHydrated();
    if (tabConfig.delete(tabId)) {
      await persistTabConfig();
      const ids = ruleIdsForTab(tabId);
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ids.ua, ids.frame]
      }).catch(() => {});
    }
    headerPaneByTab.delete(tabId);
    clearExpectedLoad(tabId);
    for (const m of [navHeaders, correctedFrames]) {
      for (const key of [...m.keys()]) if (key.startsWith(tabId + ":")) m.delete(key);
    }
    await syncContentScripts();
  });

  // Top-level pane documents only (direct children of the simulator page).
  // Remember the User-Agent rule when each request, and each server redirect,
  // goes out. The active rule can change before the document commits.
  const rememberNavigationHeaders = (details) => {
    if (details.frameId === 0 || details.parentFrameId !== 0) return;
    const cfg = tabConfig.get(details.tabId);
    if (!cfg) return;
    const applied = headerPaneByTab.get(details.tabId);
    navHeaders.set(details.tabId + ":" + details.frameId, {
      ua: applied ? applied.ua : ((cfg.active && cfg.active.ua) || "")
    });
  };
  chrome.webNavigation.onBeforeNavigate.addListener(async (details) => {
    if (details.frameId === 0 || details.parentFrameId !== 0) return;
    rememberNavigationHeaders(details);
    await ensureHydrated();
    if (!tabConfig.has(details.tabId)) return;
    const pending = expectedLoad.get(details.tabId);
    if (pending && pending.frameId == null) pending.frameId = details.frameId;
  });

  if (chrome.webNavigation.onServerRedirect) {
    chrome.webNavigation.onServerRedirect.addListener(rememberNavigationHeaders);
  }

  chrome.webNavigation.onCommitted.addListener(async (details) => {
    if (details.frameId === 0) return;
    const tabId = details.tabId;
    let sent;
    if (details.parentFrameId === 0) {
      const key = tabId + ":" + details.frameId;
      sent = navHeaders.get(key);
      navHeaders.delete(key);
    }
    await ensureHydrated();
    const cfg = tabConfig.get(tabId);
    if (!cfg) return;
    try {
      const res = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [details.frameId] },
        world: "MAIN",
        func: injectDeviceOverrides,
        args: [cfg]
      });
      const paneId = (res && res[0] && res[0].result) || "";
      if (details.parentFrameId === 0 && /^https?:/.test(details.url || "")) {
        await correctPaneHeaders(tabId, details, paneId, cfg, sent);
        chrome.tabs.sendMessage(tabId, {
          type: "pw-navigated",
          url: details.url,
          paneId
        }).catch(() => {});
      }
    } catch (e) { /* restricted page; header UA still applies */ }
  });

  chrome.webNavigation.onErrorOccurred.addListener((details) => {
    if (details.frameId !== 0 && details.parentFrameId === 0) {
      navHeaders.delete(details.tabId + ":" + details.frameId);
    }
    const pending = expectedLoad.get(details.tabId);
    if (pending && pending.frameId === details.frameId) clearExpectedLoad(details.tabId);
  });
}

// Reload only if the request that produced this document used a different
// User-Agent from the pane's own. A redirect or navigation that already
// landed with the right User-Agent is not reloaded.
const navHeaders = new Map();
async function correctPaneHeaders(tabId, details, paneId, cfg, sent) {
  const pane = paneById(cfg, paneId);
  if (!pane) return;
  const key = tabId + ":" + details.frameId;
  const applied = headerPaneByTab.get(tabId);
  const appliedUa = sent ? sent.ua
    : applied ? applied.ua : ((cfg.active && cfg.active.ua) || "");
  if (appliedUa === uaKey(pane)) { correctedFrames.delete(key); return; }
  if (correctedFrames.get(key) === details.url) {
    // Already reloaded once for this URL; do not loop.
    correctedFrames.delete(key);
    return;
  }
  correctedFrames.set(key, details.url);
  await applyRules(tabId, cfg, paneId);
  try {
    await chrome.scripting.executeScript({
      target: { tabId, frameIds: [details.frameId] },
      func: () => { location.reload(); }
    });
  } catch (e) { /* frame gone */ }
}
const correctedFrames = new Map();

// Re-apply per-pane overrides to every loaded simulator sub-frame, e.g.
// after rotating a device so screen.width/height follow the new size.
async function reinjectOverrides(tabId, cfg) {
  let frames = [];
  try { frames = await chrome.webNavigation.getAllFrames({ tabId }); } catch (e) { return; }
  for (const f of frames || []) {
    if (f.frameId === 0 || !/^https?:/.test(f.url || "")) continue;
    try {
      await chrome.scripting.executeScript({
        target: { tabId, frameIds: [f.frameId] },
        world: "MAIN",
        func: injectDeviceOverrides,
        args: [cfg]
      });
    } catch (e) { /* restricted frame */ }
  }
}

// Content scripts (per-pane MAIN-world overrides and drag-to-scroll) are
// registered only while at least one Phone Wrider simulator tab is open,
// instead of being declared statically for every site.
const CONTENT_SCRIPT_IDS = ["pw-override", "pw-content"];
let contentScriptSync = Promise.resolve();
function syncContentScripts(requesterTabId) {
  const run = contentScriptSync.then(async () => {
    if (!chrome.scripting || !chrome.scripting.registerContentScripts) return false;
    await ensureHydrated();
    let open = requesterTabId != null;
    if (!open) {
      try {
        const simBase = chrome.runtime.getURL("simulator.html");
        const tabs = await chrome.tabs.query({});
        open = tabs.some((t) => isSimulatorTabUrl(t.url, simBase)) || tabConfig.size > 0;
      } catch (e) { open = tabConfig.size > 0; }
    }
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: CONTENT_SCRIPT_IDS });
    const have = new Set((registered || []).map((s) => s.id));
    if (open) {
      const want = [
        { id: "pw-override", matches: ["http://*/*", "https://*/*"], js: ["override.js"],
          allFrames: true, runAt: "document_start", world: "MAIN", persistAcrossSessions: true },
        { id: "pw-content", matches: ["http://*/*", "https://*/*"], js: ["content.js"],
          allFrames: true, runAt: "document_start", persistAcrossSessions: true }
      ].filter((s) => !have.has(s.id));
      if (want.length) await chrome.scripting.registerContentScripts(want);
      const confirmed = await chrome.scripting.getRegisteredContentScripts({ ids: CONTENT_SCRIPT_IDS });
      const ids = new Set((confirmed || []).map((s) => s.id));
      return CONTENT_SCRIPT_IDS.every((id) => ids.has(id));
    } else if (have.size) {
      await chrome.scripting.unregisterContentScripts({ ids: [...have] });
    }
    return true;
  });
  // A failed registration must not stop later attempts.
  contentScriptSync = run.then(() => {}, () => {});
  return run;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ruleIdsForTab, buildSessionRules, resolvePaneConfig, historyDeltaForDirection, isSimulatorTabUrl, httpUrlOrEmpty, simulatorQueryUrl, resolveDesktopUrl };
}
