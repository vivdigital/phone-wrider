# Changelog

All notable changes to Phone Wrider are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [2.0.1] - 2026-12-31

### Added

- Added a Report a problem link at the bottom that opens a prefilled GitHub issue for you to review and submit.

## [2.0.0] - 2026-12-31

### Changed

- Compact control panel that fits without scrolling on typical laptop screens: Rotate and Zoom share one row, "+ Add device" stays visible beside a "Devices…" menu that holds Custom devices, Settings is folded at the bottom, and spacing between sections is tighter. If the panel still overflows on a short screen, it uses a thin 6px dark scrollbar that appears on hover.
- The Go button is now a small crimson arrow button inside the right end of the URL field. Enter still loads the URL.
- The header above each device shows only the device name plus Back, Forward, Reload and Rotate. The resolution stays in the device dropdown.
- Screenshot and Record moved into the toolbar above each device. Record is a split button whose menu picks WebM, MP4 or GIF (remembered), replacing the Record format dropdown. "Screenshot includes" moved under Settings.
- Section labels are slightly smaller and dimmer, and the selected device slot uses a subtler outline.
- The manifest description no longer includes promotional wording.
- Content scripts (device overrides and drag-to-scroll) are registered only while a Phone Wrider simulator tab is open, instead of on every site. No permission changes.

### Fixed

- Back and Forward on a device now move only that device. Each device keeps its own URL history instead of using the tab's shared session history.
- Side by side, each device now gets the server HTML for its own user agent. Devices that share a user agent load in parallel, and different user agents load one group at a time with the User-Agent / Client Hints rule switched to each group. A device that navigates on its own (link, form, redirect) and receives the wrong user agent is reloaded once with its own rule; if the page already landed with the right user agent, it is not reloaded.
- The simulator waits until its content scripts are registered before loading any device page, so the first page in a new simulator tab gets the device overrides from the start.
- Rotating a device re-applies the screen overrides, so `screen.width` and `screen.height` match the rotated size.
- Drag-to-scroll only turns on inside pages framed by Phone Wrider itself, not pages framed by other extensions.
- Removing a device to the left of the active device no longer makes a different device active.
- GIF recording encodes each frame in a worker as it is captured, instead of holding raw frames until the end, so long GIF recordings no longer freeze the page or hold hundreds of MB.

## [1.1.8] - 2026-12-29

### Changed

- Brighter, larger toolbar icons in Wrider crimson.

## [1.1.7] - 2026-12-27

### Added

- Added a gentle, optional review invitation at the bottom of the simulator's control panel (shown only while the panel is expanded): "Enjoying Phone Wrider? Help others find it" with a muted crimson Rate button (opens the Chrome Web Store reviews page in a new tab) and a dismiss button. It appears only after at least 3 days and 5 uses, never on first launch, never blocks any feature, and never appears again once dismissed or once Rate is clicked. No new permissions; the counts stay in local storage. The Rate link uses this install's Chrome Web Store ID, falling back to Phone Wrider's published listing.

## [1.1.6] - 2026-12-27

### Changed

- High-contrast v2 16px and 32px toolbar icons: solid white silhouettes with vivid Wrider Red scanner bars and a thin dark outline, so the icon stands out on black, dark, and light Chrome toolbars. The 48px and 128px dark-tile badges are unchanged.
- Chrome Web Store listing name is now "Phone Wrider — Mobile Simulator & Responsive Design Tester" and the short description is now "Preview any site on iPhone, Android, tablet & watch viewports. Compare 4 devices side by side, screenshot & record. 100% free."

## [1.1.5] - 2026-12-27

### Fixed

