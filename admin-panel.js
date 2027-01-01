(() => {
  const frame = document.querySelector('#oc-admin-workspace');
  const status = document.querySelector('#oc-admin-shell-status');
  const authGate = document.querySelector('#oc-admin-auth-gate');
  const shell = document.querySelector('.oc-admin-shell');
  const catalog = document.querySelector('[data-admin-view="workspace"]');
  let accessObserver = null;
  let accessTimer = 0;

  function frameParts() {
    try {
      return { win: frame.contentWindow, doc: frame.contentDocument };
    } catch (_) {
      return { win: null, doc: null };
    }
  }

  function isAdmin() {
    const { doc } = frameParts();
    const badge = doc?.querySelector('#oc-access-badge');
    return Boolean(
      badge &&
      badge.classList.contains('admin') &&
      String(badge.textContent || '').trim().toLocaleLowerCase('ru') === 'админ'
    );
  }

  function setStatus(message, state = '') {
    status.textContent = message;
    status.classList.toggle('is-admin', state === 'admin');
    status.classList.toggle('is-error', state === 'error');
  }

  function syncAuthGate(admin) {
    document.body.classList.toggle('oc-admin-auth-pending', !admin);
    document.body.classList.toggle('oc-admin-authorized', admin);
    if (authGate) authGate.hidden = admin;
    if (shell) shell.setAttribute('aria-hidden', String(!admin));
  }

  function syncAccess() {
    const admin = isAdmin();
    syncAuthGate(admin);
    setStatus(
      admin ? 'Админский доступ подтверждён' : 'Войдите под админским аккаунтом в рабочей области',
      admin ? 'admin' : ''
    );
  }

  function ensureCatalogWorkspace(doc) {
    if (!doc) return;
    doc.documentElement.classList.add('oc-admin-catalog-route');
    if (doc.querySelector('#oc-admin-catalog-route-style')) return;
    const style = doc.createElement('style');
    style.id = 'oc-admin-catalog-route-style';
    style.textContent = `
      html.oc-admin-catalog-route .oc-tabs,
      html.oc-admin-catalog-route .oc-header,
      html.oc-admin-catalog-route .oc-topbar,
      html.oc-admin-catalog-route .oc-topbar-mobile-ratings-menu,
      html.oc-admin-catalog-route #oc-profile-panel,
      html.oc-admin-catalog-route #oc-top100-panel,
      html.oc-admin-catalog-route #oc-season-panel,
      html.oc-admin-catalog-route #oc-tier-panel,
      html.oc-admin-catalog-route #oc-stats-panel,
      html.oc-admin-catalog-route [data-welcome-action="profile"],
      html.oc-admin-catalog-route [data-welcome-action="season"],
      html.oc-admin-catalog-route #oc-quality-center-btn,
      html.oc-admin-catalog-route .oc-admin-panel-link {
        display: none !important;
      }
    `;
    doc.head.append(style);
  }

  function showCatalogPage() {
    const { doc } = frameParts();
    ensureCatalogWorkspace(doc);
    const mainPanel = doc?.querySelector('#oc-main-panel');
    if (mainPanel?.classList.contains('hidden')) {
      doc.querySelector('.oc-tab-btn[data-tab="chart"]')?.click();
    }
  }

  function observeAccess() {
    accessObserver?.disconnect();
    window.clearInterval(accessTimer);
    const { doc } = frameParts();
    const badge = doc?.querySelector('#oc-access-badge');
    if (badge) {
      accessObserver = new MutationObserver(syncAccess);
      accessObserver.observe(badge, {
        attributes: true,
        childList: true,
        characterData: true,
        subtree: true,
        attributeFilter: ['class']
      });
    }
    accessTimer = window.setInterval(syncAccess, 1000);
    syncAccess();
  }

  catalog.addEventListener('click', showCatalogPage);
  function handleFrameLoad() {
    showCatalogPage();
    observeAccess();
  }
  frame.addEventListener('load', handleFrameLoad);
  if (frame.contentDocument?.readyState === 'complete') handleFrameLoad();
})();
