# Phone Wrider

Preview any website on current phones, tablets and watches, right in Chrome.
Every device and every export format is free. No account, no paywall, and
nothing leaves your machine.

Built because the popular phone-simulator extensions lock the up-to-date
devices and most recording formats behind a Pro plan.

## Features

- **35+ current devices** — iPhone 17 line and Air, Galaxy S25 / Z Fold7 /
  Z Flip7, Pixel 10 line, iPads, Galaxy Tab, Apple Watch, desktop sizes
- **Custom devices** — save your own viewport, pixel ratio and user agent
- **Up to 4 devices side by side** for responsive comparison
- Portrait/landscape rotation, fit/50/75/100% zoom, optional device frame
  with Dynamic Island / notch / punch-hole camera
- **Mobile user-agent spoofing** (header + `navigator`) so sites serve their
  mobile layout; touch points, screen size and device pixel ratio emulated
- **Drag-to-scroll** touch emulation inside the simulated page
- Sites that block iframing (`X-Frame-Options`, CSP `frame-ancestors`) still
  load — headers are stripped for simulator frames only
- **Transparent PNG screenshots** of the framed device
- **Recording in WebM, MP4 and GIF** — all formats, free
  (GIF capped at 15 seconds / 480px wide)

## Use

1. Load unpacked (`chrome://extensions` → Developer mode → Load unpacked),
   or install the packaged zip.
2. Open any site and click the Phone Wrider icon — or open the simulator and
   paste a URL.
3. Pick a device, rotate, add more devices, screenshot or record.

## Honest limits

- This is a simulator, not an emulator: pages render with Chrome's engine at
  the device's viewport. It does not run iOS/Safari or Android.
- Recording uses Chrome's tab-share picker (choose "This tab").
- MP4 recording depends on Chrome's MediaRecorder support; WebM always works.
- Navigation inside one device does not sync the others (cross-origin).

## Develop

```
npm test                 # unit tests (devices, GIF encoder, packaging)
npm run validate         # manifest/icon/file checks
npm run pack             # build phone-wrider.zip
npm run icons            # regenerate icons (needs Pillow)
```

## License

Apache-2.0. Part of the Wrider family with
[Night Wrider](https://github.com/vivdigital/night-wrider) and
[Deal Wrider](https://github.com/vivdigital/deal-wrider).
