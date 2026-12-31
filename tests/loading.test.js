const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PW_DEVICES, pwDeviceMeta } = require("../devices.js");

const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const tick = () => new Promise((r) => setTimeout(r, 5));
async function waitFor(fn, label) {
  for (let i = 0; i < 200; i++) {
    if (fn()) return;
    await tick();
  }
  throw new Error("timed out waiting for " + label);
}

function section(src, start, end) {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, "found " + start);
  return src.slice(a, b);
}

function harness({ delayRegistration = false, initialUrl = "", autoLoad = true } = {}) {
  const event = () => {
    const listeners = [];
    return { addListener: (f) => listeners.push(f), listeners };
  };
  const tabId = 11;
  const simUrl = "chrome-extension://pwtest/simulator.html";
  let registered = [];
  let rules = [];
  let release;
  const gate = delayRegistration ? new Promise((r) => { release = r; }) : Promise.resolve();
  const state = {
    requests: [], frames: new Map(), registered: () => registered.map((s) => s.id),
    reloads: 0, failRegistration: false, autoLoad, release: () => release && release()
  };
  const storage = { get: async () => ({}), set: async () => {} };
  const chrome = {
    action: { onClicked: event() },
    storage: { session: storage, local: storage },
    runtime: {
      id: "pwtest", getURL: (p) => "chrome-extension://pwtest/" + p,
      onStartup: event(), onInstalled: event(), onMessage: event(),
      sendMessage: (msg) => new Promise((resolve) => {
        chrome.runtime.onMessage.listeners[0](msg, { tab: { id: tabId, url: simUrl } }, resolve);
      })
    },
    tabs: {
      query: async () => [{ id: tabId, url: simUrl }],
      onRemoved: event(), onUpdated: event(),
      sendMessage: async () => ({})
    },
    declarativeNetRequest: {
      updateSessionRules: async ({ removeRuleIds = [], addRules = [] }) => {
        rules = rules.filter((r) => !removeRuleIds.includes(r.id)).concat(addRules);
      },
      getSessionRules: async () => rules
    },
    scripting: {
      getRegisteredContentScripts: async () => registered.slice(),
      registerContentScripts: async (scripts) => {
        if (state.failRegistration) throw new Error("registration failed");
        await gate;
        registered = registered.concat(scripts);
      },
      unregisterContentScripts: async () => { registered = []; },
      executeScript: async (opts) => {
        const frame = state.frames.get(opts.target.frameIds[0]);
        if (!frame) throw new Error("no frame");
        if (String(opts.func).includes("location.reload")) {
          state.reloads++;
          startRequest(frame, frame.window.location.pathname ? frame.url : frame.url);
          return [{}];
        }
        return [{ result: vm.runInContext("(" + opts.func.toString() + ")(...__args)",
          Object.assign(frame.context, { __args: opts.args || [] })) }];
      }
    },
    webNavigation: {
      onBeforeNavigate: event(), onServerRedirect: event(),
      onCommitted: event(), onErrorOccurred: event(),
      getAllFrames: async () => [...state.frames.keys()].map((frameId) => ({ frameId, parentFrameId: 0, url: state.frames.get(frameId).url }))
    }
  };
  const bgTimer = (fn, ms) => { const t = setTimeout(fn, ms); if (t.unref) t.unref(); return t; };
  const bg = vm.createContext({ chrome, console, URL, setTimeout: bgTimer, clearTimeout, setInterval, clearInterval });
  vm.runInContext(read("background.js"), bg);

  let nextFrame = 1;
  const panes = [];
  const ids = ["iphone-17-pro", "iphone-17", "pixel-10", "macbook-air-13"];

  function device(id) { return PW_DEVICES.find((d) => d.id === id); }

  function currentUa() {
    const rule = rules.find((r) => r.action.requestHeaders);
    return rule ? rule.action.requestHeaders.find((h) => h.header === "user-agent").value : "";
  }

  function makeFrame(pane) {
    const frame = {
      id: nextFrame++, pane, listeners: new Map(), url: "",
      addEventListener(type, f) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set());
        this.listeners.get(type).add(f);
      },
      removeEventListener(type, f) { if (this.listeners.has(type)) this.listeners.get(type).delete(f); },
      emit(type) { for (const f of [...(this.listeners.get(type) || [])]) f(); },
      set src(url) { startRequest(this, url, false); },
      get src() { return this.url; }
    };
    state.frames.set(frame.id, frame);
    return frame;
  }

  function fire(name, details) {
    return Promise.all(chrome.webNavigation[name].listeners.map((f) => f(details)));
  }

  function startRequest(frame, url) {
    frame.url = url;
    const p = (async () => {
      await fire("onBeforeNavigate", { tabId, frameId: frame.id, parentFrameId: 0, url });
      const req = { frame, url, ua: currentUa(), done: false };
      state.requests.push(req);
      if (state.autoLoad) setTimeout(() => commit(req), 0);
    })();
    return p;
  }

  async function redirect(req, url) {
    await fire("onServerRedirect", { tabId, frameId: req.frame.id, parentFrameId: 0, url: req.url });
    req.url = url;
    req.frame.url = url;
    req.ua = currentUa();
  }

  async function commit(req) {
    if (req.done) return;
    req.done = true;
    const frame = req.frame;
    const url = new URL(req.url);
    const window = {};
    const location = {
      ancestorOrigins: ["chrome-extension://pwtest"], pathname: url.pathname,
      reload() { state.reloads++; startRequest(frame, req.url); }
    };
    Object.assign(window, {
      name: frame.pane.name, parent: {}, navigator: {}, screen: {},
      innerWidth: frame.pane.w, innerHeight: frame.pane.h, location, document: { addEventListener() {} }
    });
    window.top = { other: true };
    const listeners = [];
    window.document.addEventListener = (type) => listeners.push(type);
    window.chrome = { runtime: { id: "pwtest" } };
    const context = vm.createContext(window);
    context.window = context;
    frame.context = context;
    frame.window = context;
    // document_start content scripts run before inline page scripts.
    for (const script of registered) {
      for (const file of script.js) vm.runInContext(read(file), context, { filename: file });
    }
    req.early = {
      ua: context.navigator.userAgent || "",
      width: context.screen.width,
      height: context.screen.height,
      drag: listeners.includes("pointerdown")
    };
    await fire("onCommitted", { tabId, frameId: frame.id, parentFrameId: 0, url: req.url });
    await tick();
    frame.emit("load");
  }

  const elements = new Map();
  const $ = (sel) => {
    if (!elements.has(sel)) elements.set(sel, { value: "", checked: false, focus() {}, setAttribute() {} });
    return elements.get(sel);
  };
  const toasts = [];
  const sim = vm.createContext({
    chrome, console, URL, URLSearchParams, setTimeout, clearTimeout, setInterval, clearInterval,
    queueMicrotask, $, navigator: {},
    PW_DEVICES, pwDeviceMeta,
    deviceById: device,
    toast: (m) => toasts.push(m),
    location: { search: initialUrl ? "?url=" + encodeURIComponent(initialUrl) : "" },
    history: { replaceState() {} },
    document: { body: { classList: { toggle() { return true; }, contains() { return true; } } } },
    syncRecordButtons() {}, buildPicker() {}, renderAll() {},
    panes, activePane: 0
  });

  function add(id) {
    const d = device(id);
    const pane = { paneId: "pw-pane-" + (panes.length + 1), deviceId: id, landscape: false, w: d.w, h: d.h };
    pane.iframe = makeFrame(pane);
    pane.name = "pw:" + JSON.stringify({ paneId: pane.paneId, ua: d.ua, w: d.w, h: d.h, dpr: d.dpr });
    panes.push(pane);
    return pane;
  }
  sim.addPane = async (id) => add(id);

  const src = read("simulator.js");
  const code = [
    "let currentUrl = ''; let customDevices = []; let lastSavedDevice = ''; let recordFormat = 'webm';",
    section(src, "function normalizeUrl", "function saveLastDevice"),
    section(src, "function paneDims", "function encodePaneName"),
    section(src, "function paneConfig", "// Outer (framed) size"),
    section(src, "async function sendConfig", "function resetPaneHistory"),
    section(src, "function resetPaneHistory", "function recordPaneNavigation"),
    section(src, "// Panes with the same request headers", "async function rotatePane"),
    section(src, "async function loadUrl", "function download")
  ].join("\n");
  vm.runInContext(code, sim);
  state.toasts = toasts;
  state.panes = panes;
  state.add = add;
  state.ids = ids;
  state.chrome = chrome;
  state.redirect = redirect;
  state.commit = commit;
  state.startRequest = startRequest;
  state.loadUrl = (u) => sim.loadUrl(u);
  state.sendConfig = () => sim.sendConfig();
  state.setActive = (i) => { sim.activePane = i; };
  state.init = () => vm.runInContext(src.slice(src.lastIndexOf("(async () => {")), sim);
  state.currentUa = currentUa;
  return state;
}

