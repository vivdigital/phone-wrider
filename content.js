// Runs in pages loaded inside the Phone Wrider simulator frame.
// Drag-to-scroll touch emulation on the nearest scrollable container
// (falling back to window). Does nothing anywhere else.
"use strict";
(() => {
  // Only pages framed by this extension itself, never by another extension.
  const ancestors = [...(location.ancestorOrigins || [])];
  const selfOrigin = `chrome-extension://${chrome.runtime.id}`;
  const inSimulator = ancestors.includes(selfOrigin);
  if (!inSimulator || window === window.top) return;

  let startX = 0, startY = 0, lastX = 0, lastY = 0;
  let dragging = false, moved = false;
  let scrollTarget = null;

  const isInteractive = (el) =>
    Boolean(el && el.nodeType === 1 &&
      el.closest("input, textarea, select, option, [contenteditable='true'], [contenteditable='']"));

  function findScrollable(el) {
    let cur = el && el.nodeType === 1 ? el : el && el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const style = getComputedStyle(cur);
      const scrollable = (v) => v === "auto" || v === "scroll" || v === "overlay";
      if ((scrollable(style.overflowY) && cur.scrollHeight > cur.clientHeight + 1) ||
          (scrollable(style.overflowX) && cur.scrollWidth > cur.clientWidth + 1)) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || isInteractive(e.target)) return;
    startX = lastX = e.clientX;
    startY = lastY = e.clientY;
    scrollTarget = findScrollable(e.target);
    dragging = true;
    moved = false;
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = lastX - e.clientX;
    const dy = lastY - e.clientY;
    if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 6) moved = true;
    if (moved) {
      if (scrollTarget) {
        const top = scrollTarget.scrollTop;
        const left = scrollTarget.scrollLeft;
        scrollTarget.scrollBy(dx, dy);
        if (scrollTarget.scrollTop === top && scrollTarget.scrollLeft === left) {
          window.scrollBy(dx, dy);
        }
      } else {
        window.scrollBy(dx, dy);
      }
      e.preventDefault();
    }
    lastX = e.clientX;
    lastY = e.clientY;
  }, { capture: true, passive: false });

  const end = () => {
    if (dragging && moved) {
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener("click", swallow, true), 50);
    }
    dragging = false;
    scrollTarget = null;
  };
  document.addEventListener("pointerup", end, true);
  document.addEventListener("pointercancel", end, true);
})();
