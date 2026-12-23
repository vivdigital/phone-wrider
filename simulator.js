// Phone Wrider simulator page.
"use strict";

const $ = (s) => document.querySelector(s);
const stage = $("#stage");
const BEZEL = { phone: 12, tablet: 16, watch: 10, desktop: 8 };

let customDevices = [];
let panes = []; // {deviceId, landscape, el, iframe, scaler, deviceEl}
let activePane = 0;
let currentUrl = "";

const allDevices = () => [...PW_DEVICES, ...customDevices];
const deviceById = (id) => allDevices().find((d) => d.id === id) || PW_DEVICES[0];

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

function buildPicker() {
  const picker = $("#device-picker");
  picker.innerHTML = "";
  const groups = new Map();
  for (const d of allDevices()) {
    const key = d.custom ? "Custom" : `${d.brand} ${d.type === "phone" ? "phones" : d.type + "s"}`;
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

function paneDims(pane) {
  const d = deviceById(pane.deviceId);
  return pane.landscape ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

function renderPane(pane) {
  const d = deviceById(pane.deviceId);
  const { w, h } = paneDims(pane);
  const framed = $("#frame-toggle").checked;
  const bezel = framed ? (BEZEL[d.type] || 12) : 0;
  const zoomVal = $("#zoom").value;
  let scale = zoomVal === "fit"
    ? Math.min(1, (stage.clientHeight - 90) / (h + bezel * 2), (stage.clientWidth - 60) / panes.length / (w + bezel * 2))
    : parseFloat(zoomVal);
  scale = Math.max(0.1, scale);

  pane.scaler.style.width = (w + bezel * 2) * scale + "px";
  pane.scaler.style.height = (h + bezel * 2) * scale + "px";
  pane.deviceEl.className = `device ${d.type}${framed ? "" : " no-frame"}`;
  pane.deviceEl.style.transform = `scale(${scale})`;
  pane.screenEl.style.width = w + "px";
  pane.screenEl.style.height = h + "px";
  pane.iframe.style.width = w + "px";
  pane.iframe.style.height = h + "px";
  pane.notchEl.className = "notch " + (framed && !pane.landscape ? d.notch : "none");
  pane.notchEl.style.display = framed && !pane.landscape && d.notch !== "none" ? "" : "none";
  pane.homeEl.style.display = framed && d.type === "phone" ? "" : "none";
  pane.nameEl.textContent = d.name;
  pane.metaEl.textContent = `${w}×${h} @${d.dpr}x${pane.landscape ? " landscape" : ""}`;
  pane.scale = scale;
  pane.bezel = bezel;
}

function renderAll() {
  panes.forEach((pane, i) => {
    pane.el.classList.toggle("active", i === activePane);
    renderPane(pane);
  });
  const active = panes[activePane];
  if (active) $("#device-picker").value = active.deviceId;
}

function sendConfig() {
  const pane = panes[activePane];
  if (!pane) return;
  const d = deviceById(pane.deviceId);
  const { w, h } = paneDims(pane);
  chrome.runtime.sendMessage({
    type: "pw-config",
    cfg: { ua: d.ua || "", dpr: d.dpr, w, h }
  }).catch(() => {});
}

function addPane(deviceId) {
  if (panes.length >= 4) { toast("Four devices side by side is the max."); return; }
  const el = document.createElement("section");
  el.className = "pane";
  el.innerHTML = `
    <div class="pane-head">
      <span class="name"></span><span class="meta"></span>
      <button class="pane-rotate" title="Rotate">⟳</button>
      <button class="pane-shot" title="Screenshot this device">📸</button>
      <button class="pane-close" title="Remove">✕</button>
    </div>
    <div class="device-scaler">
      <div class="device"><div class="screen">
        <iframe sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"></iframe>
        <div class="notch"></div><div class="home-bar"></div>
      </div></div>
    </div>`;
  stage.appendChild(el);
  const pane = {
    deviceId, landscape: false, el,
    iframe: el.querySelector("iframe"),
    scaler: el.querySelector(".device-scaler"),
    deviceEl: el.querySelector(".device"),
    screenEl: el.querySelector(".screen"),
    notchEl: el.querySelector(".notch"),
    homeEl: el.querySelector(".home-bar"),
    nameEl: el.querySelector(".name"),
    metaEl: el.querySelector(".meta"),
    scale: 1, bezel: 12
  };
  const index = () => panes.indexOf(pane);
  el.addEventListener("pointerdown", () => { activePane = index(); renderAll(); sendConfig(); });
  el.querySelector(".pane-rotate").addEventListener("click", () => {
    pane.landscape = !pane.landscape; activePane = index(); renderAll(); sendConfig();
  });
  el.querySelector(".pane-shot").addEventListener("click", () => screenshot(pane));
  el.querySelector(".pane-close").addEventListener("click", () => {
    if (panes.length === 1) { toast("Keep at least one device."); return; }
    panes.splice(index(), 1);
    el.remove();
    activePane = Math.max(0, Math.min(activePane, panes.length - 1));
    renderAll(); sendConfig();
  });
  panes.push(pane);
  if (currentUrl) pane.iframe.src = currentUrl;
  renderAll();
  return pane;
}

function loadUrl(raw) {
  const url = normalizeUrl(raw);
  if (!url) { toast("Enter a valid URL."); return; }
  currentUrl = url;
  $("#url").value = url;
  sendConfig();
  for (const pane of panes) pane.iframe.src = url;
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

// Crop the visible tab capture to a pane's device frame, with transparent
// corners outside the rounded frame.
async function capturePaneCanvas(pane) {
  const res = await chrome.runtime.sendMessage({ type: "pw-capture" });
  if (!res || !res.ok) throw new Error(res?.error || "capture failed");
  const img = new Image();
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = res.dataUrl; });
  const rect = pane.scaler.getBoundingClientRect();
  const ratio = img.width / window.innerWidth;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const ctx = canvas.getContext("2d");
  const radius = ($("#frame-toggle").checked ? 44 : 0) * pane.scale * ratio;
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, radius);
  ctx.clip();
  ctx.drawImage(img, rect.left * ratio, rect.top * ratio, rect.width * ratio, rect.height * ratio,
    0, 0, canvas.width, canvas.height);
  return canvas;
}

async function screenshot(pane) {
  try {
    const canvas = await capturePaneCanvas(pane);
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

async function startRecording() {
  const format = $("#record-format").value;
  const pane = panes[activePane];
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

  const btn = $("#record");
  btn.classList.add("recording");
  btn.textContent = "■ Stop";

  if (format === "gif") {
    const frames = [];
    const timer = setInterval(() => {
      draw();
      frames.push(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      if (frames.length >= 150) stopRecording(); // 15s at 10fps
    }, 100);
    recording = { format, stream, timer, finish: () => {
      const blob = pwEncodeGif(frames, canvas.width, canvas.height, 10);
      download(blob, `phone-wrider-${pane.deviceId}-${stamp()}.gif`);
    }};
  } else {
    const mime = format === "mp4"
      ? ["video/mp4;codecs=avc1", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m))
      : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      stream.getTracks().forEach((t) => t.stop());
      btn.classList.remove("recording"); btn.textContent = "● Rec";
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
  await rec.finish();
  rec.stream.getTracks().forEach((t) => t.stop());
  const btn = $("#record");
  btn.classList.remove("recording");
  btn.textContent = "● Rec";
  toast("Recording saved.");
}

// ---------- wiring ----------
$("#url-form").addEventListener("submit", (e) => { e.preventDefault(); loadUrl($("#url").value); });
$("#reload").addEventListener("click", () => { if (currentUrl) loadUrl(currentUrl); });
$("#device-picker").addEventListener("change", (e) => {
  panes[activePane].deviceId = e.target.value;
  renderAll(); sendConfig();
  if (currentUrl) panes[activePane].iframe.src = currentUrl; // re-request with new UA
});
$("#add-pane").addEventListener("click", () => {
  const current = panes[activePane].deviceId;
  const next = PW_DEVICES.find((d) => d.id !== current && !panes.some((p) => p.deviceId === d.id));
  addPane(next ? next.id : current);
  activePane = panes.length - 1;
  renderAll(); sendConfig();
});
$("#rotate").addEventListener("click", () => {
  panes[activePane].landscape = !panes[activePane].landscape;
  renderAll(); sendConfig();
});
$("#zoom").addEventListener("change", renderAll);
$("#frame-toggle").addEventListener("change", renderAll);
$("#screenshot").addEventListener("click", () => screenshot(panes[activePane]));
$("#record").addEventListener("click", () => recording ? stopRecording() : startRecording());
window.addEventListener("resize", renderAll);

const dialog = $("#custom-dialog");
$("#custom-device").addEventListener("click", () => dialog.showModal());
$("#custom-form").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "save") return;
  const data = new FormData(e.target);
  const device = {
    id: "custom-" + Date.now(),
    name: String(data.get("name")).trim(),
    brand: "Custom", type: "phone", year: new Date().getFullYear(),
    w: Number(data.get("w")), h: Number(data.get("h")),
    dpr: Number(data.get("dpr")) || 1,
    notch: "none", ua: String(data.get("ua") || "").trim(), custom: true
  };
  customDevices.push(device);
  await chrome.storage.local.set({ pwCustomDevices: customDevices });
  buildPicker();
  panes[activePane].deviceId = device.id;
  renderAll(); sendConfig();
  toast(`Custom device "${device.name}" saved.`);
});

(async () => {
  const stored = await chrome.storage.local.get(["pwCustomDevices", "pwLastDevice"]);
  customDevices = stored.pwCustomDevices || [];
  buildPicker();
  addPane(stored.pwLastDevice || "iphone-17-pro");
  sendConfig();
  const param = new URLSearchParams(location.search).get("url");
  if (param) loadUrl(param);
  else $("#url").focus();
  setInterval(() => {
    const pane = panes[activePane];
    if (pane) chrome.storage.local.set({ pwLastDevice: pane.deviceId });
  }, 5000);
})();
