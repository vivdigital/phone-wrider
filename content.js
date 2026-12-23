// Runs in pages loaded inside the Phone Wrider simulator frame.
// Adds drag-to-scroll touch emulation. Does nothing anywhere else.
"use strict";
(() => {
  const ancestors = [...(location.ancestorOrigins || [])];
  const inSimulator = ancestors.some((o) => o.startsWith("chrome-extension://"));
  if (!inSimulator || window === window.top) return;

  let startX = 0, startY = 0, lastX = 0, lastY = 0, dragging = false, moved = false;

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    startX = lastX = e.clientX;
    startY = lastY = e.clientY;
    dragging = true;
    moved = false;
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = lastX - e.clientX;
    const dy = lastY - e.clientY;
    if (Math.abs(e.clientX - startX) + Math.abs(e.clientY - startY) > 6) moved = true;
    if (moved) {
      window.scrollBy(dx, dy);
      e.preventDefault();
    }
    lastX = e.clientX;
    lastY = e.clientY;
  }, { capture: true, passive: false });

  const end = (e) => {
    if (dragging && moved) {
      // Swallow the click that ends a drag-scroll.
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener("click", swallow, true), 50);
    }
    dragging = false;
  };
  document.addEventListener("pointerup", end, true);
  document.addEventListener("pointercancel", end, true);
})();
