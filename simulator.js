// Phone Wrider simulator page.
// 1.1.1: single-line pane header on 1.1.0 (per-device nav bar, muted crimson Go).
// 1.0.0: first official release — one device dropdown per slot (max 4),
// active slot highlighted; light metallic frames; MacBooks under laptops.
// 0.3.0: left folding control panel, devices centered on a lighter canvas,
// realistic pure-CSS frames per family, screenshot frame/screen toggle.
// Per-pane emulation, UA/Client-Hints spoofing and recording are unchanged
// from 0.2.x.
"use strict";

const $ = (s) => document.querySelector(s);
const stage = $("#stage");
const stageRow = $("#stage-row");

// Frame geometry per family, in unscaled CSS px. `pad` is the bezel around
// the screen; `extra` is room the scaler reserves for hardware that sticks
// out (side buttons, crown, laptop base, monitor stand, watch bands).
const FRAME_GEOM = {
  iphone:  { pad: { t: 11, r: 11, b: 11, l: 11 }, extra: { t: 0, r: 4, b: 0, l: 4 }, radius: 54, screenRadius: 44 },
  android: { pad: { t: 10, r: 10, b: 10, l: 10 }, extra: { t: 0, r: 4, b: 0, l: 0 }, radius: 38, screenRadius: 29 },
  tablet:  { pad: { t: 18, r: 18, b: 18, l: 18 }, extra: { t: 0, r: 4, b: 0, l: 0 }, radius: 30, screenRadius: 14 },
  watch:   { pad: { t: 11, r: 11, b: 11, l: 11 }, extra: { t: 32, r: 8, b: 32, l: 0 }, radius: 64, screenRadius: 54 },
  macbook: { pad: { t: 14, r: 14, b: 30, l: 14 }, extra: { t: 0, r: 0, b: 20, l: 0 }, radius: 20, screenRadius: 8 },
  laptop:  { pad: { t: 13, r: 13, b: 24, l: 13 }, extra: { t: 0, r: 0, b: 16, l: 0 }, radius: 16, screenRadius: 6 },
  desktop: { pad: { t: 10, r: 10, b: 16, l: 10 }, extra: { t: 0, r: 0, b: 42, l: 0 }, radius: 12, screenRadius: 4 }
};
// Kept for the screenshot corner-radius contract from 0.2.x.
const FRAME_RADIUS = { phone: 44, tablet: 26, watch: 34, laptop: 10, desktop: 10 };

let customDevices = [];
let panes = []; // {paneId, deviceId, landscape, el, iframe, scaler, deviceEl, ...}
let activePane = 0;
let currentUrl = "";
let lastSavedDevice = "";
let paneSeq = 0;
let recordFormat = "webm";
const MAX_PANES = 4;

const allDevices = () => [...PW_DEVICES, ...customDevices];
const deviceById = (id) => allDevices().find((d) => d.id === id) || PW_DEVICES[0];

function frameRadiusForType(type) {
  return FRAME_RADIUS[type] ?? 44;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("show"), 3200);
}

function normalizeUrl(raw) {
  let url = (raw || "").trim();
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  try { return new URL(url).href; } catch { return ""; }
}

function saveLastDevice(deviceId) {
  if (!deviceId || deviceId === lastSavedDevice) return;
  lastSavedDevice = deviceId;
  chrome.storage.local.set({ pwLastDevice: deviceId }).catch(() => {});
}

