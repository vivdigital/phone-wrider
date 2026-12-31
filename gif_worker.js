// Phone Wrider GIF encoder worker.
// Receives one RGBA frame at a time, encodes it immediately and drops the
// raw pixels, so a long recording never holds raw frames in memory and the
// simulator page stays responsive while encoding.
"use strict";
importScripts("gif.js");

let encoder = null;

self.onmessage = (e) => {
  const msg = e.data || {};
  try {
    if (msg.type === "start") {
      encoder = pwCreateGifEncoder(msg.width, msg.height, msg.delayCs);
      self.postMessage({ type: "ready" });
    } else if (msg.type === "frame" && encoder) {
      encoder.addFrame(new Uint8ClampedArray(msg.buffer));
      self.postMessage({ type: "frame-done", index: msg.index });
    } else if (msg.type === "finish" && encoder) {
      const bytes = encoder.finish();
      const frames = encoder.frames;
      encoder = null;
      self.postMessage({ type: "done", buffer: bytes.buffer, frames }, [bytes.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", error: String((err && err.message) || err) });
  }
};
