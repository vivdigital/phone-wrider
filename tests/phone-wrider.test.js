const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PW_DEVICES } = require("../devices.js");
const { pwEncodeGif } = require("../gif.js");

const ROOT = path.join(__dirname, "..");

describe("device library", () => {
  it("has current devices, all free, with sane viewports", () => {
    assert.ok(PW_DEVICES.length >= 30);
    const ids = new Set();
    for (const d of PW_DEVICES) {
      assert.ok(!ids.has(d.id), `duplicate id ${d.id}`);
      ids.add(d.id);
      assert.ok(d.w >= 150 && d.w <= 3000, `${d.id} width`);
      assert.ok(d.h >= 150 && d.h <= 3000, `${d.id} height`);
      assert.ok(d.dpr >= 1 && d.dpr <= 4, `${d.id} dpr`);
      if (d.type === "phone") assert.ok(d.ua.includes("Mobile"), `${d.id} mobile UA`);
    }
    for (const id of ["iphone-17-pro-max", "iphone-air", "galaxy-s25-ultra", "pixel-10", "ipad-pro-13"]) {
      assert.ok(ids.has(id), `missing ${id}`);
    }
  });
});

describe("gif encoder", () => {
  it("produces a valid GIF89a blob", async () => {
    const frame = new Uint8ClampedArray(4 * 4 * 4).fill(128);
    const blob = pwEncodeGif([frame, frame], 4, 4, 10);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    assert.equal(String.fromCharCode(...bytes.subarray(0, 6)), "GIF89a");
    assert.equal(bytes[bytes.length - 1], 0x3b);
    assert.ok(bytes.length > 800); // header + 256-color palette + frames
  });
});

describe("packaging", () => {
  it("manifest is MV3 0.1.0 and referenced files exist", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, "0.1.0");
    for (const rel of ["background.js", "content.js", "devices.js", "gif.js",
      "simulator.html", "simulator.js", "simulator.css",
      "icons/icon16.png", "icons/icon128.png"]) {
      assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
    }
  });
});
