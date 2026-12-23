# Changelog

All notable changes to Phone Wrider are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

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
