(() => {
  const page = document.querySelector('.oc-site-background');
  if (!page) return;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;

  function updateBackground() {
    frame = 0;
    page.style.setProperty('--site-background-offset', `${-Math.max(0, window.scrollY) * 0.32}px`);
  }

  function scheduleUpdate() {
    if (!frame) frame = requestAnimationFrame(updateBackground);
  }

  function syncMotionPreference() {
    if (reducedMotion.matches) {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('pageshow', scheduleUpdate);
      cancelAnimationFrame(frame);
      frame = 0;
      page.style.removeProperty('--site-background-offset');
    } else {
      window.addEventListener('scroll', scheduleUpdate, { passive: true });
      window.addEventListener('pageshow', scheduleUpdate);
      scheduleUpdate();
    }
  }

  reducedMotion.addEventListener('change', syncMotionPreference);
  syncMotionPreference();
})();
