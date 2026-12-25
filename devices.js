// Device library. w/h are CSS viewport pixels in portrait, dpr is the
// device pixel ratio. Every device is free — that is the point.
"use strict";

const IOS_UA = (os = "26_0") =>
  `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1`;
// Modern iPadOS Safari identifies as macOS desktop Safari while exposing touch points.
const IPAD_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID_UA = (model, android = "16") =>
  `Mozilla/5.0 (Linux; Android ${android}; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Mobile Safari/537.36`;
const ANDROID_TABLET_UA = (model, android = "15") =>
  `Mozilla/5.0 (Linux; Android ${android}; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36`;

const PW_DEVICES = [
  // iPhone — current first
  { id: "iphone-17-pro-max", name: "iPhone 17 Pro Max", brand: "Apple", type: "phone", year: 2025, w: 440, h: 956, dpr: 3, notch: "island", ua: IOS_UA() },
  { id: "iphone-17-pro", name: "iPhone 17 Pro", brand: "Apple", type: "phone", year: 2025, w: 402, h: 874, dpr: 3, notch: "island", ua: IOS_UA() },
  { id: "iphone-17", name: "iPhone 17", brand: "Apple", type: "phone", year: 2025, w: 402, h: 874, dpr: 3, notch: "island", ua: IOS_UA() },
  { id: "iphone-air", name: "iPhone Air", brand: "Apple", type: "phone", year: 2025, w: 420, h: 912, dpr: 3, notch: "island", ua: IOS_UA() },
  { id: "iphone-16-pro-max", name: "iPhone 16 Pro Max", brand: "Apple", type: "phone", year: 2024, w: 440, h: 956, dpr: 3, notch: "island", ua: IOS_UA("18_5") },
  { id: "iphone-16-pro", name: "iPhone 16 Pro", brand: "Apple", type: "phone", year: 2024, w: 402, h: 874, dpr: 3, notch: "island", ua: IOS_UA("18_5") },
  { id: "iphone-16", name: "iPhone 16 / 15", brand: "Apple", type: "phone", year: 2024, w: 393, h: 852, dpr: 3, notch: "island", ua: IOS_UA("18_5") },
  { id: "iphone-16-plus", name: "iPhone 16 Plus / 15 Plus", brand: "Apple", type: "phone", year: 2024, w: 430, h: 932, dpr: 3, notch: "island", ua: IOS_UA("18_5") },
  { id: "iphone-14", name: "iPhone 14 / 13", brand: "Apple", type: "phone", year: 2022, w: 390, h: 844, dpr: 3, notch: "notch", ua: IOS_UA("17_6") },
  { id: "iphone-se", name: "iPhone SE (2022)", brand: "Apple", type: "phone", year: 2022, w: 375, h: 667, dpr: 2, notch: "none", ua: IOS_UA("17_6") },
  // Samsung
  { id: "galaxy-s25-ultra", name: "Galaxy S25 Ultra", brand: "Samsung", type: "phone", year: 2025, w: 412, h: 915, dpr: 3.5, notch: "punch", ua: ANDROID_UA("SM-S938B") },
  { id: "galaxy-s25", name: "Galaxy S25 / S24", brand: "Samsung", type: "phone", year: 2025, w: 360, h: 780, dpr: 3, notch: "punch", ua: ANDROID_UA("SM-S931B") },
  { id: "galaxy-z-fold7", name: "Galaxy Z Fold7 (open)", brand: "Samsung", type: "phone", year: 2025, w: 768, h: 882, dpr: 2.625, notch: "punch", ua: ANDROID_UA("SM-F966B") },
  { id: "galaxy-z-fold7-cover", name: "Galaxy Z Fold7 (cover)", brand: "Samsung", type: "phone", year: 2025, w: 344, h: 882, dpr: 3, notch: "punch", ua: ANDROID_UA("SM-F966B") },
  { id: "galaxy-z-flip7", name: "Galaxy Z Flip7", brand: "Samsung", type: "phone", year: 2025, w: 360, h: 880, dpr: 3, notch: "punch", ua: ANDROID_UA("SM-F766B") },
  { id: "galaxy-a55", name: "Galaxy A55", brand: "Samsung", type: "phone", year: 2024, w: 360, h: 800, dpr: 3, notch: "punch", ua: ANDROID_UA("SM-A556B", "15") },
  // Google
  { id: "pixel-10-pro-xl", name: "Pixel 10 Pro XL", brand: "Google", type: "phone", year: 2025, w: 412, h: 915, dpr: 3.5, notch: "punch", ua: ANDROID_UA("Pixel 10 Pro XL") },
  { id: "pixel-10", name: "Pixel 10 / 10 Pro", brand: "Google", type: "phone", year: 2025, w: 412, h: 923, dpr: 2.625, notch: "punch", ua: ANDROID_UA("Pixel 10") },
  { id: "pixel-9a", name: "Pixel 9a", brand: "Google", type: "phone", year: 2025, w: 412, h: 915, dpr: 2.625, notch: "punch", ua: ANDROID_UA("Pixel 9a", "15") },
  { id: "pixel-fold", name: "Pixel 10 Pro Fold (open)", brand: "Google", type: "phone", year: 2025, w: 768, h: 884, dpr: 2.5, notch: "punch", ua: ANDROID_UA("Pixel 10 Pro Fold") },
  // Other Android
  { id: "oneplus-13", name: "OnePlus 13", brand: "OnePlus", type: "phone", year: 2024, w: 412, h: 919, dpr: 3.5, notch: "punch", ua: ANDROID_UA("CPH2653", "15") },
  { id: "xiaomi-15", name: "Xiaomi 15", brand: "Xiaomi", type: "phone", year: 2025, w: 393, h: 852, dpr: 3, notch: "punch", ua: ANDROID_UA("24129PN74G", "15") },
  { id: "nothing-3", name: "Nothing Phone (3)", brand: "Nothing", type: "phone", year: 2025, w: 412, h: 892, dpr: 2.625, notch: "punch", ua: ANDROID_UA("A059", "15") },
  // Tablets
  { id: "ipad-pro-13", name: "iPad Pro 13\"", brand: "Apple", type: "tablet", year: 2024, w: 1032, h: 1376, dpr: 2, notch: "none", ua: IPAD_UA },
  { id: "ipad-pro-11", name: "iPad Pro 11\"", brand: "Apple", type: "tablet", year: 2024, w: 834, h: 1210, dpr: 2, notch: "none", ua: IPAD_UA },
  { id: "ipad-air", name: "iPad Air 11\"", brand: "Apple", type: "tablet", year: 2025, w: 820, h: 1180, dpr: 2, notch: "none", ua: IPAD_UA },
  { id: "ipad", name: "iPad (10th/11th gen)", brand: "Apple", type: "tablet", year: 2025, w: 820, h: 1180, dpr: 2, notch: "none", ua: IPAD_UA },
  { id: "ipad-mini", name: "iPad mini", brand: "Apple", type: "tablet", year: 2024, w: 744, h: 1133, dpr: 2, notch: "none", ua: IPAD_UA },
  { id: "galaxy-tab-s10", name: "Galaxy Tab S10+", brand: "Samsung", type: "tablet", year: 2024, w: 800, h: 1280, dpr: 2.25, notch: "punch", ua: ANDROID_TABLET_UA("SM-X820", "15") },
  // Watches & special
  { id: "apple-watch-ultra", name: "Apple Watch Ultra", brand: "Apple", type: "watch", year: 2025, w: 205, h: 251, dpr: 2, notch: "none", ua: IOS_UA() },
  { id: "apple-watch", name: "Apple Watch 46mm", brand: "Apple", type: "watch", year: 2025, w: 198, h: 242, dpr: 2, notch: "none", ua: IOS_UA() },
  { id: "galaxy-watch", name: "Galaxy Watch", brand: "Samsung", type: "watch", year: 2025, w: 192, h: 192, dpr: 2, notch: "none", ua: ANDROID_UA("SM-L330", "15") },
  // Laptops
  { id: "macbook-air-13", name: "MacBook Air 13\"", brand: "Apple", type: "laptop", year: 2025, w: 1280, h: 832, dpr: 2, notch: "none", frame: "macbook", wordmark: "MacBook Air", ua: "" },
  { id: "macbook-pro-14", name: "MacBook Pro 14\"", brand: "Apple", type: "laptop", year: 2025, w: 1512, h: 982, dpr: 2, notch: "none", frame: "macbook", wordmark: "MacBook Pro", ua: "" },
  { id: "laptop", name: "Laptop 1366×768", brand: "Generic", type: "laptop", year: 2025, w: 1366, h: 768, dpr: 1, notch: "none", frame: "laptop", ua: "" },
  // Desktop reference sizes
  { id: "desktop-fhd", name: "Desktop 1920×1080", brand: "Desktop", type: "desktop", year: 2025, w: 1920, h: 1080, dpr: 1, notch: "none", frame: "desktop", ua: "" },
  { id: "desktop-1440", name: "Desktop 2560×1440", brand: "Desktop", type: "desktop", year: 2025, w: 2560, h: 1440, dpr: 1, notch: "none", frame: "desktop", ua: "" }
];