function buildPickerOptions(picker) {
  picker.innerHTML = "";
  const groups = new Map();
  for (const d of allDevices()) {
    const key = d.custom ? "Custom"
      : d.brand === "Desktop" ? "Desktops"
      : `${d.brand} ${d.type === "phone" ? "phones" : d.type + "s"}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }
  for (const [label, devices] of groups) {
    const group = document.createElement("optgroup");
    group.label = label;
    for (const d of devices) {
      const opt = document.createElement("option");
      opt.value = d.id;
      opt.textContent = `${d.name} — ${d.w}×${d.h}`;
      group.appendChild(opt);
    }
    picker.appendChild(group);
  }
}

// One dropdown per simultaneous device slot, so it is always obvious which
// control drives which pane. The active slot (capture/rotate target) is
// highlighted; clicking a slot row or its pane makes it active.
let slotsForceRebuild = true;
function buildPicker() {
  // Device list changed (custom add/delete): rebuild slot options.
  slotsForceRebuild = true;
  renderDeviceSlots();
}

function setActivePane(index) {
  if (index < 0 || index >= panes.length || index === activePane) return;
  activePane = index;
  renderAll();
  sendConfig();
}

async function changeSlotDevice(pane, deviceId) {
  activePane = panes.indexOf(pane);
  pane.deviceId = deviceId;
  pane.syncHardware();
  renderAll();
  await sendConfig();
  replacePaneIframe(pane);
  if (currentUrl) { pane.url = currentUrl; resetPaneHistory(pane, currentUrl); await loadPane(pane, currentUrl); } // re-request with new UA
}

function removePaneAt(index) {
  if (panes.length === 1) { toast("Keep at least one device."); return; }
  const [pane] = panes.splice(index, 1);
  pane.el.remove();
  // Removing a device left of the active one shifts the active device one
  // slot left, so the same device stays active. Removing the active device
  // activates its neighbour; removing one to the right changes nothing.
  if (index < activePane) activePane -= 1;
  activePane = Math.max(0, Math.min(activePane, panes.length - 1));
  renderAll();
  sendConfig();
}

function renderDeviceSlots() {
  const container = $("#device-slots");
  if (!container) return;
  const rows = container.querySelectorAll(".device-slot");
  if (slotsForceRebuild || rows.length !== panes.length) {
    slotsForceRebuild = false;
    container.innerHTML = "";
    panes.forEach((pane, i) => {
      const row = document.createElement("div");
      row.className = "device-slot";
      const label = document.createElement("label");
      label.className = "ctl stack";
      label.textContent = `Slot ${i + 1}`;
      const select = document.createElement("select");
      select.className = "slot-picker";
      select.setAttribute("aria-label", `Device for slot ${i + 1}`);
      buildPickerOptions(select);
      select.value = pane.deviceId;
      select.addEventListener("change", () => changeSlotDevice(pane, select.value));
      label.appendChild(select);
      row.appendChild(label);
      if (i > 0) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "slot-remove";
        remove.textContent = "×";
        remove.title = `Remove slot ${i + 1}`;
        remove.setAttribute("aria-label", `Remove slot ${i + 1}`);
        remove.addEventListener("click", () => removePaneAt(panes.indexOf(pane)));
        row.appendChild(remove);
      }
      row.addEventListener("pointerdown", (e) => {
        if (!e.target.closest(".slot-remove")) setActivePane(panes.indexOf(pane));
      });
      container.appendChild(row);
    });
  }
  // Sync values/active highlight without rebuilding (keeps focus and any
  // open dropdown intact during resize/zoom re-renders).
  container.querySelectorAll(".device-slot").forEach((row, i) => {
    row.classList.toggle("active", i === activePane);
    const select = row.querySelector(".slot-picker");
    if (select && panes[i] && select.value !== panes[i].deviceId) {
      select.value = panes[i].deviceId;
    }
  });
  const addBtn = $("#add-pane");
  const atMax = panes.length >= MAX_PANES;
  addBtn.disabled = atMax;
  addBtn.title = atMax ? "Max 4 devices" : "Add another device side by side";
  $("#add-pane-hint").hidden = !atMax;
}

function renderCustomList() {
  const section = $("#custom-saved");
  const list = $("#custom-list");
  list.innerHTML = "";
  section.hidden = customDevices.length === 0;
  for (const d of customDevices) {
    const li = document.createElement("li");
    const info = document.createElement("span");
    info.className = "custom-info";
    info.textContent = d.name;
    const meta = document.createElement("span");
    meta.className = "custom-meta";
    meta.textContent = `${d.type} · ${d.w}×${d.h} @${d.dpr}x`;
    info.appendChild(meta);
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Delete";
    del.addEventListener("click", () => deleteCustomDevice(d.id));
    li.appendChild(info);
    li.appendChild(del);
    list.appendChild(li);
  }
}

async function deleteCustomDevice(id) {
  const idx = customDevices.findIndex((d) => d.id === id);
  if (idx === -1) return;
  const [removed] = customDevices.splice(idx, 1);
  await chrome.storage.local.set({ pwCustomDevices: customDevices });
  buildPicker();
  renderCustomList();
  let changed = false;
  for (const p of panes) {
    if (p.deviceId === id) {
      p.deviceId = "iphone-17-pro";
      p.syncHardware();
      changed = true;
    }
  }
  renderAll();
  await sendConfig();
  if (changed) {
    for (const p of panes) {
      replacePaneIframe(p);
      if (currentUrl) { p.url = currentUrl; resetPaneHistory(p, currentUrl); }
    }
    if (currentUrl) await Promise.all(panes.map((p) => loadPane(p, currentUrl)));
  }
  toast(`Deleted "${removed.name}".`);
}

function paneDims(pane) {
  const d = deviceById(pane.deviceId);
  return pane.landscape ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

function encodePaneName(pane) {
  return "pw:" + JSON.stringify(paneConfig(pane));
}

function replacePaneIframe(pane) {
  const fresh = document.createElement("iframe");
  fresh.name = encodePaneName(pane);
  fresh.style.width = pane.iframe.style.width;
  fresh.style.height = pane.iframe.style.height;
  pane.iframe.replaceWith(fresh);
  pane.iframe = fresh;
}

function paneConfig(pane) {
  const d = deviceById(pane.deviceId);
  const { w, h } = paneDims(pane);
  const meta = pwDeviceMeta(d);
  return {
    paneId: pane.paneId,
    name: d.name,
    type: d.type,
    brand: d.brand,
    ua: d.ua || "",
    dpr: d.dpr,
    w,
    h,
    platform: meta.platform,
    chPlatform: meta.chPlatform,
    mobile: meta.mobile,
    touch: meta.touch
  };
}

// Outer (framed) size of a pane before scaling, including hardware extras.
// Laptop bases are wider than the lid, so reserve their overhang too;
// landscape phones move side buttons to the top/bottom edges.
function frameOuter(pane) {
  const d = deviceById(pane.deviceId);
  const { w, h } = paneDims(pane);
  const framed = $("#frame-toggle").checked;
  if (!framed) return { w, h, geom: null, extra: null, family: pwFrameFamily(d), baseOverhang: 0 };
  const family = pwFrameFamily(d);
  const geom = FRAME_GEOM[family] || FRAME_GEOM.android;
  const extra = pane.landscape && family === "iphone"
    ? { t: 4, r: 0, b: 4, l: 0 }
    : pane.landscape && family === "android"
      ? { t: 4, r: 0, b: 0, l: 0 }
      : geom.extra;
  const lidW = w + geom.pad.l + geom.pad.r;
  const baseOverhang = family === "macbook" ? lidW * 0.045
    : family === "laptop" ? lidW * 0.03 : 0;
  return {
    w: lidW + extra.l + extra.r + baseOverhang * 2,
    h: h + geom.pad.t + geom.pad.b + extra.t + extra.b,
    geom,
    extra,
    family,
    baseOverhang
  };
}

function renderPane(pane) {
  const d = deviceById(pane.deviceId);
  const { w, h } = paneDims(pane);
  const framed = $("#frame-toggle").checked;
  const outer = frameOuter(pane);
  const zoomVal = $("#zoom").value;
  // Fit: share the stage width (minus horizontal padding and inter-pane gaps)
  // across panes, and keep the whole framed device + header inside stage
  // height. Single-line 30px header reserves 94px; a stacked two-line header
  // (narrow panes) reserves 110px, as in 1.1.0.
  const stageAvailW = Math.max(120, stage.clientWidth - 56 - Math.max(0, panes.length - 1) * 36);
  const headReserve = panes.some((p) => p.el.classList.contains("pane-stacked")) ? 110 : 94;
  let scale = zoomVal === "fit"
    ? Math.min(1,
        (stage.clientHeight - headReserve) / outer.h,
        (stageAvailW / panes.length) / outer.w)
    : parseFloat(zoomVal);
  scale = Math.max(0.08, scale);

  pane.scaler.style.width = outer.w * scale + "px";
  pane.scaler.style.height = outer.h * scale + "px";
  const geom = outer.geom;
  const offsetX = framed ? outer.extra.l + outer.baseOverhang : 0;
  const offsetY = framed ? outer.extra.t : 0;
  pane.deviceEl.className =
    `device ${d.type} frame-${outer.family}${pane.landscape ? " landscape" : ""}${framed ? "" : " no-frame"}`;
  // left/top are in parent (.device-scaler) coordinates and are not scaled by transform.
  pane.deviceEl.style.left = (offsetX * scale) + "px";
  pane.deviceEl.style.top = (offsetY * scale) + "px";
  pane.deviceEl.style.transform = `scale(${scale})`;
  if (framed) {
    pane.deviceEl.style.padding =
      `${geom.pad.t}px ${geom.pad.r}px ${geom.pad.b}px ${geom.pad.l}px`;
  } else {
    pane.deviceEl.style.padding = "0";
  }
  pane.screenEl.style.width = w + "px";
  pane.screenEl.style.height = h + "px";
  pane.iframe.style.width = w + "px";
  pane.iframe.style.height = h + "px";
  pane.notchEl.className = "notch " + (framed && !pane.landscape ? d.notch : "none");
  pane.notchEl.style.display = framed && !pane.landscape && d.notch !== "none" ? "" : "none";
  pane.homeEl.style.display = framed && d.type === "phone" ? "" : "none";
  pane.wordmarkEl.textContent = d.wordmark || (outer.family === "laptop" ? "Laptop" : "");
  pane.wordmarkEl.style.display =
    framed && (outer.family === "macbook" || outer.family === "laptop") ? "" : "none";
  pane.nameEl.textContent = d.name;
  // The resolution stays in the device dropdown only; the pane header shows
  // just the device name.
  pane.scale = scale;
  pane.outer = outer;
}

// Header layout follows the pane width: wide panes keep the compact
// single-line header; panes under 380px stack the name above the buttons so
// the device name stays readable; under 200px the stacked buttons shrink so
// they stay inside their own pane.
const PANE_STACK_BELOW = 380;
const PANE_TIGHT_BELOW = 200;

function syncPaneHeadLayout() {
  let changed = false;
  for (const pane of panes) {
    const w = pane.el.getBoundingClientRect().width;
    const stacked = w < PANE_STACK_BELOW;
    const tight = stacked && w < PANE_TIGHT_BELOW;
    if (pane.el.classList.contains("pane-stacked") !== stacked) changed = true;
    pane.el.classList.toggle("pane-stacked", stacked);
    pane.el.classList.toggle("pane-tight", tight);
  }
  return changed;
}

function renderAll() {
  const pass = () => panes.forEach((pane, i) => {
    pane.el.classList.toggle("active", i === activePane);
    renderPane(pane);
  });
  pass();
  // Re-render once if the header layout (and so the fit reserve) changed.
  if (syncPaneHeadLayout()) pass();
  syncPaneHeadLayout();

  renderDeviceSlots();
  const active = panes[activePane];
  if (active) saveLastDevice(active.deviceId);
}

async function sendConfig(opts = {}) {
  const pane = panes[activePane];
  if (!pane) return;
  const all = panes.map(paneConfig);
  const active = all[activePane] || all[0];
  try {
    await chrome.runtime.sendMessage({
      type: "pw-config",
      reinject: Boolean(opts.reinject),
      cfg: {
        activePaneId: pane.paneId,
        active,
        panes: all
      }
    });
  } catch (e) { /* background unavailable */ }
}

// Each pane's button bar controls only that pane, regardless of which
// slot is active. Chrome keeps one joint session history per tab, so
// history.go() inside a frame can move a different device. Each pane keeps
// its own list of URLs instead, and Back/Forward load from that list.
function resetPaneHistory(pane, url) {
  pane.hist = url ? [url] : [];
  pane.histIndex = url ? 0 : -1;
  pane.pendingNav = null;
}

function recordPaneNavigation(pane, url) {
  if (!url) return;
  const pending = pane.pendingNav;
  pane.pendingNav = null;
  pane.url = url;
  if (!Array.isArray(pane.hist)) resetPaneHistory(pane, "");
  if (pending === "back" || pending === "forward" || pending === "reload" || pending === "correct") {
    // Traversal or reload: keep the list, but follow redirects.
    if (pending !== "reload" && pane.histIndex >= 0) pane.hist[pane.histIndex] = url;
    else if (pane.histIndex >= 0 && pending === "reload") pane.hist[pane.histIndex] = url;
    return;
  }
  if (pane.histIndex >= 0 && pane.hist[pane.histIndex] === url) return;
  pane.hist = pane.hist.slice(0, pane.histIndex + 1);
  pane.hist.push(url);
  pane.histIndex = pane.hist.length - 1;
}

async function navigatePane(pane, dir) {
  if (dir === "reload") {
    try {
      const res = await chrome.runtime.sendMessage({
        type: "pw-history", paneId: pane.paneId, dir
      });
      if (res && res.ok) return;
      throw new Error((res && res.error) || "frame not reachable");
    } catch (e) {
      if (pane.url || currentUrl) {
        pane.url = pane.url || currentUrl;
        pane.pendingNav = "reload";
        await loadPane(pane, pane.url);
      }
    }
    return;
  }
  if (!Array.isArray(pane.hist)) return;
  const next = dir === "forward" ? pane.histIndex + 1 : pane.histIndex - 1;
  if (next < 0 || next >= pane.hist.length) return;
  pane.histIndex = next;
  pane.pendingNav = dir;
  pane.url = pane.hist[next];
  await loadPane(pane, pane.url);
}

// Panes with the same request headers load together. Different header sets
// load one group at a time: before each group is requested, the background
// switches the tab's User-Agent rule to that group and confirms that the
// content scripts are registered.
let loadQueue = [];
let loadRunning = false;
let loadChain = Promise.resolve();
let finishLoadChain = null;

function loadHeaderKey(c) {
  if (!c || !c.ua) return "";
  return JSON.stringify([c.ua, Boolean(c.mobile), c.chPlatform || ""]);
}

function loadPane(pane, url) {
  return new Promise((resolve) => {
    loadQueue.push({ pane, url, iframe: pane.iframe, resolve });
    if (!loadRunning) {
      loadRunning = true;
      loadChain = new Promise((done) => { finishLoadChain = done; });
      // Collect all requests made in the same turn before grouping them.
      queueMicrotask(runLoadQueue);
    }
  });
}

function takeLoadGroup() {
  loadQueue = loadQueue.filter((item) => {
    if (panes.includes(item.pane) && item.pane.iframe === item.iframe) return true;
    item.resolve();
    return false;
  });
  if (!loadQueue.length) return [];
  const key = loadHeaderKey(paneConfig(loadQueue[0].pane));
  const group = [];
  const rest = [];
  const blocked = new Set();
  for (const item of loadQueue) {
    if (!blocked.has(item.pane) && loadHeaderKey(paneConfig(item.pane)) === key) group.push(item);
    else rest.push(item);
    // Keep successive navigations of the same pane in order.
    blocked.add(item.pane);
  }
  loadQueue = rest;
  return group;
}

async function runLoadQueue() {
  try {
    while (loadQueue.length) {
      const group = takeLoadGroup();
      if (!group.length) continue;
      let res = null;
      try {
        res = await chrome.runtime.sendMessage({
          type: "pw-prepare-load",
          paneId: group[0].pane.paneId,
          paneIds: group.map((item) => item.pane.paneId)
        });
      } catch (e) { /* reported below */ }
      if (res && res.ok) {
        await Promise.all(group.map((item) => new Promise((resolve) => {
          const frame = item.iframe;
          if (!panes.includes(item.pane) || item.pane.iframe !== frame) { resolve(); return; }
          let finished = false;
          const done = () => {
            if (finished) return;
            finished = true;
            frame.removeEventListener("load", done);
            clearTimeout(timer);
            clearInterval(check);
            resolve();
          };
          const timer = setTimeout(done, 15000);
          const check = setInterval(() => {
            if (!panes.includes(item.pane) || item.pane.iframe !== frame) done();
          }, 250);
          frame.addEventListener("load", done);
          frame.src = item.url;
        })));
      } else {
        toast("Could not load the page: " + ((res && res.error) || "simulator setup is not ready") + ". Try again.");
      }
      try { await chrome.runtime.sendMessage({ type: "pw-load-done" }); } catch (e) {}
      for (const item of group) item.resolve();
    }
  } finally {
    loadRunning = false;
    if (finishLoadChain) finishLoadChain();
    finishLoadChain = null;
  }
}

async function rotatePane(pane) {
  pane.landscape = !pane.landscape;
  // Keep the frame's window.name config in sync so the next document_start
  // override uses the rotated size, and refresh the live document now.
  try { pane.iframe.name = encodePaneName(pane); } catch (e) {}
  renderAll();
  await sendConfig({ reinject: true });
}

async function addPane(deviceId, opts = {}) {
  if (panes.length >= MAX_PANES) { toast("Max 4 devices."); return null; }
  const paneId = "pw-pane-" + (++paneSeq);
  const initName = encodePaneName({ paneId, deviceId, landscape: false });
  const el = document.createElement("section");
  el.className = "pane";
  el.innerHTML = `
    <div class="pane-head">
      <div class="pane-title"><span class="name"></span></div>
      <div class="pane-nav" role="group" aria-label="Page navigation for this device">
        <button type="button" class="pane-back" title="Back" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
        <button type="button" class="pane-forward" title="Forward" aria-label="Forward"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        <button type="button" class="pane-reload" title="Reload page" aria-label="Reload page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 3v5h-5"/></svg></button>
      </div>
      <div class="pane-actions">
        <button type="button" class="pane-rotate" title="Rotate device" aria-label="Rotate device"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="3" width="8" height="18" rx="2"/><path d="M18.5 7.5A8 8 0 0 1 20 13"/><path d="M20.2 9.8 20 13.2l-3.2-1"/></svg></button>
        <button type="button" class="pane-shot" title="Screenshot this device" aria-label="Screenshot this device"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
        <div class="split pane-record-split">
          <button type="button" class="pane-record" title="Record this device" aria-label="Record this device"><span class="rec-dot" aria-hidden="true"></span></button>
          <button type="button" class="pane-record-menu-btn" title="Recording format" aria-label="Recording format" aria-haspopup="menu" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
          <div class="record-menu" role="menu" hidden>
            <button type="button" role="menuitemradio" data-format="webm">WebM</button>
            <button type="button" role="menuitemradio" data-format="mp4">MP4</button>
            <button type="button" role="menuitemradio" data-format="gif">GIF</button>
          </div>
        </div>
        <button type="button" class="pane-close" title="Remove device" aria-label="Remove device">✕</button>
      </div>
    </div>
    <div class="device-scaler">
      <div class="device">
        <span class="band band-top"></span><span class="band band-bottom"></span>
        <span class="hw hw-btn hw-action"></span>
        <span class="hw hw-btn hw-vol-up"></span>
        <span class="hw hw-btn hw-vol-down"></span>
        <span class="hw hw-btn hw-power"></span>
        <span class="hw hw-crown"></span>
        <span class="hw hw-cam"></span>
        <div class="screen">
          <iframe></iframe>
          <div class="notch"></div><div class="home-bar"></div>
        </div>
        <div class="wordmark"></div>
        <div class="laptop-base"></div>
        <div class="stand"></div>
      </div>
    </div>`;
  el.querySelector("iframe").name = initName;
  stageRow.appendChild(el);
  const pane = {
    paneId,
    deviceId,
    landscape: false,
    el,
    iframe: el.querySelector("iframe"),
    scaler: el.querySelector(".device-scaler"),
    deviceEl: el.querySelector(".device"),
    screenEl: el.querySelector(".screen"),
    notchEl: el.querySelector(".notch"),
    homeEl: el.querySelector(".home-bar"),
    wordmarkEl: el.querySelector(".wordmark"),
    nameEl: el.querySelector(".name"),
    scale: 1,
    outer: null,
    url: "",
    hist: [],
    histIndex: -1,
    pendingNav: null
  };
  // Show only the hardware that belongs to this pane's frame family.
  pane.syncHardware = () => {
    const family = pwFrameFamily(deviceById(pane.deviceId));
    const show = {
      ".hw-action": family === "iphone",
      ".hw-vol-up": ["iphone", "android", "tablet"].includes(family),
      ".hw-vol-down": family === "iphone",
      ".hw-power": ["iphone", "android", "tablet", "watch"].includes(family),
      ".hw-crown": family === "watch",
      ".hw-cam": ["tablet", "macbook", "laptop", "desktop"].includes(family),
      ".band": family === "watch",
      ".laptop-base": family === "macbook" || family === "laptop",
      ".stand": family === "desktop"
    };
    for (const [sel, visible] of Object.entries(show)) {
      el.querySelectorAll(sel).forEach((n) => { n.style.display = visible ? "" : "none"; });
    }
  };
  pane.syncHardware();
  const index = () => panes.indexOf(pane);
  el.addEventListener("pointerdown", () => setActivePane(index()));
  el.querySelector(".pane-back").addEventListener("click", () => navigatePane(pane, "back"));
  el.querySelector(".pane-forward").addEventListener("click", () => navigatePane(pane, "forward"));
  el.querySelector(".pane-reload").addEventListener("click", () => navigatePane(pane, "reload"));
  el.querySelector(".pane-rotate").addEventListener("click", () => {
    activePane = index();
    rotatePane(pane);
  });
  el.querySelector(".pane-shot").addEventListener("click", () => screenshot(pane));
  el.querySelector(".pane-record").addEventListener("click", () => {
    if (recording) { stopRecording(); return; }
    activePane = index();
    renderAll();
    startRecording(pane);
  });
  el.querySelector(".pane-record-menu-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleRecordMenu(el.querySelector(".pane-record-split"));
  });
  el.querySelectorAll(".record-menu [data-format]").forEach((item) => {
    item.addEventListener("click", (e) => {
      e.stopPropagation();
      setRecordFormat(item.dataset.format);
      closeRecordMenus();
    });
  });
  el.querySelector(".pane-close").addEventListener("click", () => removePaneAt(index()));
  panes.push(pane);
  if (opts.activate) activePane = panes.length - 1;
  renderAll();
  if (currentUrl && !opts.deferLoad) {
    await sendConfig();
    pane.url = currentUrl;
    resetPaneHistory(pane, currentUrl);
    await loadPane(pane, currentUrl);
  }
  return pane;
}

async function loadUrl(raw) {
  const url = normalizeUrl(raw);
  if (!url) { toast("Enter a valid URL."); return; }
  currentUrl = url;
  $("#url").value = url;
  await sendConfig();
  for (const pane of panes) { pane.url = url; resetPaneHistory(pane, url); }
  await Promise.all(panes.map((pane) => loadPane(pane, url)));
  history.replaceState(null, "", `?url=${encodeURIComponent(url)}`);
}

function download(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

// Crop the visible tab capture to a pane, with transparent corners.
// Mode "framed" captures the whole framed device (hardware included);
// mode "screen" captures just the screen area. Recording always captures
// the framed device, as before.
async function capturePaneCanvas(pane, mode) {
  const res = await chrome.runtime.sendMessage({ type: "pw-capture" });
  if (!res || !res.ok) throw new Error(res?.error || "capture failed");
  const img = new Image();
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = res.dataUrl; });
  const framed = $("#frame-toggle").checked;
  const screenOnly = mode === "screen" || !framed;
  const rect = (screenOnly ? pane.screenEl : pane.scaler).getBoundingClientRect();
  const ratio = img.width / window.innerWidth;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const ctx = canvas.getContext("2d");
  const d = deviceById(pane.deviceId);
  const geom = FRAME_GEOM[pwFrameFamily(d)] || FRAME_GEOM.android;
  // Laptop/desktop/watch captures keep their base/stand/band silhouette
  // unclipped; phone/tablet families clip to the frame (or screen) radius.
  const family = pwFrameFamily(d);
  const radius = !framed ? 0
    : screenOnly ? geom.screenRadius * pane.scale * ratio
    : (family === "macbook" || family === "laptop" ||
       family === "desktop" || family === "watch")
      ? 0
      : Math.max(frameRadiusForType(d.type), geom.radius) * pane.scale * ratio;
  if (radius > 0) {
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, radius);
    ctx.clip();
  }
  ctx.drawImage(img, rect.left * ratio, rect.top * ratio, rect.width * ratio, rect.height * ratio,
    0, 0, canvas.width, canvas.height);
  return canvas;
}

async function screenshot(pane) {
  try {
    const mode = $("#shot-frame").value;
    if (mode === "framed" && !$("#frame-toggle").checked) {
      toast("Frame is hidden — capturing the screen only.");
    }
    const canvas = await capturePaneCanvas(pane, mode);
    canvas.toBlob((blob) => {
      download(blob, `phone-wrider-${pane.deviceId}-${stamp()}.png`);
      toast("Screenshot saved.");
    }, "image/png");
  } catch (e) {
    toast("Screenshot failed: " + e.message);
  }
}

// ---------- recording ----------
let recording = null;

// Record split button: the main button records in the chosen format, the
// chevron opens WebM / MP4 / GIF. The choice is remembered.
function setRecordFormat(format) {
  if (!["webm", "mp4", "gif"].includes(format)) return;
  recordFormat = format;
  chrome.storage.local.set({ pwRecordFormat: format }).catch(() => {});
  syncRecordButtons();
}

function syncRecordButtons() {
  document.querySelectorAll(".record-menu [data-format]").forEach((item) => {
    const on = item.dataset.format === recordFormat;
    item.setAttribute("aria-checked", String(on));
    item.classList.toggle("selected", on);
  });
  document.querySelectorAll(".pane-record").forEach((btn) => {
    if (btn.classList.contains("recording")) return;
    btn.title = `Record this device (${recordFormat.toUpperCase()})`;
  });
}

function closeRecordMenus() {
  document.querySelectorAll(".record-menu").forEach((m) => { m.hidden = true; });
  document.querySelectorAll(".pane-record-menu-btn").forEach((b) => b.setAttribute("aria-expanded", "false"));
}

function toggleRecordMenu(split) {
  const menu = split.querySelector(".record-menu");
  const open = menu.hidden;
  closeRecordMenus();
  if (open && !recording) {
    menu.hidden = false;
    split.querySelector(".pane-record-menu-btn").setAttribute("aria-expanded", "true");
  }
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".pane-record-split")) closeRecordMenus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeRecordMenus();
});

function setRecordButtonsState(on) {
  document.querySelectorAll(".pane-record").forEach((btn) => {
    btn.classList.toggle("recording", on);
    btn.setAttribute("aria-label", on ? "Stop recording" : "Record this device");
  });
  document.querySelectorAll(".pane-record-split").forEach((sp) => sp.classList.toggle("recording", on));
  if (on) closeRecordMenus();
  syncRecordButtons();
}

// GIF frames go to the encoder worker as they are captured (transferred,
// not copied) and are encoded there immediately, so raw frames are never
// accumulated and encoding never blocks the simulator page.
function createGifRecorder(width, height) {
  let worker = null;
  try { worker = new Worker("gif_worker.js"); } catch (e) { worker = null; }
  const fallback = worker ? null : pwCreateGifEncoder(width, height, 10);
  let chain = Promise.resolve();
  let failure = null;
  if (worker) {
    worker.postMessage({ type: "start", width, height, delayCs: 10 });
    worker.onerror = (e) => { failure = (e && e.message) || "GIF worker failed"; };
  }
  return {
    addFrame(imageData) {
      const buffer = imageData.data.buffer;
      if (!worker) { fallback.addFrame(imageData.data); return Promise.resolve(); }
      // Wait for the worker to finish the previous frame before sending the
      // next, so a slow encoder cannot build an unbounded queue.
      const prev = chain;
      chain = prev.then(() => new Promise((resolve) => {
        const onMsg = (e) => {
          if (e.data && (e.data.type === "frame-done" || e.data.type === "error")) {
            worker.removeEventListener("message", onMsg);
            if (e.data.type === "error") failure = e.data.error;
            resolve();
          }
        };
        worker.addEventListener("message", onMsg);
        worker.postMessage({ type: "frame", buffer }, [buffer]);
      }));
      return chain;
    },
    async finish() {
      await chain;
      if (!worker) return new Blob([fallback.finish()], { type: "image/gif" });
      const blob = await new Promise((resolve, reject) => {
        const onMsg = (e) => {
          if (!e.data) return;
          if (e.data.type === "done") {
            worker.removeEventListener("message", onMsg);
            resolve(new Blob([e.data.buffer], { type: "image/gif" }));
          } else if (e.data.type === "error") {
            worker.removeEventListener("message", onMsg);
            reject(new Error(e.data.error));
          }
        };
        worker.addEventListener("message", onMsg);
        worker.postMessage({ type: "finish" });
      });
      worker.terminate();
      if (failure) throw new Error(failure);
      return blob;
    },
    cancel() { if (worker) worker.terminate(); }
  };
}

async function startRecording(targetPane) {
  const format = recordFormat;
  const pane = targetPane || panes[activePane];
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser", frameRate: 30 },
      audio: false,
      preferCurrentTab: true
    });
  } catch {
    toast("Recording cancelled.");
    return;
  }
  const video = document.createElement("video");
  video.srcObject = stream;
  await video.play();

  const rect = pane.scaler.getBoundingClientRect();
  const ratio = video.videoWidth / window.innerWidth;
  const crop = {
    x: rect.left * ratio, y: rect.top * ratio,
    w: Math.round(rect.width * ratio), h: Math.round(rect.height * ratio)
  };
  const canvas = document.createElement("canvas");
  const gifScale = format === "gif" ? Math.min(1, 480 / crop.w) : 1;
  canvas.width = Math.round(crop.w * gifScale / 2) * 2;
  canvas.height = Math.round(crop.h * gifScale / 2) * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: format === "gif" });
  const draw = () => ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);

  setRecordButtonsState(true);

  if (format === "gif") {
    const gif = createGifRecorder(canvas.width, canvas.height);
    let count = 0;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return; // skip a tick rather than queue raw frames
      busy = true;
      draw();
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      count++;
      Promise.resolve(gif.addFrame(frame)).finally(() => { busy = false; });
      if (count >= 150) stopRecording(); // 15s at 10fps
    }, 100);
    recording = { format, stream, timer, gif, finish: async () => {
      const blob = await gif.finish();
      download(blob, `phone-wrider-${pane.deviceId}-${stamp()}.gif`);
    }};
  } else {
    const mime = format === "mp4"
      ? ["video/mp4;codecs=avc1", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m))
      : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      stream.getTracks().forEach((t) => t.stop());
      setRecordButtonsState(false);
      toast(`${format.toUpperCase()} recording is not supported by this Chrome. Try WebM.`);
      return;
    }
    let raf;
    const loop = () => { draw(); raf = requestAnimationFrame(loop); };
    loop();
    const chunks = [];
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.start(250);
    recording = { format, stream, finish: () => new Promise((resolve) => {
      cancelAnimationFrame(raf);
      recorder.onstop = () => {
        download(new Blob(chunks, { type: mime }), `phone-wrider-${pane.deviceId}-${stamp()}.${format}`);
        resolve();
      };
      recorder.stop();
    })};
  }
  stream.getVideoTracks()[0].addEventListener("ended", () => { if (recording) stopRecording(); });
  toast(`Recording ${format.toUpperCase()} — interact with the device, then Stop.`);
}

async function stopRecording() {
  if (!recording) return;
  const rec = recording;
  recording = null;
  if (rec.timer) clearInterval(rec.timer);
  try {
    await rec.finish();
    toast("Recording saved.");
  } catch (e) {
    toast("Recording failed: " + e.message);
  }
  rec.stream.getTracks().forEach((t) => t.stop());
  setRecordButtonsState(false);
}

// ---------- left folding panel ----------
function setPanelExpanded(expanded, focusSection) {
  document.body.classList.toggle("panel-expanded", expanded);
  const toggle = $("#panel-toggle");
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.title = expanded ? "Collapse controls" : "Expand controls";
  chrome.storage.local.set({ pwPanelExpanded: expanded }).catch(() => {});
  // Stage width changes with the panel; refit after the transition.
  setTimeout(renderAll, 300);
  if (expanded && focusSection) {
    const section = $("#section-" + focusSection);
    if (section) {
      section.scrollIntoView({ block: "start", behavior: "smooth" });
      const first = section.querySelector("input, select, button");
      if (first) setTimeout(() => first.focus({ preventScroll: true }), 320);
    }
  }
}
$("#panel-toggle").addEventListener("click", () => {
  setPanelExpanded(!document.body.classList.contains("panel-expanded"));
});
$("#panel").addEventListener("transitionend", (e) => {
  if (e.target === $("#panel") && e.propertyName === "width") renderAll();
});
document.querySelectorAll(".rail-btn").forEach((btn) => {
  btn.addEventListener("click", () => setPanelExpanded(true, btn.dataset.section));
});
$("#glow-toggle").addEventListener("change", (e) => {
  document.body.classList.toggle("glow", e.target.checked);
  chrome.storage.local.set({ pwCanvasGlow: e.target.checked }).catch(() => {});
});
$("#shot-frame").addEventListener("change", (e) => {
  chrome.storage.local.set({ pwShotFrame: e.target.value }).catch(() => {});
});

// ---------- wiring ----------
$("#url-form").addEventListener("submit", (e) => { e.preventDefault(); loadUrl($("#url").value); });
$("#add-pane").addEventListener("click", async () => {
  const current = panes[activePane].deviceId;
  const next = PW_DEVICES.find((d) => d.id !== current && !panes.some((p) => p.deviceId === d.id));
  await addPane(next ? next.id : current, { activate: true });
});
$("#rotate").addEventListener("click", () => rotatePane(panes[activePane]));
$("#zoom").addEventListener("change", renderAll);
$("#frame-toggle").addEventListener("change", renderAll);
window.addEventListener("resize", renderAll);

// Sync URL bar when the active device frame navigates to a new URL.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Background asks for the active device's live URL when the toolbar icon
  // switches this simulator tab back to the desktop page.
  if (msg && msg.type === "pw-current-url") {
    const active = panes[activePane];
    sendResponse({ url: (active && active.url) || currentUrl || "" });
    return;
  }
  if (msg && msg.type === "pw-navigated" && msg.url) {
    const navigated = panes.find((p) => p.paneId === msg.paneId);
    if (navigated) recordPaneNavigation(navigated, msg.url);
    const active = panes[activePane];
    if (active && (!msg.paneId || msg.paneId === active.paneId)) {
      currentUrl = msg.url;
      $("#url").value = msg.url;
      history.replaceState(null, "", `?url=${encodeURIComponent(msg.url)}`);
    }
  }
});

const dialog = $("#custom-dialog");
$("#custom-device").addEventListener("click", () => {
  closeDevicesMenu();
  renderCustomList();
  dialog.showModal();
});

// "Devices…" menu: Custom devices.
function closeDevicesMenu() {
  const menu = $("#devices-menu");
  if (menu) menu.hidden = true;
  const btn = $("#devices-menu-btn");
  if (btn) btn.setAttribute("aria-expanded", "false");
}
$("#devices-menu-btn").addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = $("#devices-menu");
  const open = menu.hidden;
  menu.hidden = !open;
  $("#devices-menu-btn").setAttribute("aria-expanded", String(open));
});
$("#add-pane").addEventListener("click", () => closeDevicesMenu());
document.addEventListener("click", (e) => {
  if (!e.target.closest(".devices-menu-wrap")) closeDevicesMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDevicesMenu();
});

// Rail buttons that jump to Settings also unfold it.
document.querySelectorAll('.rail-btn[data-section="settings"]').forEach((btn) => {
  btn.addEventListener("click", () => { $("#section-settings").open = true; });
});
$("#custom-form").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "save") return;
  const data = new FormData(e.target);
  const type = ["phone", "tablet", "watch", "laptop", "desktop"].includes(String(data.get("type")))
    ? String(data.get("type"))
    : "phone";
  const device = {
    id: "custom-" + Date.now(),
    name: String(data.get("name")).trim(),
    brand: "Custom",
    type,
    year: new Date().getFullYear(),
    w: Number(data.get("w")),
    h: Number(data.get("h")),
    dpr: Number(data.get("dpr")) || 1,
    notch: "none",
    ua: String(data.get("ua") || "").trim(),
    custom: true
  };
  customDevices.push(device);
  await chrome.storage.local.set({ pwCustomDevices: customDevices });
  buildPicker();
  renderCustomList();
  const pane = panes[activePane];
  pane.deviceId = device.id;
  pane.syncHardware();
  renderAll();
  await sendConfig();
  replacePaneIframe(pane);
  if (currentUrl) { pane.url = currentUrl; resetPaneHistory(pane, currentUrl); await loadPane(pane, currentUrl); }
  toast(`Custom device "${device.name}" saved.`);
});

(async () => {
  const stored = await chrome.storage.local.get([
    "pwCustomDevices", "pwLastDevice", "pwPanelExpanded", "pwCanvasGlow", "pwShotFrame", "pwRecordFormat"
  ]);
  if (["webm", "mp4", "gif"].includes(stored.pwRecordFormat)) recordFormat = stored.pwRecordFormat;
  syncRecordButtons();
  customDevices = stored.pwCustomDevices || [];
  lastSavedDevice = stored.pwLastDevice || "";
  const panelExpanded = stored.pwPanelExpanded !== false;
  document.body.classList.toggle("panel-expanded", panelExpanded);
  $("#panel-toggle").setAttribute("aria-expanded", String(panelExpanded));
  $("#panel-toggle").title = panelExpanded ? "Collapse controls" : "Expand controls";
  const glow = stored.pwCanvasGlow !== false;
  document.body.classList.toggle("glow", glow);
  $("#glow-toggle").checked = glow;
  if (stored.pwShotFrame === "screen" || stored.pwShotFrame === "framed") {
    $("#shot-frame").value = stored.pwShotFrame;
  }
  buildPicker();
  await addPane(stored.pwLastDevice || "iphone-17-pro", { deferLoad: true });
  await sendConfig();
  const param = new URLSearchParams(location.search).get("url");
  if (param) await loadUrl(param);
  else if (document.body.classList.contains("panel-expanded")) $("#url").focus();
  // Gentle review invitation: counts this open as one genuine use and shows
  // the prompt only after 3+ days and 5+ uses (never again once dismissed or rated).
  if (typeof WriderReviewPrompt !== "undefined") {
    WriderReviewPrompt.maybeShow({ extensionName: "Phone Wrider", publishedId: "ahcodlefbaipnhgfnckeenphohipjeic", container: document.getElementById("panel") }).catch(() => {});
  }
})();
