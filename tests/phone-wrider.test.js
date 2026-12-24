const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PW_DEVICES, pwDeviceMeta } = require("../devices.js");
const { pwEncodeGif } = require("../gif.js");
const { ruleIdsForTab, buildSessionRules, resolvePaneConfig } = require("../background.js");

const ROOT = path.join(__dirname, "..");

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
    for (const id of ["iphone-17-pro-max", "iphone-air", "galaxy-s25-ultra", "galaxy-z-fold7", "pixel-10", "ipad-pro-13"]) {
      assert.ok(ids.has(id), `missing ${id}`);
    }
    const ipad = PW_DEVICES.find((d) => d.id === "ipad-pro-13");
    assert.ok(ipad.ua.includes("Macintosh"), "iPadOS uses modern Mac-style Safari UA");
    const s25 = PW_DEVICES.find((d) => d.id === "galaxy-s25-ultra");
    assert.ok(s25.ua.includes("Chrome/145"), "Android UA uses current Chrome 145");
  });

  it("derives accurate platform and client-hint metadata per device", () => {
    const iphone = pwDeviceMeta(PW_DEVICES.find((d) => d.id === "iphone-17-pro"));
    assert.deepEqual(iphone, { platform: "iPhone", chPlatform: "iOS", mobile: true, touch: true });

    const ipad = pwDeviceMeta(PW_DEVICES.find((d) => d.id === "ipad-pro-13"));
    assert.deepEqual(ipad, { platform: "MacIntel", chPlatform: "macOS", mobile: false, touch: true });

    const androidPhone = pwDeviceMeta(PW_DEVICES.find((d) => d.id === "pixel-10"));
    assert.deepEqual(androidPhone, { platform: "Linux armv8l", chPlatform: "Android", mobile: true, touch: true });

    const androidTab = pwDeviceMeta(PW_DEVICES.find((d) => d.id === "galaxy-tab-s10"));
    assert.deepEqual(androidTab, { platform: "Linux armv8l", chPlatform: "Android", mobile: false, touch: true });

    const desktop = pwDeviceMeta(PW_DEVICES.find((d) => d.id === "desktop-fhd"));
    assert.deepEqual(desktop, { platform: "", chPlatform: "", mobile: false, touch: false });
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
      assert.ok(Number.isInteger(id) && id >= 1 && id <= 2147483647, `rule id out of int32 range: ${id}`);
    }
  });

  it("scopes DNR rules strictly to tabId sub_frame and includes Client Hints headers", () => {
    const { removeRuleIds, addRules } = buildSessionRules(42, {
      active: {
        ua: "Mozilla/5.0 (iPhone)",
        mobile: true,
        chPlatform: "iOS"
      }
    });
    assert.equal(removeRuleIds.length, 2);
    assert.equal(addRules.length, 2);
    const [uaRule, frameRule] = addRules;
    assert.deepEqual(uaRule.condition, { tabIds: [42], resourceTypes: ["sub_frame"] });
    assert.deepEqual(frameRule.condition, { tabIds: [42], resourceTypes: ["sub_frame"] });
    const hdrs = Object.fromEntries(uaRule.action.requestHeaders.map((h) => [h.header, h.value]));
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
  it("uses Obsidian dark palette with Wrider Scanner red accent and focus-visible styles", () => {
    const css = fs.readFileSync(path.join(ROOT, "simulator.css"), "utf8");
    assert.ok(css.includes("--bg: #121212;"), "Obsidian base #121212");
    assert.ok(css.includes("--panel: #1a1a1a;"), "Obsidian panel #1a1a1a");
    assert.ok(css.includes("--panel-2: #1f1f1f;"), "Obsidian surface #1f1f1f");
    assert.ok(css.includes("--text: #f5f5f5;"), "Obsidian text #f5f5f5");
    assert.ok(css.includes("--accent: #ff3131;"), "Wrider Scanner red accent");
    assert.ok(css.includes(":focus-visible"), "keyboard focus-visible styles");
  });

  it("supports per-device screenshot corner radius, custom device types, and delete", () => {
    const simJs = fs.readFileSync(path.join(ROOT, "simulator.js"), "utf8");
    const simHtml = fs.readFileSync(path.join(ROOT, "simulator.html"), "utf8");
    assert.ok(simJs.includes("FRAME_RADIUS = { phone: 44, tablet: 26, watch: 34, desktop: 10 }"));
    assert.ok(!simJs.includes("}, 5000);"), "no blind 5s storage poll");
    assert.ok(simJs.includes("deleteCustomDevice"));
    assert.ok(simHtml.includes('name="type"'));
    assert.ok(simHtml.includes('id="nav-back"') && simHtml.includes('id="nav-forward"'));
  });

  it("manifest and package.json are synced at MV3 0.2.1 and all files + icons exist", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, "0.2.1");
    assert.equal(pkg.version, manifest.version);
    assert.ok([...manifest.description].length <= 132, "CWS description <= 132 chars");
    for (const rel of [
      "background.js", "content.js", "override.js", "devices.js", "gif.js",
      "simulator.html", "simulator.js", "simulator.css",
      "icons/icon16.png", "icons/icon32.png", "icons/icon48.png", "icons/icon128.png"
    ]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
    }
  });
});
