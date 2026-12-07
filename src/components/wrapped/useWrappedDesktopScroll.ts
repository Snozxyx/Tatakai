import { useEffect, type RefObject } from "react";

/** Keep wheel travel deliberate in the recap without changing touch or keys. */
export function useWrappedDesktopScroll(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const desktop = window.matchMedia("(min-width: 901px) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let target = window.scrollY, frame = 0, last = 0, expected = window.scrollY;
    const stop = () => { cancelAnimationFrame(frame); frame = 0; last = 0; target = window.scrollY; };
    const animate = (now: number) => {
      if (Math.abs(window.scrollY - expected) > 3) { stop(); return; }
      const elapsed = last ? Math.min(now - last, 48) : 16;
      last = now;
      const current = window.scrollY;
      const next = current + (target - current) * (1 - Math.exp(-elapsed / 85));
      window.scrollTo({ top: Math.abs(target - next) < 1 ? target : next, behavior: "instant" });
      expected = window.scrollY;
      if (Math.abs(target - expected) > 1) frame = requestAnimationFrame(animate);
      else { frame = 0; last = 0; }
    };
    const wheel = (event: WheelEvent) => {
      if (!desktop.matches || event.ctrlKey || event.metaKey || !event.cancelable ||
        Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const node = event.target instanceof Element ? event.target : null;
      if (node?.closest("dialog, input, textarea, select, [contenteditable='true']")) return;
      // Let menus and any independently scrollable control keep native scrolling.
      for (let parent = node; parent && parent !== element; parent = parent.parentElement) {
        if (parent.scrollHeight > parent.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(parent).overflowY)) return;
      }
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1);
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (!frame) { target = window.scrollY; expected = window.scrollY; }
      if ((target <= 0 && delta < 0) || (target >= max && delta > 0)) return;
      event.preventDefault();
      target = Math.max(0, Math.min(max, target + delta * 0.45));
      if (!frame) frame = requestAnimationFrame(animate);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", stop);
    window.addEventListener("pointerdown", stop);
    desktop.addEventListener("change", stop);
    return () => {
      stop();
      element.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", stop);
      window.removeEventListener("pointerdown", stop);
      desktop.removeEventListener("change", stop);
    };
  }, [root]);
}
