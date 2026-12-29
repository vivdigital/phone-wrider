const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PW_DEVICES, pwDeviceMeta, pwFrameFamily } = require("../devices.js");
const { pwEncodeGif } = require("../gif.js");
const { ruleIdsForTab, buildSessionRules, resolvePaneConfig, historyDeltaForDirection,
  isSimulatorTabUrl, resolveDesktopUrl, simulatorQueryUrl } = require("../background.js");

const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("device library", () => {
  it("has current devices, all free, with sane viewports and modern UAs", () => {
    assert.ok(PW_DEVICES.length >= 35);
    const ids = new Set();
    for (const d of PW_DEVICES) {
      assert.ok(!ids.has(d.id), `duplicate id ${d.id}`);
      ids.add(d.id);
      assert.ok(d.w >= 150 && d.w <= 3000, `${d.id} width`);
      assert.ok(d.h >= 150 && d.h <= 3000, `${d.id} height`);
      assert.ok(d.dpr >= 1 && d.dpr <= 4, `${d.id} dpr`);
      if (d.type === "phone") assert.ok(d.ua.includes("Mobile"), `${d.id} mobile UA`);
    }
    for (const id of ["iphone-17-pro-max", "iphone-air", "galaxy-s25-ultra",
      "galaxy-z-fold7", "pixel-10", "ipad-pro-13", "macbook-air-13", "macbook-pro-14"]) {
      assert.ok(ids.has(id), `missing ${id}`);
    }
    const ipad = PW_DEVICES.find((d) => d.id === "ipad-pro-13");
    assert.ok(ipad.ua.includes("Macintosh"), "iPadOS uses modern Mac-style Safari UA");
    const s25 = PW_DEVICES.find((d) => d.id === "galaxy-s25-ultra");
    assert.ok(s25.ua.includes("Chrome/145"), "Android UA uses current Chrome 145");
  });

  it("derives accurate platform and client-hint metadata per device", () => {
    const meta = (id) => pwDeviceMeta(PW_DEVICES.find((d) => d.id === id));
    assert.deepEqual(meta("iphone-17-pro"),
      { platform: "iPhone", chPlatform: "iOS", mobile: true, touch: true });
    assert.deepEqual(meta("ipad-pro-13"),
      { platform: "MacIntel", chPlatform: "macOS", mobile: false, touch: true });
    assert.deepEqual(meta("pixel-10"),
      { platform: "Linux armv8l", chPlatform: "Android", mobile: true, touch: true });
    assert.deepEqual(meta("galaxy-tab-s10"),
      { platform: "Linux armv8l", chPlatform: "Android", mobile: false, touch: true });
    assert.deepEqual(meta("macbook-air-13"),
      { platform: "", chPlatform: "", mobile: false, touch: false });
    assert.deepEqual(meta("desktop-fhd"),
      { platform: "", chPlatform: "", mobile: false, touch: false });
  });

  it("maps every device to a CSS frame family", () => {
    const fam = (id) => pwFrameFamily(PW_DEVICES.find((d) => d.id === id));
    assert.equal(fam("iphone-17-pro"), "iphone");
    assert.equal(fam("galaxy-s25-ultra"), "android");
    assert.equal(fam("pixel-10"), "android");
    assert.equal(fam("ipad-pro-11"), "tablet");
    assert.equal(fam("galaxy-tab-s10"), "tablet");
    assert.equal(fam("apple-watch"), "watch");
    assert.equal(fam("macbook-air-13"), "macbook");
    assert.equal(fam("laptop"), "laptop");
    assert.equal(fam("desktop-fhd"), "desktop");
    for (const d of PW_DEVICES) {
      assert.ok(["iphone", "android", "tablet", "watch", "macbook", "laptop", "desktop"]
        .includes(pwFrameFamily(d)), `${d.id} frame family`);
    }
    // Custom devices derive a family from type/brand.
    assert.equal(pwFrameFamily({ type: "phone", brand: "Custom" }), "android");
    assert.equal(pwFrameFamily({ type: "tablet", brand: "Custom" }), "tablet");
    assert.equal(pwFrameFamily({ type: "desktop", brand: "Apple" }), "macbook");
    assert.equal(pwFrameFamily({ type: "laptop", brand: "Apple" }), "macbook");
    assert.equal(pwFrameFamily({ type: "laptop", brand: "Custom" }), "laptop");
    // MacBooks group under laptops in the picker, not desktops.
    for (const id of ["macbook-air-13", "macbook-pro-14", "laptop"]) {
      assert.equal(PW_DEVICES.find((d) => d.id === id).type, "laptop", `${id} type`);
    }
  });
});

