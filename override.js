// Runs at document_start in the MAIN world inside Phone Wrider simulator frames
// so inline <head>/<body> scripts see the exact per-pane emulated device APIs
// synchronously on first paint. Does nothing outside simulator frames.
"use strict";
(() => {
  if (window === window.top) return;
  const ancestors = [...(location.ancestorOrigins || [])];
  if (!ancestors.some((o) => o.startsWith("chrome-extension://"))) return;
  if (typeof window.name !== "string" || !window.name.startsWith("pw:")) return;

  let c;
  try { c = JSON.parse(window.name.slice(3)); } catch { return; }
  if (!c || typeof c !== "object") return;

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
})();
