/**
 * Responsive viewport & DPR manager with Mobile visualViewport support.
 */

export function getViewportMetrics() {
  const vv = globalThis.visualViewport;
  const width = Math.max(320, Math.round(vv ? vv.width : window.innerWidth));
  const height = Math.max(320, Math.round(vv ? vv.height : window.innerHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  return { width, height, dpr };
}

export function bindViewportResize(onResize) {
  let rafId = 0;
  const schedule = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      onResize(getViewportMetrics());
    });
  };

  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener("orientationchange", schedule, { passive: true });
  globalThis.visualViewport?.addEventListener("resize", schedule, { passive: true });

  onResize(getViewportMetrics());

  return () => {
    window.removeEventListener("resize", schedule);
    window.removeEventListener("orientationchange", schedule);
    globalThis.visualViewport?.removeEventListener("resize", schedule);
    if (rafId) cancelAnimationFrame(rafId);
  };
}