describe("background per-tab DNR rules and per-pane resolution", () => {
  it("generates unique, 32-bit-safe rule IDs per tab even for large Chrome tab IDs", () => {
    const a = ruleIdsForTab(1136077545);
    const b = ruleIdsForTab(1136077546);
    assert.notEqual(a.ua, b.ua);
    assert.notEqual(a.frame, b.frame);
    assert.notEqual(a.ua, a.frame);
    for (const id of [a.ua, a.frame, b.ua, b.frame]) {
      assert.ok(Number.isInteger(id) && id >= 1 && id <= 2147483647,
        `rule id out of int32 range: ${id}`);
    }
  });

  it("scopes DNR rules strictly to tabId sub_frame and includes Client Hints headers", () => {
    const { removeRuleIds, addRules } = buildSessionRules(42, {
      active: { ua: "Mozilla/5.0 (iPhone)", mobile: true, chPlatform: "iOS" }
    });
    assert.equal(removeRuleIds.length, 2);
    assert.equal(addRules.length, 2);
    const [uaRule, frameRule] = addRules;
    assert.deepEqual(uaRule.condition, { tabIds: [42], resourceTypes: ["sub_frame"] });
    assert.deepEqual(frameRule.condition, { tabIds: [42], resourceTypes: ["sub_frame"] });
    const hdrs = Object.fromEntries(
      uaRule.action.requestHeaders.map((h) => [h.header, h.value]));
    assert.equal(hdrs["user-agent"], "Mozilla/5.0 (iPhone)");
    assert.equal(hdrs["sec-ch-ua-mobile"], "?1");
    assert.equal(hdrs["sec-ch-ua-platform"], '"iOS"');
  });

  it("resolves side-by-side pane configs by frame name and falls back to viewport size", () => {
    const iphonePane = { paneId: "pw-pane-1", type: "phone", ua: "iPhoneUA", dpr: 3, w: 402, h: 874, touch: true };
    const desktopPane = { paneId: "pw-pane-2", type: "desktop", ua: "", dpr: 1, w: 1920, h: 1080, touch: false };
    const cfg = { activePaneId: "pw-pane-2", active: desktopPane, panes: [iphonePane, desktopPane] };
    assert.equal(resolvePaneConfig(cfg, "pw-pane-1", 402, 874), iphonePane);
    assert.equal(resolvePaneConfig(cfg, "pw-pane-2", 1920, 1080), desktopPane);
    assert.equal(resolvePaneConfig(cfg, "", 402, 874), iphonePane);
    assert.equal(resolvePaneConfig(cfg, "unknown", 999, 999), desktopPane);
  });
});

describe("gif encoder", () => {
  it("produces a valid GIF89a blob", async () => {
    const frame = new Uint8ClampedArray(4 * 4 * 4).fill(128);
    const blob = pwEncodeGif([frame, frame], 4, 4, 10);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(String.fromCharCode(...bytes.subarray(0, 6)), "GIF89a");
    assert.equal(bytes[bytes.length - 1], 0x3b);
    assert.ok(bytes.length > 800);
  });
});

