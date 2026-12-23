// Phone Wrider background service worker.
// Opens the simulator, rewrites headers for simulator tabs (mobile UA +
// strip frame-blocking headers), and injects device overrides into frames.
"use strict";

const RULE_UA = 101;
const RULE_FRAME = 102;

chrome.action.onClicked.addListener(async (tab) => {
  const url = tab && tab.url && /^https?:/.test(tab.url) ? tab.url : "";
  const sim = chrome.runtime.getURL("simulator.html") +
    (url ? `?url=${encodeURIComponent(url)}` : "");
  await chrome.tabs.create({ url: sim });
});

// Per-tab device config, set by the simulator page.
const tabConfig = new Map();

async function applyRules(tabId, cfg) {
  const removeRuleIds = [RULE_UA, RULE_FRAME];
  const addRules = [];
  if (cfg && cfg.ua) {
    addRules.push({
      id: RULE_UA,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: "user-agent", operation: "set", value: cfg.ua },
          { header: "sec-ch-ua-mobile", operation: "set", value: "?1" }
        ]
      },
      condition: { tabIds: [tabId], resourceTypes: ["sub_frame"] }
    });
  }
  // Let sites that send X-Frame-Options / CSP frame-ancestors load in the
  // simulator frame. Scoped to sub-frames of this simulator tab only.
  addRules.push({
    id: RULE_FRAME,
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
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds, addRules });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === "pw-config" && sender.tab) {
        tabConfig.set(sender.tab.id, msg.cfg);
        await applyRules(sender.tab.id, msg.cfg);
        sendResponse({ ok: true });
      } else if (msg.type === "pw-capture" && sender.tab) {
        const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" });
        sendResponse({ ok: true, dataUrl });
      } else {
        sendResponse({ ok: false, error: "unknown message" });
      }
    } catch (e) {
      sendResponse({ ok: false, error: String(e && e.message || e) });
    }
  })();
  return true;
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (tabConfig.delete(tabId)) {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [RULE_UA, RULE_FRAME]
    }).catch(() => {});
  }
});

// Inject navigator/screen overrides into simulator sub-frames as they commit.
chrome.webNavigation.onCommitted.addListener(async (details) => {
  if (details.frameId === 0) return;
  const cfg = tabConfig.get(details.tabId);
  if (!cfg) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: details.tabId, frameIds: [details.frameId] },
      world: "MAIN",
      func: (c) => {
        const def = (obj, prop, value) => {
          try { Object.defineProperty(obj, prop, { get: () => value, configurable: true }); } catch (e) {}
        };
        if (c.ua) def(navigator, "userAgent", c.ua);
        def(navigator, "maxTouchPoints", 5);
        def(window, "devicePixelRatio", c.dpr || 1);
        def(screen, "width", c.w);
        def(screen, "height", c.h);
        def(screen, "availWidth", c.w);
        def(screen, "availHeight", c.h);
        window.ontouchstart = window.ontouchstart || null;
      },
      args: [cfg]
    });
  } catch (e) { /* frame may be a restricted page; header UA still applies */ }
});
