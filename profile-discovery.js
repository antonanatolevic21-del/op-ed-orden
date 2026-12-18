(() => {
  if (window.__OC_PROFILE_DISCOVERY_READY__) return;
  window.__OC_PROFILE_DISCOVERY_READY__ = true;

  function profileRatingState(panel) {
    const ready = panel?.dataset.profileRatingsReady === 'true';
    const count = Number(panel?.dataset.profileRatingCount || 0);
    return { ready, hasRatings: Number.isFinite(count) && count > 0 };
  }

  function syncEmptyCallToAction() {
    const panel = document.querySelector('#oc-profile-panel');
    if (!panel || panel.classList.contains('hidden')) return;
    let callout = panel.querySelector('.oc-profile-empty-cta');
    const ratingState = profileRatingState(panel);
    if (panel.dataset.profileView !== 'overview' || !ratingState.ready || ratingState.hasRatings) {
      callout?.remove();
      return;
    }
    if (callout) return;
    callout = document.createElement('div');
    callout.className = 'oc-profile-empty-cta';
    callout.innerHTML = '<span>В этом профиле пока нет оценок.</span><button type="button" class="oc-secondary-btn" data-profile-start="chart">Открыть каталог</button><button type="button" class="oc-secondary-btn" data-profile-start="season">Выбрать сезон</button>';
    const anchor = panel.querySelector('#oc-profile-overview');
    anchor?.insertAdjacentElement('afterend', callout);
  }

  function sync() {
    window.setTimeout(syncEmptyCallToAction, 30);
  }

  document.addEventListener('change', event => {
    if (event.target?.id === 'oc-profile-user') sync();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-profile-start]');
    if (!button) return;
    document.querySelector(`.oc-tab-btn[data-tab="${button.dataset.profileStart}"]`)?.click();
  });
  window.addEventListener('oped-account-restored', sync);
  window.addEventListener('oped:route-ready', event => {
    if (event?.detail?.tab === 'profile') sync();
  });

  const init = () => {
    const panel = document.querySelector('#oc-profile-panel');
    if (!panel) return;
    new MutationObserver(() => {
      if (!panel.classList.contains('hidden')) window.requestAnimationFrame(sync);
    }).observe(panel, { childList: true, subtree: true });
    sync();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