describe("UI & packaging", () => {
  it("uses Obsidian dark palette with Wrider Red accent and focus-visible styles", () => {
    const css = read("simulator.css");
    assert.ok(css.includes("--bg: #121212;"), "Obsidian base #121212");
    assert.ok(css.includes("--panel: #1a1a1a;"), "Obsidian panel #1a1a1a");
    assert.ok(css.includes("--panel-2: #1f1f1f;"), "Obsidian surface #1f1f1f");
    assert.ok(css.includes("--text: #f5f5f5;"), "Obsidian text #f5f5f5");
    assert.ok(css.includes("--accent: #ff3131;"), "Wrider Red accent");
    assert.ok(css.includes(":focus-visible"), "keyboard focus-visible styles");
  });

  it("has a left folding panel with sectioned controls and a centered stage", () => {
    const html = read("simulator.html");
    const css = read("simulator.css");
    const js = read("simulator.js");
    assert.ok(html.includes('id="panel"'), "left panel");
    assert.ok(html.includes('id="panel-rail"'), "collapsed icon rail");
    for (const section of ["site", "device", "view", "settings"]) {
      assert.ok(html.includes(`id="section-${section}"`), `${section} section`);
      assert.ok(html.includes(`data-section="${section}"`), `${section} rail button`);
    }
    assert.ok(!html.includes('id="toolbar"'), "old top toolbar is gone");
    assert.ok(html.includes('id="stage-row"'), "centered stage row");
    assert.ok(css.includes("margin: auto"), "stage row centers as a group");
    assert.ok(css.includes("body.panel-expanded #panel"), "expanded panel state");
    assert.ok(js.includes("pwPanelExpanded"), "panel state remembered");
    // Canvas is lighter than the device frames so devices pop.
    assert.ok(css.includes("--canvas: #2b2b2e;"), "mid-charcoal canvas");
    assert.ok(css.includes("body.glow #stage"), "canvas glow");
  });

  it("renders realistic CSS frames per family and a screenshot frame toggle", () => {
    const css = read("simulator.css");
    const html = read("simulator.html");
    const js = read("simulator.js");
    for (const family of ["iphone", "android", "tablet", "watch", "macbook", "laptop", "desktop"]) {
      assert.ok(css.includes(`.frame-${family}`), `${family} frame styles`);
    }
    assert.ok(css.includes(".laptop-base"), "laptop wedge base");
    // 1.0.0: light metallic rim + silver base so devices pop on charcoal.
    assert.ok(css.includes("inset 0 0 0 2px #eef0f3"), "bright titanium rim");
    assert.ok(css.includes("#c9ced6"), "silver laptop base");
    assert.ok(css.includes(".hw-crown"), "watch crown");
    assert.ok(css.includes(".wordmark"), "laptop wordmark");
    assert.ok(html.includes('id="shot-frame"'), "screenshot frame/screen toggle");
    assert.ok(js.includes('mode === "screen"'), "screen-only capture path");
    assert.ok(js.includes("FRAME_RADIUS = { phone: 44, tablet: 26, watch: 34, laptop: 10, desktop: 10 }"));
    assert.ok(!js.includes("}, 5000);"), "no blind 5s storage poll");
    assert.ok(js.includes("deleteCustomDevice"));
    assert.ok(html.includes('name="type"'));
    assert.ok(!html.includes('id="nav-back"') && !html.includes('id="nav-forward"'),
      "panel Back/Forward buttons are gone (moved to panes)");
    // Regressions verified across 0.3.0 & 1.0.0 (kept in 1.1.0):
    assert.ok(js.includes("(offsetX * scale)"), "deviceEl left offset is scaled to .device-scaler space");
    assert.ok(js.includes("(offsetY * scale)"), "deviceEl top offset is scaled to .device-scaler space");
    assert.ok(js.includes('pane.landscape && family === "iphone"'), "landscape phone extra offsets reserved");
    assert.ok(js.includes('family === "watch"'), "watch framed screenshot keeps band silhouette unclipped");
    assert.ok(js.includes('$("#panel-toggle").title = panelExpanded'), "panel toggle tooltip synced on init");
    assert.ok(js.includes("stageAvailW"), "fit zoom accounts for inter-pane gaps");
    assert.ok(js.includes('$("#panel").addEventListener("transitionend"'), "stage refits after panel width transition");
    const delFn = js.slice(js.indexOf("async function deleteCustomDevice"), js.indexOf("function paneDims"));
    assert.ok(delFn.includes("p.syncHardware()"), "deleting a custom device refreshes pane hardware");
  });

  it("shows one device dropdown per slot, capped at 4, active highlighted", () => {
    const html = read("simulator.html");
    const css = read("simulator.css");
    const js = read("simulator.js");
    assert.ok(html.includes('id="device-slots"'), "slot container");
    assert.ok(!html.includes('id="device-picker"'), "single active picker is gone");
    assert.ok(html.includes('id="add-pane-hint"') && html.includes("Max 4 devices"),
      "max-devices hint");
    assert.ok(js.includes("const MAX_PANES = 4;"), "4-device cap");
    assert.ok(js.includes("renderDeviceSlots"), "slot renderer");
    assert.ok(js.includes("`Slot ${i + 1}`"), "slots are numbered");
    assert.ok(js.includes("if (i > 0)"), "only slots beyond the first get a remove control");
    assert.ok(js.includes("slot-remove") && js.includes("removePaneAt"), "slot remove");
    assert.ok(js.includes("addBtn.disabled = atMax"), "Add disabled at max");
    assert.ok(js.includes("changeSlotDevice"), "dropdown drives its own pane");
    assert.ok(js.includes("setActivePane"), "clicking slot/pane activates it");
    assert.ok(css.includes(".device-slot.active select"), "active slot red outline");
    assert.ok(css.includes("border-color: var(--accent)"), "active outline uses Wrider Red");
    // Saved-state migration unchanged: last device still restored/saved.
    assert.ok(js.includes("pwLastDevice"), "last-device persistence kept");
  });

  it("puts Back/Forward/Reload on each pane, wired to that pane only", () => {
    const html = read("simulator.html");
    const css = read("simulator.css");
    const js = read("simulator.js");
    // Panel Site section keeps URL + Go only.
    assert.ok(!html.includes('id="reload"'), "panel Reload button is gone");
    assert.ok(html.includes('id="url"') && html.includes('class="primary url-go"'),
      "URL field and the arrow Load button stay in the panel");
    // Per-pane button bar in the pane head markup.
    assert.ok(js.includes('class="pane-nav"'), "pane nav button bar");
    for (const cls of ["pane-back", "pane-forward", "pane-reload"]) {
      assert.ok(js.includes(`class="${cls}"`), `${cls} button`);
    }
    assert.ok(js.includes('aria-label="Page navigation for this device"'));
    // Distinct glyphs/labels: reload != rotate.
    assert.ok(js.includes('title="Reload page" aria-label="Reload page"'));
    assert.ok(js.includes('title="Rotate device" aria-label="Rotate device"'));
    assert.ok(html.includes('title="Rotate device" aria-label="Rotate device"'),
      "panel Rotate also labelled distinctly");
    assert.ok(js.includes('<rect x="8" y="3" width="8" height="18" rx="2"/>'),
      "rotate glyph includes a phone outline");
    assert.ok(!js.includes('title="Rotate">⟳'), "old ambiguous rotate glyph gone");
    // Wiring targets the button's own pane, never panes[activePane].
    assert.ok(js.includes('navigatePane(pane, "back")'));
    assert.ok(js.includes('navigatePane(pane, "forward")'));
    assert.ok(js.includes('navigatePane(pane, "reload")'));
    assert.ok(js.includes('type: "pw-history", paneId: pane.paneId, dir'));
    assert.ok(!js.includes('$("#nav-back")') && !js.includes('$("#reload")'),
      "old panel nav wiring removed");
    assert.ok(css.includes(".pane-nav"), "pane nav bar styled");
    // Single-line compact pane head: one 30px nowrap row, title ellipsizes,
    // buttons never wrap; fit math reclaims the saved height.
    assert.ok(css.includes("height: 30px; min-height: 30px"),
      "pane head is one 30px row");
    assert.ok(css.includes("display: flex; flex-wrap: nowrap; align-items: center"),
      "pane head never wraps to a second line");
    assert.ok(css.includes(".pane-title {") && css.includes("flex: 1 1 auto; min-width: 0"),
      "title shrinks instead of wrapping");
    assert.ok(css.includes("text-overflow: ellipsis"),
      "name/dimensions ellipsize when narrow");
    assert.ok(js.includes("(stage.clientHeight - headReserve)"),
      "fit math reserves the header height in use");
    assert.ok(js.includes("? 110 : 94"),
      "fit math reserves 94px for the compact head, 110px when stacked");
    // Narrow panes stack the name above the buttons (1.1.0 layout) so the
    // device name stays readable; very narrow panes shrink the buttons so
    // they stay inside their own pane.
    assert.ok(css.includes(".pane.pane-stacked .pane-head"),
      "narrow panes fall back to the stacked header");
    assert.ok(css.includes('grid-template-areas: "title title" "nav actions"'),
      "stacked header puts the name on its own line");
    assert.ok(js.includes("PANE_STACK_BELOW = 380") && js.includes("syncPaneHeadLayout"),
      "header layout follows the pane width");
    assert.ok(css.includes(".pane.pane-stacked.pane-tight .pane-head button"),
      "very narrow panes shrink the stacked buttons");
    assert.ok(css.includes("contain: inline-size"),
      "pane head never widens the pane past the device");
    // Background maps directions, reload = history.go(0) on that frame.
    assert.equal(historyDeltaForDirection("back"), -1);
    assert.equal(historyDeltaForDirection("forward"), 1);
    assert.equal(historyDeltaForDirection("reload"), 0);
  });

  it("Go button uses the muted crimson, not the bright Wrider Red, with no text shadow", () => {
    const css = read("simulator.css");
    const block = css.slice(css.indexOf("button.primary {"));
    const primary = block.slice(0, block.indexOf("select:hover"));
    assert.ok(primary.includes("background: #9e1b22"), "Go base is muted crimson");
    assert.ok(primary.includes("border-color: #87161c"), "Go border is the finalized crimson border");
    assert.ok(primary.includes("button.primary:hover { background: #c2353b"), "Go hover");
    assert.ok(primary.includes("button.primary:active { background: #b8252d"), "Go pressed");
    assert.ok(primary.includes("text-shadow: none"), "no text shadow on Go");
    assert.ok(!primary.includes("var(--accent)") && !primary.includes("#ff4545"),
      "Go no longer uses the bright accent red");
    assert.ok(css.includes("--accent: #ff3131;"), "scanner/slot accent stays bright Wrider Red");
  });

  it("manifest and package.json are synced at MV3 2.0.0 and all files + icons exist", () => {
    const manifest = JSON.parse(read("manifest.json"));
    const pkg = JSON.parse(read("package.json"));
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, "2.0.0");
    assert.equal(pkg.version, manifest.version);
    assert.ok([...manifest.description].length <= 132, "CWS description <= 132 chars");
    for (const rel of [
      "background.js", "content.js", "override.js", "devices.js", "gif.js",
      "simulator.html", "simulator.js", "simulator.css",
      "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png",
      ".github/workflows/ci.yml"
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
    }
  });
});

