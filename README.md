# Phone Wrider 2.0

**Version 2.0.1 (December 31, 2026).**

Preview any website on current phones, tablets, watches and laptops, right
in Chrome. No account, no
paywall, and everything runs locally.

Built because the popular phone-simulator extensions lock the up-to-date
devices and most recording formats behind a Pro plan.

## Features

- **35+ current devices** — iPhone 17 line and Air, Galaxy S25 / Z Fold7 /
  Z Flip7, Pixel 10 line, iPads, Galaxy Tab, Apple Watch, MacBook Air/Pro,
  laptop and desktop sizes
- **Left folding control panel** — collapses to a slim icon rail; expands to
  compact, sectioned controls (Site, Device, View, Settings) that fit without
  scrolling on typical laptop screens. The URL field has an arrow Load button
  inside its right end, "+ Add device" adds another device,
  "Devices…" holds Custom devices, and
  Settings (canvas glow, screenshot mode) is folded at the bottom. Panel state
  is remembered
- **Devices centered on a mid-charcoal canvas** with a subtle glow, so the
  near-black frames pop; multiple devices lay out side by side, centered
  as a group
- **Realistic pure-CSS device frames** per family — iPhone (metallic edge,
  side buttons, Dynamic Island/notch), Galaxy/Pixel (punch-hole camera),
  iPad/tablet (uniform bezels), MacBook (silver lid edge, camera, hinge, silver wedge base
  with thumb notch and wordmark), generic laptop, desktop monitor with
  stand, watch (rounded case, crown, band). Frames scale with device,
  zoom and rotation
- **Custom devices** — save and delete your own phone, tablet, watch or
  desktop viewports, pixel ratios and user agents
- **Up to 4 devices side by side** — one dropdown per device slot in
  the panel (+ Add device, × to remove slots; the active slot has
  a subtle outline) — with per-pane JS device emulation for
  accurate responsive comparison
- Portrait/landscape rotation, fit/50/75/100% zoom, per-device
  Back/Forward/Reload/Rotate button bar in a single-line header at the top of
  each pane (each controls only its own device, using that device's own
  history), with Screenshot and a Record split button (WebM, MP4, GIF) beside
  them; the header shows only the device name. URL bar sync, optional
  device frame
- **Mobile user-agent & Client Hints spoofing** (`User-Agent`,
  `Sec-CH-UA-Mobile`, `Sec-CH-UA-Platform`, `navigator.userAgent`,
  `navigator.userAgentData`, `navigator.platform`), plus touch points,
  screen size and device pixel ratio emulation
- **Drag-to-scroll** touch emulation on both inner scrollable containers
  and the page window
- Sites that block iframing (`X-Frame-Options`, CSP `frame-ancestors`)
  still load — headers are stripped strictly for simulator sub-frames
- **Transparent PNG screenshots** from the toolbar above each device, with a
  Settings option for including the device frame or capturing the screen only
  (per-device rounded corners; if the frame is hidden on stage, screenshots
  fall back to screen only)
- **Recording in WebM, MP4 and GIF** from the Record split button above each
  device (GIF capped at 15 seconds / 480px wide; GIF frames are encoded in the
  background as they are captured). Recording always captures the framed
  device as shown on stage

## Use

1. Load unpacked (`chrome://extensions` → Developer mode → Load unpacked),
   or install the packaged zip.
2. Open any site and click the Phone Wrider icon — or open the simulator
   and paste a URL.
3. Pick a device per slot in the left panel (or collapse it to the
   icon rail), add up to 4 slots with + Add device, rotate, screenshot or record.

## Honest limits

- **Simulator, not an emulator:** pages render with Chrome's engine at the
  device's viewport. It does not run iOS/Safari or Android.
- **Logged-in sessions (`SameSite` cookies):** simulator panes are
  cross-origin iframes, so `SameSite=Lax` / `SameSite=Strict` login
  cookies do not carry over from your normal tabs; authenticated pages
  typically appear logged out.
- **JS frame-busters:** sites that inspect `window.top !== window.self`
  may try to redirect the top tab, and they
  can still blank or refuse to render their own content inside the frame.
- **Pointer/hover CSS media queries:** `(pointer: coarse)` and
  `(hover: none)` remain desktop-level because Phone Wrider does not
  attach `chrome.debugger`.
- **CSP header stripping scope:** Chrome MV3 `declarativeNetRequest`
  `modifyHeaders` can only remove whole headers (it cannot edit only
  `frame-ancestors` out of a CSP header). `Content-Security-Policy` and
  `X-Frame-Options` are removed strictly for `sub_frame` requests inside
  Phone Wrider simulator tabs — never on normal browser tabs.
- **Side-by-side user agents:** Chrome MV3 DNR scopes request headers per
  tab, not per frame, so Phone Wrider loads devices that share a user agent
  together, and loads each different user agent one group at a time,
  switching the User-Agent / Client Hints rule to the group being loaded.
  When a device navigates on its own (a link, form or redirect) and the
  server receives a different device's user agent, that page is reloaded
  once with the correct rule, which can show a brief double load. JS device APIs
  (`navigator.userAgent`, `userAgentData`, `platform`, `screen`,
  `devicePixelRatio`, `maxTouchPoints`) are isolated per pane.
- **Recording:** uses Chrome's tab-share picker (choose "This tab"). MP4
  depends on Chrome's `MediaRecorder` support; WebM always works.
- **Navigation sync:** navigating inside one pane updates the URL bar for
  the active pane, but does not auto-sync other panes.
- **Frames are CSS, not photos:** hardware details (buttons, crown,
  laptop base) are drawn approximations that scale with the device; in
  landscape, phone buttons ride the long edges.

## Privacy

Everything runs locally in your browser; Phone Wrider collects no
telemetry, analytics, or personal data. See the full
[Wrider Privacy Policy](https://wrider.dev/privacy/).

If you choose **Report a problem**, Phone Wrider opens a prefilled GitHub issue containing your note, the extension name, its version and your browser. The extension does not add page URLs, page content or browsing history. Nothing is opened until you press Send, and the issue is published only when you submit it on GitHub. GitHub handles the visit under its own privacy policy.

## Develop

```
npm test                 # unit tests (devices, frames, background rules, GIF, packaging)
npm run validate         # manifest/icon/file checks
npm run pack             # build phone-wrider.zip
npm run icons            # regenerate icons (needs Pillow)
```

## License

Apache-2.0. Part of the Wrider family with
[Dark Wrider](https://github.com/vivdigital/dark-wrider) and
[Deal Wrider](https://github.com/vivdigital/deal-wrider).
