# Changelog

All notable changes to Phone Wrider are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.1] - 2026-12-24

### Changed

- Replaced the extension icons with Fred's approved Option A (Unified Wrider Hardware) icon set: `icons/icon16.png`, `icons/icon32.png`, `icons/icon48.png`, `icons/icon128.png`.
- Added the master vector source `icons/icon.svg` (not included in the release zip).

## [0.2.0] - 2026-12-23

### Added

- Committed generated extension icons (`icons/icon{16,32,48,128}.png`) and GitHub
  Actions CI + tag-based release workflow.
- Per-pane device emulation so side-by-side devices (e.g. iPhone beside Desktop
  1920) each receive their own `navigator`, `screen`, `devicePixelRatio`,
  `maxTouchPoints`, and `userAgentData` overrides.
- Client Hints spoofing (`Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile`,
  `navigator.userAgentData`, `navigator.platform`).
- Back, Forward, and active-pane URL bar sync controls, plus `:focus-visible`
  keyboard focus styles.
- Device type selection (`phone`, `tablet`, `watch`, `desktop`) and delete
  support for custom devices.
- Privacy policy link and expanded "Honest limits" documentation in README.

### Changed

- Updated simulator UI to the Wrider **Obsidian** dark palette (`#121212` /
  `#1a1a1a` / `#1f1f1f` / `#f5f5f5`) with Wrider Scanner red accent and cleaner
  toolbar wrapping at narrow widths.
- Refreshed iPadOS (macOS-style Safari) and Android (Chrome 145) user agents.
- Drag-to-scroll now scrolls the nearest scrollable container under the pointer
  before falling back to `window`, and skips interactive form inputs.
- Last-used device is saved only when changed instead of polling every 5 seconds.

### Fixed

- Per-tab bounded `declarativeNetRequest` rule IDs so multiple simulator tabs
  never overwrite or delete each other's UA or framing rules.
- Awaited config registration before initial `iframe.src` load so the first
  request in a fresh simulator tab sends the emulated mobile UA.
- Persisted simulator tab state in `chrome.storage.session` to survive MV3
  service-worker idle termination, with stale rule cleanup on startup.
- Screenshots now clip corners using each device type's actual bezel radius
  (44 phone, 26 tablet, 34 watch, 10 desktop) instead of always using 44.

## [0.1.0] - 2026-12-23

### Added

- First release. Device simulator with 35+ current phones, tablets, watches
  and desktop sizes — every device free, no Pro paywall.
- Custom devices (viewport, pixel ratio, user agent) saved locally.
- Up to 4 devices side by side, rotation, zoom, optional device frames with
  Dynamic Island / notch / punch-hole.
- Mobile user-agent spoofing via request headers and `navigator` overrides,
  plus touch points, screen size and device pixel ratio emulation.
- Drag-to-scroll touch emulation inside simulated pages.
- Frame-blocking headers (`X-Frame-Options`, CSP) stripped for simulator
  frames only, so most sites load.
- Transparent PNG screenshots of the framed device.
- Recording in WebM, MP4 and GIF — all formats free.
- Wrider scanner branding to match Night Wrider and Deal Wrider.