describe("toolbar-icon desktop toggle", () => {
  const SIM = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/simulator.html";

  it("detects simulator tabs and ignores normal pages", () => {
    assert.equal(isSimulatorTabUrl(SIM, SIM), true);
    assert.equal(isSimulatorTabUrl(SIM + "?url=https%3A%2F%2Fexample.com%2F", SIM), true);
    assert.equal(isSimulatorTabUrl("https://example.com/", SIM), false);
    assert.equal(isSimulatorTabUrl("chrome-extension://other/simulator.html", SIM), false);
    assert.equal(isSimulatorTabUrl(undefined, SIM), false);
    assert.equal(isSimulatorTabUrl(SIM, ""), false);
  });

  it("prefers the live navigated URL over the ?url= fallback", () => {
    const tabUrl = SIM + "?url=" + encodeURIComponent("https://example.com/start");
    assert.equal(resolveDesktopUrl("https://example.com/live/page", tabUrl),
      "https://example.com/live/page");
    assert.equal(resolveDesktopUrl("", tabUrl), "https://example.com/start");
    assert.equal(resolveDesktopUrl(undefined, tabUrl), "https://example.com/start");
    assert.equal(resolveDesktopUrl("about:blank", tabUrl), "https://example.com/start");
  });

  it("reads the ?url= fallback and decodes it", () => {
    const tabUrl = SIM + "?url=" + encodeURIComponent("http://localhost:8080/a?b=1&c=2");
    assert.equal(simulatorQueryUrl(tabUrl), "http://localhost:8080/a?b=1&c=2");
    assert.equal(simulatorQueryUrl(SIM), "");
  });

  it("guards against non-http(s) and empty URLs", () => {
    assert.equal(resolveDesktopUrl("", SIM), "");
    assert.equal(resolveDesktopUrl("javascript:alert(1)", SIM + "?url=" + encodeURIComponent("javascript:alert(1)")), "");
    assert.equal(resolveDesktopUrl("chrome://settings", SIM + "?url=" + encodeURIComponent("file:///etc/passwd")), "");
    assert.equal(resolveDesktopUrl("not a url", SIM + "?url=::::"), "");
  });

  it("cleans up tab state and session DNR rules before navigating the tab", () => {
    const bg = read("background.js");
    const start = bg.indexOf("isSimulatorTabUrl(tab.url, simBase)");
    const end = bg.indexOf("chrome.tabs.create", start);
    const block = bg.slice(start, end);
    assert.ok(start > 0 && end > start, "toggle branch exists before normal-tab open");
    assert.ok(block.includes("pw-current-url"), "asks simulator for live URL");
    assert.ok(block.includes("if (!dest) return;"), "leaves tab alone without an http(s) URL");
    const del = block.indexOf("tabConfig.delete(tab.id)");
    const rules = block.indexOf("removeRuleIds: [ids.ua, ids.frame]");
    const nav = block.indexOf("chrome.tabs.update(tab.id, { url: dest })");
    assert.ok(del > 0 && rules > del && nav > rules,
      "deletes tabConfig, removes DNR rules, then navigates");
    assert.ok(block.includes("ruleIdsForTab(tab.id)"), "uses this tab's rule ids");
    const sim = read("simulator.js");
    assert.ok(sim.includes('msg.type === "pw-current-url"'), "simulator answers live URL query");
  });
});

