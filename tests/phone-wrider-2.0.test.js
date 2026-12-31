const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pwEncodeGif, pwCreateGifEncoder } = require("../gif.js");
const { buildSessionRules } = require("../background.js");

const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Phone Wrider 2.0 panel redesign", () => {
  it("uses an arrow Load button inside the URL field, and Enter still submits the form", () => {
    const html = read("simulator.html");
    const form = html.slice(html.indexOf('<form id="url-form">'), html.indexOf("</form>"));
    assert.ok(form.includes('class="url-field"'), "URL field wrapper");
    assert.ok(form.indexOf('id="url"') < form.indexOf('class="primary url-go"'), "arrow button sits in the field");
    assert.ok(form.includes('type="submit"') && form.includes('aria-label="Load URL"'));
    assert.ok(!/>Go<\/button>/.test(html), "text Go button removed");
    assert.ok(read("simulator.js").includes('$("#url-form").addEventListener("submit"'), "Enter submits");
    assert.ok(read("simulator.css").includes(".url-field .url-go"), "arrow button positioned inside the field");
  });

  it("shows a visible Add device button and keeps Custom devices in the Devices… menu", () => {
    const html = read("simulator.html");
    assert.ok(html.includes('id="devices-menu-btn"') && html.includes(">Devices…</button>"));
    const menu = html.slice(html.indexOf('id="devices-menu"'), html.indexOf('id="add-pane-hint"'));
    assert.ok(!menu.includes('id="add-pane"') && menu.includes('id="custom-device"'));
    assert.equal((menu.match(/role="menuitem"/g) || []).length, 1);
    const actions = html.slice(html.indexOf('class="device-actions"'), html.indexOf('class="devices-menu-wrap"'));
    assert.ok(actions.includes('id="add-pane"') && actions.includes(">+ Add device</button>"));
    assert.ok(!actions.includes("hidden"), "Add device is visible");
    assert.ok(!html.includes('id="section-capture"'), "Capture section moved out of the panel");
  });

  it("puts Rotate and Zoom on one row and folds Settings at the bottom", () => {
    const html = read("simulator.html");
    const row = html.slice(html.indexOf('class="view-row"'), html.indexOf('id="frame-toggle"'));
    assert.ok(row.includes('id="rotate"') && row.includes('id="zoom"'), "Rotate and Zoom share a row");
    assert.ok(html.includes('<details class="panel-section settings-fold" id="section-settings">'), "Settings is collapsed");
    assert.ok(!/<details[^>]*\sopen/.test(html), "Settings starts collapsed");
    const settings = html.slice(html.indexOf('id="section-settings"'));
    assert.ok(settings.includes('id="shot-frame"'), "Screenshot includes lives under Settings");
    assert.ok(settings.includes('id="glow-toggle"'), "Canvas glow lives under Settings");
  });

  it("uses a thin dark hover-only scrollbar and smaller, dimmer section labels", () => {
    const css = read("simulator.css");
    assert.ok(css.includes("#panel-body::-webkit-scrollbar { width: 6px; }"));
    assert.ok(css.includes("#panel-body:hover::-webkit-scrollbar-thumb"));
    assert.ok(/\.panel-section h2 \{[^}]*font-size: 10px;[^}]*color: #7d7d7d;/.test(css));
  });

  it("shows only the device name above each device and keeps the size in the dropdown", () => {
    const js = read("simulator.js");
    assert.ok(js.includes('<div class="pane-title"><span class="name"></span></div>'), "no resolution span in the pane header");
    assert.ok(!js.includes("pane.metaEl"), "resolution label is no longer written");
    assert.ok(js.includes("`${d.name} — ${d.w}×${d.h}`"), "dropdown still shows the size");
  });

  it("moves Screenshot and Record into each pane toolbar with a Record split menu", () => {
    const js = read("simulator.js");
    assert.ok(js.includes('class="pane-shot"'), "screenshot in the pane toolbar");
    assert.ok(js.includes('class="pane-record"') && js.includes('class="pane-record-menu-btn"'));
    for (const f of ["webm", "mp4", "gif"]) assert.ok(js.includes(`data-format="${f}"`), `${f} in the split menu`);
    const html = read("simulator.html");
    assert.ok(!html.includes('id="record-format"') && !html.includes('id="record"') && !html.includes('id="screenshot"'),
      "panel capture controls removed");
  });

  it("uses a subtler selected-device outline", () => {
    const css = read("simulator.css");
    const block = css.slice(css.lastIndexOf(".device-slot.active select {"));
    const rule = block.slice(0, block.indexOf("}"));
    assert.ok(!rule.includes("var(--accent)") && !rule.includes("#ff3131"), "active slot no longer uses bright Wrider Red");
  });

  it("manifest description has no promotional wording and version is 2.0.1", () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.equal(manifest.version, "2.0.1");
    assert.ok(!/\bfree\b/i.test(manifest.description), "no 'free' in the manifest description");
    assert.ok([...manifest.description].length <= 132);
    assert.ok(!fs.existsSync(path.join(ROOT, "_locales")), "no locale files carry the wording");
  });
});

