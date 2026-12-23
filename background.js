// Phone Wrider background service worker.
// Opens the simulator, applies per-tab DNR header rules (mobile UA + Client
// Hints + strip frame-blocking headers for simulator sub-frames only), persists
// active simulator state in chrome.storage.session, and injects per-pane device
// overrides into each simulator sub-frame.
"use strict";

const STORAGE_KEY = "pwTabConfigs";
const RULE_SLOT_MOD = 200_000_000; // keeps rule IDs safely within signed 32-bit int (<= 2,147,483,647)

// Deterministic, per-tab DNR rule IDs so multiple simulator tabs never overwrite
// or delete each other's rules.
function ruleIdsForTab(tabId) {
  const n = Math.abs(Math.trunc(Number(tabId) || 0));
  const slot = (n % RULE_SLOT_MOD) + 1;
  const base = slot * 10;
  return { ua: base, frame: base + 1 };
}

// Build session DNR rules for a single simulator tab.
// Note: Chrome MV3 declarativeNetRequest scopes rules by tabIds (not frameIds),
// so HTTP request headers reflect the tab's active pane while JS device APIs
// (navigator, screen, dpr, userAgentData, touch) are isolated per pane/frame.
// MV3 modifyHeaders also cannot regex-edit a single directive out of
// Content-Security-Policy, so CSP is removed strictly for sub_frame requests
// inside this simulator tab — never on normal browser tabs.
function buildSessionRules(tabId, cfg) {
  const ids = ruleIdsForTab(tabId);
  const removeRuleIds = [ids.ua, ids.frame];
  const addRules = [];
  const active = (cfg && cfg.active) || cfg;

  if (active && active.ua) {
    const requestHeaders = [
      { header: "user-agent", operation: "set", value: active.ua },
      { header: "sec-ch-ua-mobile", operation: "set", value: active.mobile ? "?1" : "?0" }
    ];
    if (active.chPlatform) {
      requestHeaders.push({
        header: "sec-ch-ua-platform",
        operation: "set",
        value: `"${active.chPlatform}"`
      });
    }
    addRules.push({
      id: ids.ua,
      priority: 1,
      action: { type: "modifyHeaders", requestHeaders },
      condition: { tabIds: [tabId], resourceTypes: ["sub_frame"] }
    });
  }

  addRules.push({
    id: ids.frame,
    priority: 1,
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

// Pure resolver used to pick the exact pane config matching an iframe's
// window.name or viewport size.
function paneIdFromName(frameName) {
  if (!frameName || typeof frameName !== "string") return "";
  if (frameName.startsWith("pw:")) {
    try { return JSON.parse(frameName.slice(3)).paneId || ""; } catch { return ""; }
  }
  return frameName;
}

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

// Per-tab device config mirrored in memory and chrome.storage.session.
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
  try {
    await chrome.storage.session.set({ [STORAGE_KEY]: obj });
  } catch (e) { /* ignore */ }
}

async function applyRules(tabId, cfg) {
  const { removeRuleIds, addRules } = buildSessionRules(tabId, cfg);
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds, addRules });
}

async function pruneStaleState() {
  await ensureHydrated();
  try {
    const tabs = await chrome.tabs.query({});
    const openIds = new Set(tabs.map((t) => t.id));
    let changed = false;
    for (const tabId of [...tabConfig.keys()]) {
      if (!openIds.has(tabId)) {
        tabConfig.delete(tabId);
        changed = true;
      }
    }
    if (changed) await persistTabConfig();

    const rules = await chrome.declarativeNetRequest.getSessionRules();
    const staleRuleIds = [];
    for (const rule of rules) {
      const ruleTabs = rule.condition && rule.condition.tabIds;
      if (Array.isArray(ruleTabs) && ruleTabs.length > 0 && ruleTabs.every((id) => !openIds.has(id))) {
        staleRuleIds.push(rule.id);
      }
    }
    if (staleRuleIds.length > 0) {
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: staleRuleIds });
    }
  } catch (e) { /* ignore */ }
}