// Derive platform, Client Hint platform, mobile flag, and touch capability from a device entry.
function pwDeviceMeta(d) {
  const ua = (d && d.ua) || "";
  const type = (d && d.type) || "phone";
  if (type === "desktop" || type === "laptop") return { platform: "", chPlatform: "", mobile: false, touch: false };
  if (/iPhone/i.test(ua)) return { platform: "iPhone", chPlatform: "iOS", mobile: true, touch: true };
  if (/iPad/i.test(ua) || (d && d.brand === "Apple" && type === "tablet")) {
    return { platform: "MacIntel", chPlatform: "macOS", mobile: false, touch: true };
  }
  if (/Android/i.test(ua)) {
    return { platform: "Linux armv8l", chPlatform: "Android", mobile: type !== "tablet", touch: true };
  }
  const handheld = type === "phone" || type === "watch";
  return {
    platform: handheld ? "Linux armv8l" : "",
    chPlatform: handheld ? "Android" : "",
    mobile: handheld,
    touch: true
  };
}

// Which pure-CSS frame family renders this device. An explicit `frame`
// field wins; otherwise the family is derived from type and brand, so
// custom devices get a sensible frame too.
function pwFrameFamily(d) {
  if (!d) return "android";
  if (d.frame) return d.frame;
  if (d.type === "watch") return "watch";
  if (d.type === "tablet") return "tablet";
  if (d.type === "laptop") return d.brand === "Apple" ? "macbook" : "laptop";
  if (d.type === "desktop") return d.brand === "Apple" ? "macbook" : "desktop";
  return d.brand === "Apple" ? "iphone" : "android";
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { PW_DEVICES, pwDeviceMeta, pwFrameFamily };
}