describe("Phone Wrider 2.0 review fixes", () => {
  it("Back/Forward use each pane's own URL history instead of the shared tab history", () => {
    const js = read("simulator.js");
    const bg = read("background.js");
    assert.ok(js.includes("function recordPaneNavigation(pane, url)"));
    assert.ok(js.includes("pane.histIndex = next;"));
    assert.ok(bg.includes('msg.dir === "reload"'), "background history.go is only used for reload");
    const nav = js.slice(js.indexOf("async function navigatePane"), js.indexOf("// Loads are serialized"));
    const backBranch = nav.slice(nav.indexOf('if (!Array.isArray(pane.hist)) return;'));
    assert.ok(!backBranch.includes("pw-history"), "back/forward never call the shared history helper");
  });

  it("removePaneAt keeps the same device active when a device to its left is removed", () => {
    const js = read("simulator.js");
    const fn = js.slice(js.indexOf("function removePaneAt"), js.indexOf("function renderDeviceSlots"));
    assert.ok(fn.includes("if (index < activePane) activePane -= 1;"));
  });

  it("drag-to-scroll only turns on inside this extension's own frames", () => {
    const js = read("content.js");
    assert.ok(js.includes("chrome.runtime.id"));
    assert.ok(js.includes("ancestors.includes(selfOrigin)"));
    assert.ok(!js.includes('startsWith("chrome-extension://")'), "no longer matches any extension parent");
  });

  it("header rules can target the pane that is loading, and loads are serialized", () => {
    const cfg = {
      active: { paneId: "b", ua: "", mobile: false },
      panes: [
        { paneId: "a", ua: "Mozilla/5.0 (iPhone)", mobile: true, chPlatform: "iOS" },
        { paneId: "b", ua: "", mobile: false }
      ]
    };
    const phone = buildSessionRules(7, cfg, cfg.panes[0]).addRules.find((r) => r.action.requestHeaders);
    const hdrs = Object.fromEntries(phone.action.requestHeaders.map((h) => [h.header, h.value]));
    assert.equal(hdrs["user-agent"], "Mozilla/5.0 (iPhone)");
    assert.equal(hdrs["sec-ch-ua-mobile"], "?1");
    assert.deepEqual(phone.condition, { tabIds: [7], resourceTypes: ["sub_frame"] });
    const desktop = buildSessionRules(7, cfg, cfg.panes[1]).addRules.find((r) => r.action.requestHeaders);
    assert.equal(desktop, undefined, "desktop pane sends the browser's own UA");
    const js = read("simulator.js");
    assert.ok(js.includes("function loadPane(pane, url)") && js.includes('type: "pw-prepare-load"'));
    const direct = js.match(/(?:iframe|frame)\.src\s*=/g) || [];
    assert.equal(direct.length, 1, "only the loader assigns pane iframe src");
    const loader = js.slice(js.indexOf("async function runLoadQueue"), js.indexOf("async function rotatePane"));
    assert.ok(loader.includes("frame.src = item.url"));
    assert.ok(read("background.js").includes("async function correctPaneHeaders"), "in-pane navigations are corrected to the pane's own UA");
  });

  it("rotating re-applies the screen overrides with the rotated size", () => {
    const js = read("simulator.js");
    const fn = js.slice(js.indexOf("async function rotatePane"), js.indexOf("async function addPane"));
    assert.ok(fn.includes("pane.iframe.name = encodePaneName(pane)"));
    assert.ok(fn.includes("sendConfig({ reinject: true })"));
    assert.ok(read("background.js").includes("async function reinjectOverrides"));
  });

  it("GIF recording encodes frames as they arrive in a worker", async () => {
    const js = read("simulator.js");
    assert.ok(js.includes('new Worker("gif_worker.js")'));
    assert.ok(!js.includes("frames.push("), "raw frames are no longer accumulated");
    assert.ok(read("gif_worker.js").includes("encoder.addFrame"));
    assert.ok(read("tools/pack.py").includes("gif_worker.js"), "worker is packaged");
    const mk = (i) => { const a = new Uint8ClampedArray(6 * 5 * 4); for (let k = 0; k < a.length; k++) a[k] = (k * 7 + i * 31) & 255; return a; };
    const frames = [0, 1, 2, 3].map(mk);
    const batch = new Uint8Array(await pwEncodeGif(frames, 6, 5, 10).arrayBuffer());
    const enc = pwCreateGifEncoder(6, 5, 10);
    for (const f of frames) enc.addFrame(f);
    assert.equal(enc.frames, 4);
    assert.deepEqual([...enc.finish()], [...batch], "streaming output matches one-shot output");
  });

  it("content scripts load only while Phone Wrider is open, with no new permissions", () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.equal(manifest.content_scripts, undefined, "no static content scripts on every site");
    assert.deepEqual([...manifest.permissions].sort(), ["declarativeNetRequest", "scripting", "storage", "webNavigation"]);
    assert.deepEqual(manifest.host_permissions, ["<all_urls>"]);
    const bg = read("background.js");
    assert.ok(bg.includes("chrome.scripting.registerContentScripts"));
    assert.ok(bg.includes("chrome.scripting.unregisterContentScripts"));
    assert.ok(bg.includes('runAt: "document_start", world: "MAIN"'), "MAIN-world overrides still run at document_start");
  });
});