// Self-contained function injected into simulator sub-frames in the page's MAIN world.
function injectDeviceOverrides(cfg) {
  const panes = Array.isArray(cfg && cfg.panes) ? cfg.panes : [];
  let c = null;
  let pid = window.name || "";
  if (pid.startsWith("pw:")) {
    try { pid = JSON.parse(pid.slice(3)).paneId || ""; } catch { pid = ""; }
  }
  if (pid) c = panes.find((p) => p.paneId === pid) || null;
  if (!c) c = panes.find((p) => p.w === window.innerWidth && p.h === window.innerHeight) || null;
  if (!c) c = (cfg && cfg.active) || panes[0] || cfg;
  if (!c) return window.name || "";

  const def = (obj, prop, value) => {
    try { Object.defineProperty(obj, prop, { get: () => value, configurable: true }); } catch (e) {}
  };

  if (c.ua) def(navigator, "userAgent", c.ua);
  if (c.platform) def(navigator, "platform", c.platform);
  def(navigator, "maxTouchPoints", c.touch ? 5 : 0);
  def(window, "devicePixelRatio", c.dpr || 1);
  if (c.w) {
    def(screen, "width", c.w);
    def(screen, "availWidth", c.w);
  }
  if (c.h) {
    def(screen, "height", c.h);
    def(screen, "availHeight", c.h);
  }
  if (c.touch) {
    window.ontouchstart = window.ontouchstart || null;
  }

  // Spoof NavigatorUAData (Client Hints JS API) to match the pane's device.
  if (c.chPlatform) {
    const brands = c.chPlatform === "iOS" || c.chPlatform === "macOS"
      ? [{ brand: "Safari", version: "26" }, { brand: "Not?A_Brand", version: "99" }]
      : [{ brand: "Chromium", version: "145" }, { brand: "Google Chrome", version: "145" }, { brand: "Not?A_Brand", version: "99" }];
    const mobile = Boolean(c.mobile);
    const platform = c.chPlatform;
    const uaData = {
      brands,
      mobile,
      platform,
      getHighEntropyValues: async (hints) => {
        const res = { brands, mobile, platform };
        const all = Array.isArray(hints) ? hints : [];
        if (all.includes("platformVersion")) res.platformVersion = platform === "Android" ? "16.0.0" : "26.0.0";
        if (all.includes("model")) res.model = c.name || "";
        if (all.includes("architecture")) res.architecture = "arm";
        if (all.includes("bitness")) res.bitness = "64";
        if (all.includes("fullVersionList")) res.fullVersionList = brands.map((b) => ({ brand: b.brand, version: b.version + ".0.0.0" }));
        return res;
      },
      toJSON: () => ({ brands, mobile, platform })
    };
    def(navigator, "userAgentData", uaData);
  } else if (c.type === "desktop" && navigator.userAgentData) {
    const orig = navigator.userAgentData;
    def(navigator, "userAgentData", {
      brands: orig.brands || [],
      mobile: false,
      platform: orig.platform || "",
      getHighEntropyValues: (h) => orig.getHighEntropyValues(h),
      toJSON: () => ({ brands: orig.brands || [], mobile: false, platform: orig.platform || "" })
    });
  }
  return pid || "";
}

if (typeof chrome !== "undefined" && chrome.action) {
  chrome.action.onClicked.addListener(async (tab) => {
    const url = tab && tab.url && /^https?:/.test(tab.url) ? tab.url : "";
    const sim = chrome.runtime.getURL("simulator.html") +
      (url ? `?url=${encodeURIComponent(url)}` : "");
    await chrome.tabs.create({ url: sim });
  });

  chrome.runtime.onStartup.addListener(() => { pruneStaleState(); });
  pruneStaleState();

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    (async () => {
      try {
        await ensureHydrated();
        if (msg.type === "pw-config" && sender.tab) {
          tabConfig.set(sender.tab.id, msg.cfg);
          await persistTabConfig();
          await applyRules(sender.tab.id, msg.cfg);
          sendResponse({ ok: true });
        } else if (msg.type === "pw-capture" && sender.tab) {
          const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" });
          sendResponse({ ok: true, dataUrl });
        } else if (msg.type === "pw-history" && sender.tab) {
          const frames = await chrome.webNavigation.getAllFrames({ tabId: sender.tab.id });
          const targetName = msg.paneId;
          const dir = msg.dir === "forward" ? 1 : -1;
          for (const f of (frames || [])) {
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
                args: [targetName, dir]
              });
              if (res && res[0] && res[0].result) break;
            } catch (e) { /* restricted frame */ }
          }
          sendResponse({ ok: true });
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
    const ids = ruleIdsForTab(tabId);
    const had = tabConfig.delete(tabId);
    if (had) {
      await persistTabConfig();
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [ids.ua, ids.frame]
      }).catch(() => {});
    }
  });

  // Inject per-pane navigator/screen overrides into simulator sub-frames as they commit,
  // and notify the simulator tab so it can sync the URL bar on navigation.
  chrome.webNavigation.onCommitted.addListener(async (details) => {
    if (details.frameId === 0) return;
    await ensureHydrated();
    const cfg = tabConfig.get(details.tabId);
    if (!cfg) return;
    try {
      const res = await chrome.scripting.executeScript({
        target: { tabId: details.tabId, frameIds: [details.frameId] },
        world: "MAIN",
        func: injectDeviceOverrides,
        args: [cfg]
      });
      if (details.parentFrameId === 0 && /^https?:/.test(details.url || "")) {
        const paneId = (res && res[0] && res[0].result) || "";
        chrome.tabs.sendMessage(details.tabId, {
          type: "pw-navigated",
          url: details.url,
          paneId
        }).catch(() => {});
      }
    } catch (e) { /* frame may be a restricted page; header UA still applies */ }
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { ruleIdsForTab, buildSessionRules, resolvePaneConfig };
}
