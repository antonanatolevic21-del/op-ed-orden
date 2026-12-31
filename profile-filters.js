(() => {
  if (window.__OC_PROFILE_FILTERS_READY__) return;

  function fieldFor(id, root) {
    return root.querySelector(`#${id}`)?.closest('.oc-field') || null;
  }

  function initProfileFilters() {
    if (window.__OC_PROFILE_FILTERS_READY__) return;
    const bar = document.querySelector('#oc-profile-panel .oc-profile-filterbar');
    const grid = bar?.querySelector(':scope > .oc-filtergrid');
    if (!bar || !grid) return;

    const missing = grid.querySelector('#oc-p-missing');
    if (missing) {
      missing.checked = false;
      missing.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const mainIds = ['oc-p-search', 'oc-p-type', 'oc-p-score-cmp', 'oc-p-from-year', 'oc-p-to-year'];
    const advancedIds = ['oc-p-studio', 'oc-p-director', 'oc-p-performer', 'oc-p-franchise'];
    const mainFields = mainIds.map(id => fieldFor(id, grid)).filter((field, index, rows) => field && rows.indexOf(field) === index);
    const advancedFields = advancedIds.map(id => fieldFor(id, grid)).filter(Boolean);
    const reset = grid.querySelector('#oc-p-reset-filters');
    if (!mainFields.length || !advancedFields.length || !reset) return;

    const main = document.createElement('div');
    main.className = 'oc-profile-filter-main';
    mainFields.forEach(field => main.append(field));
    const copy = grid.querySelector('#oc-p-copy-catalog-filters');
    if (copy) {
      copy.title=copy.textContent;
      copy.textContent='Из каталога';
      main.append(copy);
    }
    reset.title=reset.textContent;
    reset.textContent='Сбросить';
    main.append(reset);

    const divider = document.createElement('div');
    divider.className = 'oc-profile-filter-divider';
    divider.innerHTML = '<span>Расширенные фильтры</span>';

    const advanced = document.createElement('div');
    advanced.className = 'oc-profile-filter-advanced';
    advancedFields.forEach(field => advanced.append(field));

    grid.replaceWith(main, divider, advanced);
    // The global filters bootstrap stops polling before a lazily opened profile mounts.
    if (window.__OC_ADVANCED_FILTERS_READY__) {
      divider.dataset.advancedMounted='1';
      divider.classList.add('oc-advanced-toggle-wrap');
      divider.innerHTML='<button class="oc-advanced-toggle" type="button"><span>Расширенные фильтры</span><span class="oc-advanced-toggle-arrow">⌄</span></button>';
      const toggle=divider.firstElementChild, key='oc-advanced-filters-open-v1';
      const hasSelection=()=>advanced.querySelector('select[multiple] option:checked:not([value=""])');
      const read=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}};
      const setExpanded=open=>{
        toggle.setAttribute('aria-expanded',String(Boolean(open)));
        advanced.classList.toggle('oc-advanced-collapsed',!open);
      };
      setExpanded(read().profile || hasSelection());
      toggle.onclick=()=>{
        const profile=toggle.getAttribute('aria-expanded')!=='true';
        setExpanded(profile);
        try{localStorage.setItem(key,JSON.stringify({...read(),profile}));}catch{}
      };
      advanced.addEventListener('change',()=>{if(hasSelection())setExpanded(true);});
    }
    bar.classList.add('oc-profile-filterbar-polished');
    window.__OC_PROFILE_FILTERS_READY__ = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initProfileFilters, { once: true });
  else initProfileFilters();
})();
