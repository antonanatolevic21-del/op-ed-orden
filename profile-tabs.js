(() => {
  if (window.__OC_PROFILE_TABS_READY__) return;

  const VIEWS = new Set(['overview', 'top100', 'ratings', 'rerate', 'statistics', 'comparison', 'daily', 'events']);
  const STORAGE_KEY = 'oc-profile-subtab';
  let currentView = 'overview';

  function panel() {
    return document.querySelector('#oc-profile-panel');
  }

  function setVisible(selector, visible) {
    panel()?.querySelectorAll(selector).forEach(element => {
      element.classList.toggle('oc-profile-section-hidden', !visible);
    });
  }

  function ensureTabs() {
    const root = panel();
    if (!root) return;
    const tabs = root.querySelector('.oc-profile-subtabs');
    if (!tabs || tabs.dataset.bound) return;
    tabs.dataset.bound = 'true';

    root.addEventListener('click', event => {
      const button = event.target.closest('[data-profile-jump]');
      if (button) setView(button.dataset.profileJump, true);
    });

    tabs.addEventListener('click', event => {
      const button = event.target.closest('[data-profile-view]');
      if (button) setView(button.dataset.profileView, true);
    });

    tabs.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const buttons = [...tabs.querySelectorAll('[data-profile-view]')].filter(button => !['comparison', 'events'].includes(button.dataset.profileView));
      const activeIndex = buttons.findIndex(button => button.classList.contains('active'));
      if (activeIndex < 0) return;
      event.preventDefault();
      const offset = event.key === 'ArrowRight' ? 1 : -1;
      const next = buttons[(activeIndex + offset + buttons.length) % buttons.length];
      setView(next.dataset.profileView, true);
      next.focus();
    });
  }

  function syncManualOwnershipControls() {
    const root = panel();
    if (!root) return;
    const editButton = root.querySelector('#oc-manual-edit-btn');
    const saveButton = root.querySelector('#oc-manual-save-btn');
    if (!editButton && !saveButton) return;

    const ownProfile = Boolean(editButton && !editButton.disabled);
    if (editButton) editButton.style.display = ownProfile ? '' : 'none';
    if (saveButton) saveButton.style.display = ownProfile ? '' : 'none';
  }

  function scheduleManualOwnershipSync() {
    requestAnimationFrame(syncManualOwnershipControls);
  }

  function ensureDailyPlaceholder() {
    const root = panel();
    const daily = root?.querySelector('#oc-daily-panel');
    if (!root || !daily) return null;
    let placeholder = root.querySelector('.oc-profile-daily-placeholder');
    if (!placeholder) {
      placeholder = document.createElement('div');
      placeholder.className = 'oc-profile-daily-placeholder oc-empty';
      placeholder.textContent = 'Настройки ежедневной оценки появятся здесь для выбранного профиля.';
      daily.insertAdjacentElement('afterend', placeholder);
    }
    return placeholder;
  }

  function ensureComparisonPanel() {
    const root = panel();
    if (!root) return null;
    let comparison = root.querySelector('#oc-profile-taste-comparison');
    if (!comparison) {
      comparison = document.createElement('section');
      comparison.id = 'oc-profile-taste-comparison';
      comparison.className = 'oc-profile-taste-comparison oc-profile-section-hidden';
      comparison.innerHTML = '<div class="oc-empty">Загружаю сравнение вкусов…</div>';
      root.append(comparison);
    }
    return comparison;
  }

  function syncDailyPlaceholder() {
    const root = panel();
    const daily = root?.querySelector('#oc-daily-panel');
    const placeholder = ensureDailyPlaceholder();
    if (!daily || !placeholder) return;
    placeholder.hidden = currentView !== 'daily' || !daily.classList.contains('hidden');
  }

  function setView(view, persist = false) {
    currentView = VIEWS.has(view) ? view : 'overview';
    const root = panel();
    if (!root) return;
    ensureTabs();

    root.dataset.profileView = currentView;
    root.querySelectorAll('.oc-profile-subtabs [data-profile-view]').forEach(button => {
      const activeView = { comparison: 'statistics', events: 'daily' }[currentView] || currentView;
      const active = button.dataset.profileView === activeView;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });

    root.querySelectorAll('[data-profile-jump]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.profileJump === currentView));
    });
    setVisible('#oc-profile-overview', currentView === 'overview');
    setVisible('#oc-profile-stats', currentView === 'statistics');
    setVisible('#oc-profile-stats-nav', ['statistics', 'comparison'].includes(currentView));
    setVisible('#oc-profile-daily-nav', ['daily', 'events'].includes(currentView));
    setVisible('.oc-profile-filter-disclosure', currentView === 'ratings');
    setVisible('.oc-topmode-toggle,.oc-topmode-hint,.oc-manual-actions,.oc-profile-columns,.oc-top100-workspace', currentView === 'top100');
    setVisible('.oc-allratings', currentView === 'ratings');
    setVisible('#oc-profile-rerate', currentView === 'rerate');
    setVisible('#oc-profile-taste-comparison', currentView === 'comparison');
    setVisible('#oc-profile-top-duel', currentView === 'top100');
    setVisible('#oc-daily-panel', currentView === 'daily');
    setVisible('#oc-my-events-panel', currentView === 'events');
    setVisible('.oc-profile-filterbar', currentView === 'top100' || currentView === 'ratings');
    syncDailyPlaceholder();
    scheduleManualOwnershipSync();
    if (currentView === 'comparison') {
      ensureComparisonPanel();
      window.dispatchEvent(new CustomEvent('oped:profile-comparison-open'));
    }
    if (currentView === 'top100') {
      window.dispatchEvent(new CustomEvent('oped:profile-top-open'));
    }

    if (persist) {
      try { sessionStorage.setItem(STORAGE_KEY, currentView); } catch (_) {}
      syncViewUrl(currentView);
    }
  }

  function initialView() {
    try {
      const url = new URL(window.location.href);
      const section = url.searchParams.get('section');
      if (url.searchParams.get('view') === 'profile' && VIEWS.has(section)) return section;
    } catch (_) {}
    try { const saved = sessionStorage.getItem(STORAGE_KEY); if (VIEWS.has(saved)) return saved; } catch (_) {}
    return 'overview';
  }

  function syncViewUrl(view) {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('view') !== 'profile') return;
      if (url.searchParams.get('section') === view) return;
      url.searchParams.set('section', view);
      window.history.replaceState(window.history.state, '', url.href);
    } catch (_) {}
  }

  function initProfileTabs() {
    if (window.__OC_PROFILE_TABS_READY__) return;
    const root = panel();
    if (!root) return;

    ensureTabs();
    ensureComparisonPanel();
    const saved = initialView();
    syncViewUrl(saved);
    setView(saved, false);
    new MutationObserver(() => {
      const view = root.dataset.profileView;
      if (VIEWS.has(view) && view !== currentView) setView(view, false);
    }).observe(root, { attributes: true, attributeFilter: ['data-profile-view'] });

    const editButton = root.querySelector('#oc-manual-edit-btn');
    if (editButton) {
      new MutationObserver(scheduleManualOwnershipSync).observe(editButton, {
        attributes: true,
        attributeFilter: ['disabled']
      });
    }
    root.querySelector('#oc-profile-user')?.addEventListener('change', () => window.setTimeout(syncManualOwnershipControls, 0));
    document.querySelector('#oc-myname')?.addEventListener('change', () => window.setTimeout(syncManualOwnershipControls, 0));
    document.querySelector('#oc-myname')?.addEventListener('input', () => window.setTimeout(syncManualOwnershipControls, 0));
    scheduleManualOwnershipSync();

    const daily = root.querySelector('#oc-daily-panel');
    if (daily) {
      new MutationObserver(() => syncDailyPlaceholder()).observe(daily, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
        subtree: true
      });
    }

    document.querySelector('#oc-daily-bell')?.addEventListener('click', () => {
      window.setTimeout(() => {
        if (!root.classList.contains('hidden')) setView('daily', true);
      }, 0);
    });

    window.__OC_PROFILE_TABS_READY__ = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initProfileTabs, { once: true });
  else initProfileTabs();
})();
