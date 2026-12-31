// Minimal GIF89a encoder: 3-3-2 fixed palette + LZW. Good enough for
// short UI demos, no dependencies, works offline.
"use strict";

// Streaming encoder: each frame is palettized, compressed and appended as
// soon as it arrives, so callers never hold raw RGBA frames. Output is
// byte-identical to encoding the same frames in one go.
function pwCreateGifEncoder(width, height, delayCs) {
  const chunks = [];
  let length = 0;
  const out = { push: (...bytes) => {
    const c = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) c[i] = bytes[i] & 0xff;
    chunks.push(c); length += c.length;
  } };
  const push = (...bytes) => out.push(...bytes);
  const pushStr = (s) => { for (let i = 0; i < s.length; i++) push(s.charCodeAt(i)); };
  const push16 = (v) => push(v & 0xff, (v >> 8) & 0xff);

  pushStr("GIF89a");
  push16(width); push16(height);
  push(0xf7, 0, 0); // 256-color global palette
  for (let i = 0; i < 256; i++) {
    const r = ((i >> 5) & 7) * 255 / 7;
    const g = ((i >> 2) & 7) * 255 / 7;
    const b = (i & 3) * 255 / 3;
    push(r, g, b);
  }
  // NETSCAPE2.0 loop forever
  push(0x21, 0xff, 11); pushStr("NETSCAPE2.0"); push(3, 1, 0, 0, 0);

  let frames = 0;
  function addFrame(rgba) {
    frames++;
    const pixels = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
      pixels[p] = ((rgba[i] >> 5) << 5) | ((rgba[i + 1] >> 5) << 2) | (rgba[i + 2] >> 6);
    }
    push(0x21, 0xf9, 4, 0); push16(delayCs); push(0, 0); // GCE
    push(0x2c); push16(0); push16(0); push16(width); push16(height); push(0);
    push(8); // LZW minimum code size
    const compressed = pwLzw(pixels);
    for (let i = 0; i < compressed.length; i += 255) {
      const block = compressed.subarray(i, i + 255);
      push(block.length);
      for (const b of block) push(b);
    }
    push(0);
  }
  function finish() {
    push(0x3b);
    const bytes = new Uint8Array(length);
    let off = 0;
    for (const c of chunks) { bytes.set(c, off); off += c.length; }
    chunks.length = 0;
    return bytes;
  }
  return { addFrame, finish, get frames() { return frames; } };
}

function pwEncodeGif(frames, width, height, delayCs) {
  // frames: array of Uint8ClampedArray RGBA, width*height*4 each
  const enc = pwCreateGifEncoder(width, height, delayCs);
  for (const rgba of frames) enc.addFrame(rgba);
  return new Blob([enc.finish()], { type: "image/gif" });
}

function pwLzw(pixels) {
  const CLEAR = 256, END = 257;
  let dict, nextCode, codeSize;
  const reset = () => {
    dict = new Map();
    for (let i = 0; i < 256; i++) dict.set(String(i), i);
    nextCode = 258;
    codeSize = 9;
  };
  reset();
  const bytes = [];
  let bitBuffer = 0, bitCount = 0;
  const emit = (code) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  };
  emit(CLEAR);
  let prefix = String(pixels[0]);
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i];
    const joined = prefix + "," + k;
    if (dict.has(joined)) {
      prefix = joined;
    } else {
      emit(dict.get(prefix));
      if (nextCode < 4096) {
        dict.set(joined, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(CLEAR);
        reset();
      }
      prefix = String(k);
    }
  }
  emit(dict.get(prefix));
  emit(END);
  if (bitCount > 0) bytes.push(bitBuffer & 0xff);
  return new Uint8Array(bytes);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { pwEncodeGif, pwCreateGifEncoder, pwLzw };
}
