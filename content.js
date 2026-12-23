// Runs in pages loaded inside the Phone Wrider simulator frame.
// Adds drag-to-scroll touch emulation on the nearest scrollable container
// (falling back to window). Does nothing anywhere else.
"use strict";
(() => {
  const ancestors = [...(location.ancestorOrigins || [])];
  const inSimulator = ancestors.some((o) => o.startsWith("chrome-extension://"));
  if (!inSimulator || window === window.top) return;

  let startX = 0, startY = 0, lastX = 0, lastY = 0;
  let dragging = false, moved = false;
  let scrollTarget = null;

  function isInteractive(el) {
    if (!el || el.nodeType !== 1) return false;
    return Boolean(el.closest("input, textarea, select, option, [contenteditable='true'], [contenteditable='']"));
  }

  function findScrollable(el) {
    let cur = el && el.nodeType === 1 ? el : el && el.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const style = getComputedStyle(cur);
      const oy = style.overflowY;
      const ox = style.overflowX;
      const canY = (oy === "auto" || oy === "scroll" || oy === "overlay") && cur.scrollHeight > cur.clientHeight + 1;
      const canX = (ox === "auto" || ox === "scroll" || ox === "overlay") && cur.scrollWidth > cur.clientWidth + 1;
      if (canY || canX) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    if (isInteractive(e.target)) return;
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
        const prevTop = scrollTarget.scrollTop;
        const prevLeft = scrollTarget.scrollLeft;
        scrollTarget.scrollBy(dx, dy);
        // If inner container hit its scroll bound, continue scrolling window.
        if (scrollTarget.scrollTop === prevTop && scrollTarget.scrollLeft === prevLeft) {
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
      // Swallow the click that ends a drag-scroll.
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