- Removed the `sandbox` attribute from the simulator device iframes (the pane template and the iframe recreated when a slot's device changes). Chrome logged an "allow-scripts and allow-same-origin" warning for each sandboxed pane while it sat on its initial `about:blank` page, and Developer Mode listed those warnings under Errors. The framed sites stay cross-origin from the extension, so the browser's same-origin isolation still applies.

## [1.1.4] - 2026-12-26

### Changed

- New full-bleed 16px and 32px toolbar icons, so the icon reads clearly on dark and light Chrome toolbars. The 48px and 128px dark-tile badges are unchanged.

## [1.1.3] - 2026-12-26

### Changed

- Applied the finalized Wrider Family Style Guide: italic bold Wrider wordmark, cool crimson 9-LED Wrider Scanner, Neutral Obsidian surfaces, Machined Soft-Square controls, and muted crimson buttons.

## [1.1.2] - 2026-12-25

### Added

- Toolbar-icon desktop toggle: clicking the Phone Wrider toolbar icon while
  a Phone Wrider simulator tab is active returns that tab to the desktop
  page it was showing (the active device's live URL, falling back to the
  `?url=` on the simulator tab). The tab's saved simulator state and its
  session mobile-header rules are cleared first. An empty simulator with no
  http(s) page is left as it is. Clicking the icon on a normal http(s) tab
  still opens Phone Wrider for that URL.

## [1.1.1] - 2026-12-25

### Changed

- Pane header compacted to a single 30px line: device name/dimensions on
  the left (ellipsizing when narrow) and the Back/Forward/Reload/Rotate/
  Screenshot/Remove button bar on the right, vertically centered, never
  wrapping to a second line. The header still never widens the pane past
  the device. The reclaimed vertical space goes back to the stage, so
  fit-to-stage devices render taller.
- Panes narrower than 380px (watches, three or four phones side by side)
  keep the 1.1.0 two-line header, with the device name and dimensions on
  their own line above the buttons, so the name stays readable. Panes
  narrower than 200px also shrink the stacked buttons so they stay inside
  their own pane instead of spilling onto the next one.

## [1.1.0] - 2026-12-25

### Changed

- The Go button in the left panel now uses a muted crimson (#9e1b22,
  border #c2353b; hover #b8252d, pressed #87161c) instead of the bright
  Wrider Red (#ff3131), which read as jarring on the Obsidian panel. White
  label, no text shadow; contrast 7.97:1.
- Each device pane's header puts that device's Back/Forward/Reload and
  Rotate/Screenshot/Remove buttons at the top of the pane, and the header
  no longer widens the pane past the device, so three or four panes fit
  the stage without sideways scrolling.
- Back, Forward and Reload moved out of the left panel's Site section
  into a button bar at the top of each device pane, so it is obvious
  which device they control. Each pane's buttons navigate/reload only
  that pane.
- Reload uses a circular-arrow glyph with a "Reload page" tooltip;
  Rotate uses a phone-with-curved-arrow glyph with a "Rotate device"
  tooltip, so the two no longer look alike.

### Fixed

- Restored the 0.3.0/1.0.0 review fixes: scaled frame offsets, landscape
  phone button offsets, custom-device delete hardware sync, panel toggle
  tooltip on load, stage refit after the panel transition, fit-zoom gap
  math, and unclipped watch bands in framed screenshots. Their regression
  tests are back as well.

## [1.0.0] - 2026-12-25

First official release. 🎄

### Changed

- Device controls are now one dropdown per simultaneous device slot
  (Slot 1, Slot 2, …) instead of a single "Active device" picker, so it is
  obvious which control drives which pane. "+ Add device" adds a slot
  dropdown and pane; slots beyond the first have a × remove control. The
  limit is 4 simultaneous devices — at 4, Add is disabled with a
  "Max 4 devices" hint. Clicking a slot row or its pane makes it the
  active device (red outline) for capture/rotate.
- Frames are light metallic against the charcoal canvas: silver/titanium
  rim with a bright edge line and visible side buttons on phones, tablets
  and watch; MacBook and generic laptops get a silver aluminum lid edge and
  silver wedge base (black inner bezel and wordmark kept); desktop monitor
  and stand lightened to match. No device reads black-on-gray anymore.
- MacBook Air/Pro and the generic laptop are grouped under "Apple laptops" /
  "Generic laptops" in the device picker instead of "Apple desktops".
  Custom devices can be created as type Laptop; saved devices and the
  last-selected device are unaffected.

## [0.3.0] - 2026-12-25

### Added

- Left folding control panel: collapses to a slim icon rail (Site, Device,
  View, Capture, Settings) and expands to descriptive, sectioned controls
  with a smooth transition. Panel state, canvas glow and screenshot mode
  are remembered across sessions.
- Realistic pure-CSS device frames per family: iPhone (metallic edge, side
  buttons, Dynamic Island/notch), Galaxy/Pixel and other Android phones
  (punch-hole camera), iPad/tablet (uniform bezels, bezel camera),
  MacBook Air/Pro (lid, camera dot, hinge, wedge base with thumb notch and
  wordmark), generic laptop, desktop monitor with stand, and watch
  (rounded case, crown, side button, band). Frames scale with device size,
  zoom and rotation; landscape phone buttons ride the long edges.
- MacBook Air 13" (1280×832) and MacBook Pro 14" (1512×982) devices.
- Screenshot capture toggle: include the device frame or capture the
  screen only, with transparent corners either way.

### Changed

- Devices are centered on screen when one is shown, and side-by-side
  devices are centered as a group (was top-left aligned under a top
  toolbar).
- Stage canvas is now a mid charcoal, lighter than the near-black device
  frames, with a subtle radial glow and deeper device shadow so devices
  pop (glow can be turned off in Settings).
- Controls moved from the top toolbar into the left panel; all 0.2.x
  controls (Back/Forward/Reload, device picker, add/custom devices,
  rotate, zoom, frame toggle, screenshot, WebM/MP4/GIF recording) are
  preserved.

## [0.2.1] - 2026-12-24

### Changed

- Replaced the extension icons with the Wrider Scanner
  Hardware) icon set: `icons/icon16.png`, `icons/icon32.png`,
  `icons/icon48.png`, `icons/icon128.png`.
- Added the master vector source `icons/icon.svg` (not included in the
  release zip).

## [0.2.0] - 2026-12-23

### Added

- Committed generated extension icons and GitHub Actions CI + tag-based
  release workflow.
- Per-pane device emulation so side-by-side devices each receive their own
  `navigator`, `screen`, `devicePixelRatio`, `maxTouchPoints`, and
  `userAgentData` overrides.
- Client Hints spoofing (`Sec-CH-UA-Platform`, `Sec-CH-UA-Mobile`,
  `navigator.userAgentData`, `navigator.platform`).
- Back, Forward, and active-pane URL bar sync controls, plus
  `:focus-visible` keyboard focus styles.
- Device type selection and delete support for custom devices.
- Privacy policy link and expanded "Honest limits" documentation in README.

### Changed

- Simulator UI moved to the Wrider Obsidian dark palette with Wrider Red
  accent.
- Refreshed iPadOS (macOS-style Safari) and Android (Chrome 145) user
  agents.
- Drag-to-scroll scrolls the nearest scrollable container under the
  pointer before falling back to `window`, and skips form inputs.
- Last-used device is saved only when changed instead of polling.

### Fixed

- Per-tab bounded `declarativeNetRequest` rule IDs so multiple simulator
  tabs never overwrite each other's rules.
- Config registration awaited before initial `iframe.src` load.
- Simulator tab state persisted in `chrome.storage.session` across MV3
  service-worker idle termination, with stale rule cleanup.
- Screenshots clip corners using each device type's bezel radius.

## [0.1.0] - 2026-12-23

### Added

- First release. Device simulator with 35+ current phones, tablets,
  watches and desktop sizes — every device free, no Pro paywall.
- Custom devices (viewport, pixel ratio, user agent) saved locally.
- Up to 4 devices side by side, rotation, zoom, optional device frames
  with Dynamic Island / notch / punch-hole.
- Mobile user-agent spoofing via request headers and `navigator`
  overrides, plus touch points, screen size and device pixel ratio
  emulation.
- Drag-to-scroll touch emulation inside simulated pages.
- Frame-blocking headers stripped for simulator frames only.
- Transparent PNG screenshots of the framed device.
- Recording in WebM, MP4 and GIF — all formats free.
- Wrider Scanner branding to match Dark Wrider and Deal Wrider.