describe("Wrider family standing style", () => {
  it("panel wordmark uses the Clip Wrider white + Wrider Red style", () => {
    const html = read("simulator.html");
    assert.ok(html.includes('<span class="brand-text">Phone <span class="brand-wrider">Wrider</span></span>'), "wordmark markup");
    const css = read("simulator.css");
    assert.ok(css.includes(".brand-text { font-family: system-ui, sans-serif; font-size: 19px; font-weight: 700; letter-spacing: .3px; color: #f5f5f5; }"));
    assert.ok(css.includes(".brand-text .brand-wrider { color: #ff3131; font-style: italic; }"));
  });

  it("Go and recording buttons use muted crimson with #f5f5f5 text", () => {
    const css = read("simulator.css");
    assert.ok(css.includes("background: #9e1b22; border-color: #87161c; color: #f5f5f5;"));
    assert.ok(css.includes("button.recording { background: #9e1b22; color: #f5f5f5; border-color: #87161c;"));
  });
});

// Finalized Wrider Family Style Guide (Fred + Lumen, 2026-12-26).
describe("Finalized Wrider family style guide", () => {
  const fsx = require("node:fs");
  function walk(dir, out = []) {
    for (const e of fsx.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === ".git" || e.name === "node_modules") continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out); else out.push(p);
    }
    return out;
  }
  it("no third-party car-brand names remain anywhere in the repository", () => {
    const banned = new RegExp(["k" + "itt", "knight" + ".?" + "rider"].join("|"), "i");
    const hits = walk(ROOT).filter((f) => banned.test(fsx.readFileSync(f).toString("latin1"))).map((f) => path.relative(ROOT, f));
    assert.deepEqual(hits, []);
  });
  it("Wrider Scanner uses the cool crimson LED palette", () => {
    const css = read("simulator.css");
    assert.ok(css.includes(".scanner { display: inline-flex; gap: 2px; background: #0a0a0c; border: 1px solid #2b1013;"), "housing");
    assert.ok(css.includes(".scanner i { width: 5px; height: 8px; border-radius: 2px; background: #2e0a0d;"), "idle");
    assert.ok(css.includes("12% { background: #e62932; box-shadow: 0 0 8px 2px rgba(230, 41, 50, .75); }"), "lit");
    assert.ok(css.includes("30% { background: #87161c; }"), "trail");
    for (const old of ["#0a0a10", "#2a0a0c", "#3d0608", "#ff2a2a", "#7a0d10"]) assert.ok(!css.toLowerCase().includes(old), old);
    assert.ok(read("simulator.html").includes('class="scanner wrider-scanner"'), "shared .wrider-scanner class");
  });
  it("italic Wrider wordmark and finalized muted crimson CTA states", () => {
    const css = read("simulator.css");
    assert.ok(css.includes(".brand-text .brand-wrider { color: #ff3131; font-style: italic; }"));
    assert.ok(css.includes("background: #9e1b22; border-color: #87161c; color: #f5f5f5;"));
    assert.ok(css.includes("button.primary:hover { background: #c2353b; border-color: #87161c; }"));
    assert.ok(css.includes("button.primary:active { background: #b8252d; border-color: #87161c; }"));
  });
  it("Machined Soft-Square controls, crimson checkboxes, no text-shadow", () => {
    const css = read("simulator.css");
    assert.ok(css.includes("button, input, select, textarea { border-radius: 8px; }"));
    assert.ok(/input\[type="checkbox"\] \{[^}]*border-radius: 4px;/.test(css));
    assert.ok(css.includes('input[type="checkbox"]:checked { background-color: #9e1b22; border-color: #87161c;'));
    assert.ok((css.match(/text-shadow\s*:\s*([^;}]*)/gi) || []).every((d) => /:\s*none\s*$/i.test(d.trim())), "no text-shadow");
    assert.ok(css.includes("--bg: #121212;") && css.includes("--panel: #1a1a1a;"));
  });
});

describe("simulator iframe sandbox warning", () => {
  it("simulator iframes carry no sandbox attribute, including recreated panes", () => {
    const js = read("simulator.js");
    const html = read("simulator.html");
    const iframes = js.match(/<iframe\b[^>]*>/g) || [];
    assert.ok(iframes.length >= 1, "pane template renders an iframe");
    for (const tag of iframes) assert.ok(!/\bsandbox\b/i.test(tag), `sandbox on ${tag}`);
    assert.ok(!/<iframe\b[^>]*\bsandbox\b/i.test(html), "simulator.html iframe has no sandbox");
    assert.ok(!/\.sandbox\b|setAttribute\(\s*["']sandbox/.test(js),
      "replacePaneIframe does not re-apply a sandbox attribute");
    assert.ok(!/\bsandbox\s*=/.test(js), "no sandbox assignment remains");
  });
});