const kind = (ua) => !ua ? "desktop" : ua.includes("iPhone") ? "iPhone" : ua.includes("Android") ? "Android" : ua;
const expected = ["iPhone", "iPhone", "Android", "desktop"];

describe("Phone Wrider 2.0 loading", () => {
  it("first page in a new simulator tab waits for dynamic scripts and runs them before early page scripts", async () => {
    const h = harness({ delayRegistration: true, initialUrl: "https://example.com/first" });
    assert.deepEqual(h.registered(), []);
    const opening = h.init();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(h.requests.length, 0, "no frame loads while registration is pending");
    assert.equal(h.panes[0].iframe.src, "");

    h.release();
    await opening;
    assert.deepEqual(h.registered(), ["pw-override", "pw-content"]);
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].url, "https://example.com/first");
    const early = h.requests[0].early;
    assert.equal(kind(early.ua), "iPhone");
    assert.equal(early.width, 402);
    assert.equal(early.height, 874);
    assert.equal(early.drag, true, "drag-to-scroll script is installed");
    assert.equal(kind(h.requests[0].ua), "iPhone");
  });

  it("does not load a frame if script registration fails, and loads on retry", async () => {
    const h = harness({ initialUrl: "" });
    h.add("iphone-17-pro");
    h.failRegistration = true;
    await h.loadUrl("https://example.com/first");
    assert.equal(h.requests.length, 0);
    assert.equal(h.toasts.length, 1);
    h.failRegistration = false;
    await h.loadUrl("https://example.com/first");
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].early.width, 402);
  });

  it("loads devices with the same user agent in parallel and waits between different user agents", async () => {
    const h = harness({ autoLoad: false });
    h.ids.forEach(h.add);
    const done = h.loadUrl("https://example.com/page");
    await waitFor(() => h.requests.length >= 2, "two iPhone requests");
    await tick();
    assert.deepEqual(h.requests.map((r) => kind(r.ua)), ["iPhone", "iPhone"]);
    // Switching the active device during a load must not change the group's headers.
    h.setActive(3);
    await h.sendConfig();

    await h.commit(h.requests[0]);
    await tick();
    assert.equal(h.requests.length, 2, "Pixel waits until both iPhones finish");
    assert.equal(kind(h.currentUa()), "iPhone");

    await h.commit(h.requests[1]);
    await waitFor(() => h.requests.length === 3, "Pixel request");
    assert.equal(kind(h.requests[2].ua), "Android");
    await h.commit(h.requests[2]);
    await waitFor(() => h.requests.length === 4, "MacBook request");
    assert.equal(kind(h.requests[3].ua), "desktop");
    await h.commit(h.requests[3]);
    await done;
    assert.equal(h.reloads, 0);
    assert.deepEqual(h.requests.map((r) => kind(r.early.ua)), ["iPhone", "iPhone", "Android", "desktop"]);
  });

  it("does not reload a redirect or navigation that already landed with the right user agent", async () => {
    const h = harness({ autoLoad: false });
    h.ids.forEach(h.add);
    const done = h.loadUrl("https://example.com/start");
    for (let i = 0; i < 4; i++) {
      await waitFor(() => h.requests.length > i, "request " + i);
      await h.redirect(h.requests[i], "https://example.com/landing");
      await h.commit(h.requests[i]);
    }
    await done;
    assert.equal(h.reloads, 0);

    // A link in the first iPhone starts with the iPhone user agent...
    h.setActive(0);
    await h.sendConfig();
    await h.startRequest(h.panes[0].iframe, "https://example.com/link");
    const link = h.requests[h.requests.length - 1];
    await h.redirect(link, "https://example.com/link-landed");
    // ...and the user selects the MacBook before the page commits.
    h.setActive(3);
    await h.sendConfig();
    await h.commit(link);
    assert.equal(kind(link.ua), "iPhone");
    assert.equal(h.reloads, 0, "correct page is not reloaded");

    // A link that really went out with the wrong user agent is still corrected.
    await h.startRequest(h.panes[2].iframe, "https://example.com/other");
    const wrong = h.requests[h.requests.length - 1];
    assert.equal(kind(wrong.ua), "desktop");
    const before = h.requests.length;
    await h.commit(wrong);
    await waitFor(() => h.requests.length > before, "corrective reload");
    const corrected = h.requests[h.requests.length - 1];
    assert.equal(kind(corrected.ua), expected[2]);
    await h.commit(corrected);
    assert.equal(h.reloads, 1);
  });

  it("packages the GIF worker", () => {
    const pack = read("tools/pack.py");
    assert.match(pack, /^\s*"gif_worker\.js",?\s*$/m);
    assert.ok(fs.existsSync(path.join(ROOT, "gif_worker.js")));
  });
});
