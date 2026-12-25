(() => {
  if (window.__OC_RATING_WORKBENCH_READY__) return;
  window.__OC_RATING_WORKBENCH_READY__ = true;

  const SEASONS = ['winter', 'spring', 'summer', 'fall'];
  const SEASON_LABELS = { winter: 'Зима', spring: 'Весна', summer: 'Лето', fall: 'Осень' };
  const CRITERIA_DRAFT_PREFIX = 'oc-detailed-rating-draft-v1:';
  let renderTimer = 0;
  let renderPendingAfterEdit = false;
  let queueMap = new Map();
  let coverageLoading = false;
  let coverageError = '';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const bridge = () => window.OC_APP_BRIDGE;
  const snapshot = () => bridge()?.snapshot?.() || window.OC_APP_DATA || {};
  const currentName = () => {
    const fromSnapshot = snapshot().currentUser?.nickname;
    const fromInput = document.querySelector('#oc-myname')?.value;
    let fromStorage = '';
    try { fromStorage = localStorage.getItem('op-ed-primary-account-name') || localStorage.getItem('my-display-name') || ''; } catch (_) {}
    return String(fromSnapshot || fromInput || fromStorage || '').trim();
  };
  const viewedName = () => String(document.querySelector('#oc-profile-user')?.value || currentName()).trim();
  const sameUser = (left, right) => String(left || '').trim().toLowerCase().replace(/ё/g, 'е') === String(right || '').trim().toLowerCase().replace(/ё/g, 'е');

  function criteriaDraftKey(name = currentName()) {
    const normalized = String(name || '').trim().toLowerCase().replace(/ё/g, 'е');
    return normalized ? `${CRITERIA_DRAFT_PREFIX}${encodeURIComponent(normalized)}` : '';
  }

  function readCriteriaDraft(name = currentName()) {
    const key = criteriaDraftKey(name);
    if (!key) return null;
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || 'null');
      if (!parsed || typeof parsed !== 'object' || !parsed.settings || typeof parsed.settings !== 'object') return null;
      return parsed;
    } catch (_) { return null; }
  }

  function clearCriteriaDraft(name = currentName()) {
    const key = criteriaDraftKey(name);
    if (!key) return;
    try { localStorage.removeItem(key); } catch (_) {}
  }

  function normalizeConditionalModifiers(value) {
    return (Array.isArray(value) ? value : []).slice(0, 16).map(rule => ({
      criterionId: String(rule?.criterionId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48),
      from: rule?.from, to: rule?.to, min: rule?.min, max: rule?.max
    })).filter(rule => rule.criterionId && ['from', 'to', 'min', 'max'].every(key =>
      rule[key] !== null && String(rule[key]).trim() !== '' && Number.isFinite(Number(rule[key]))
    )).map(rule => ({ ...rule, from: Number(rule.from), to: Number(rule.to), min: Number(rule.min), max: Number(rule.max) }))
      .filter(rule => rule.from >= 0 && rule.from <= rule.to && rule.min <= rule.max);
  }

  function editableConditionalModifiers(value) {
    return (Array.isArray(value) ? value : []).slice(0, 16).filter(rule => rule && typeof rule === 'object').map(rule => ({
      criterionId: String(rule.criterionId || ''), from: rule.from ?? '', to: rule.to ?? '', min: rule.min ?? '', max: rule.max ?? ''
    }));
  }

  function normalizeRatingFields(value) {
    const source = Array.isArray(value) ? value : [];
    const used = new Set();
    return source.slice(0, 8).map((row, index) => {
      const item = row && typeof row === 'object' ? row : {};
      const label = String(item.label || item.name || '').trim().slice(0, 48);
      let id = String(item.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
      if (!id) id = `field-${index + 1}`;
      while (used.has(id)) id = `${id}-${index + 1}`;
      used.add(id);
      const weight = Math.max(0, Math.min(100, Number(item.weight ?? 50) || 0));
      const mode = item.mode === 'modifier' ? 'modifier' : 'weight';
      const modifierRules = String(item.modifierRules || item.rules || '').trim().slice(0, 240);
      return { id, label, weight, mode, modifierRules, conditionalModifiers: editableConditionalModifiers(item.conditionalModifiers) };
    }).filter(row => row.label);
  }

  function normalizeTypeSettings(profile, type) {
    const stored = profile?.detailedRatingByType?.[type];
    const source = stored && typeof stored === 'object' ? stored : null;
    const oldType = profile?.ratingCriteria?.[type];
    return {
      enabled: source ? Boolean(source.enabled) : Boolean(profile?.detailedRatingEnabled),
      songLabel: String(source?.songLabel || profile?.songScoreLabel || 'Песня').trim().slice(0, 48) || 'Песня',
      visualLabel: String(source?.visualLabel || profile?.visualScoreLabel || 'Визуал').trim().slice(0, 48) || 'Визуал',
      songWeight: Math.max(0, Math.min(100, Number(source?.songWeight ?? oldType?.songWeight ?? profile?.songScoreWeight ?? 50) || 0)),
      visualWeight: Math.max(0, Math.min(100, Number(source?.visualWeight ?? oldType?.visualWeight ?? profile?.visualScoreWeight ?? 50) || 0)),
      songMode: source?.songMode === 'modifier' ? 'modifier' : 'weight',
      visualMode: source?.visualMode === 'modifier' ? 'modifier' : 'weight',
      songModifierRules: String(source?.songModifierRules || '').trim().slice(0, 240),
      visualModifierRules: String(source?.visualModifierRules || '').trim().slice(0, 240),
      songConditionalModifiers: editableConditionalModifiers(source?.songConditionalModifiers),
      visualConditionalModifiers: editableConditionalModifiers(source?.visualConditionalModifiers),
      fields: normalizeRatingFields(source?.fields ?? profile?.ratingFields)
    };
  }

  function profileFor(name) {
    return bridge()?.profileData?.(name) || null;
  }

  function ensureRoot() {
    const stats = document.querySelector('#oc-profile-stats');
    if (!stats) return null;
    let root = document.querySelector('#oc-rating-workbench');
    if (!root) {
      root = document.createElement('section');
      root.id = 'oc-rating-workbench';
      root.className = 'oc-rating-workbench';
      stats.insertAdjacentElement('afterend', root);
    }
    return root;
  }

  function conditionalRuleRow(rule = {}) {
    return `<div class="oc-conditional-rule" data-conditional-rule data-selected-criterion="${esc(rule.criterionId || '')}">
      <label>Если оценка критерия<select data-conditional-criterion aria-label="Критерий для условия"></select></label>
      <label>От<input type="number" min="0" step="any" value="${esc(rule.from ?? 7)}" data-conditional-from></label>
      <label>До включительно<input type="number" min="0" step="any" value="${esc(rule.to ?? 9)}" data-conditional-to></label>
      <label>Влияние от<input type="number" step="any" value="${esc(rule.min ?? -1)}" data-conditional-min></label>
      <label>Влияние до<input type="number" step="any" value="${esc(rule.max ?? 1)}" data-conditional-max></label>
      <button type="button" data-conditional-remove aria-label="Удалить условие">×</button>
    </div>`;
  }

  function conditionalMarkup(rules, mode) {
    return `<div class="oc-conditional-modifiers" data-conditional-modifiers ${mode === 'modifier' ? '' : 'hidden'}>
      <b>Влияние зависит от другого критерия</b>
      <div data-conditional-list>${editableConditionalModifiers(rules).map(conditionalRuleRow).join('')}</div>
      <button type="button" class="oc-secondary-btn" data-conditional-add>+ Добавить диапазон</button>
      <small>Диапазоны включают границы. При пересечении действует первое условие. Влияние меняется равномерно от минимума при оценке этого модификатора 0 до максимума при верхней границе твоей шкалы. Одинаковые пределы задают постоянную поправку. Если условие не подошло или другой критерий пуст, действуют обычные правила выше; без них влияние равно 0.</small>
    </div>`;
  }

  function refreshConditionalCriteria(panel) {
    if (!panel) return;
    const choices = [
      { id: 'song', label: panel.querySelector('[data-type-song-label]')?.value || 'Песня' },
      { id: 'visual', label: panel.querySelector('[data-type-visual-label]')?.value || 'Визуал' },
      ...[...panel.querySelectorAll('[data-rating-field-row]')].map(row => ({ id: row.dataset.fieldId, label: row.querySelector('[data-rating-field-label]')?.value || 'Без названия' }))
    ];
    panel.querySelectorAll('[data-conditional-rule]').forEach(row => {
      const select = row.querySelector('[data-conditional-criterion]');
      const selected = select.value || row.dataset.selectedCriterion;
      const ownId = row.closest('[data-criterion-config]')?.dataset.criterionId;
      const available = choices.filter(choice => choice.id !== ownId);
      const missing = selected && !available.some(choice => choice.id === selected);
      select.innerHTML = '<option value="">Выбери критерий</option>' + (missing ? `<option value="${esc(selected)}">Критерий удалён — выбери другой</option>` : '') + available.map(choice => `<option value="${esc(choice.id)}">${esc(choice.label)}</option>`).join('');
      select.value = selected || '';
    });
  }

  function collectConditionalModifiers(config) {
    return [...(config?.querySelectorAll('[data-conditional-rule]') || [])].slice(0, 16).map(row => ({
      criterionId: row.querySelector('[data-conditional-criterion]')?.value || '',
      ...Object.fromEntries(['from', 'to', 'min', 'max'].map(key => [key, row.querySelector(`[data-conditional-${key}]`)?.value ?? '']))
    }));
  }

  function ratingFieldRow(type, field = {}) {
    const id = String(field.id || `${type.toLowerCase()}-field-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    const weight = Math.max(0, Math.min(100, Number(field.weight ?? 50) || 0));
    const mode = field.mode === 'modifier' ? 'modifier' : 'weight';
    const modifierRules = String(field.modifierRules || '').trim().slice(0, 240);
    return `<div class="oc-custom-field-row" data-rating-field-row data-field-id="${esc(id)}" data-criterion-id="${esc(id)}" data-criterion-config>
      <input type="text" maxlength="48" value="${esc(field.label || '')}" data-rating-field-label placeholder="Например: Личное впечатление">
      <label class="oc-rating-mode-field"><span>Расчёт</span><select data-rating-field-mode data-criterion-mode><option value="weight" ${mode === 'weight' ? 'selected' : ''}>Вес</option><option value="modifier" ${mode === 'modifier' ? 'selected' : ''}>Модификатор</option></select></label>
      <label class="oc-rating-weight-field" data-criterion-weight ${mode === 'modifier' ? 'hidden' : ''}><span>Вес</span><input type="number" min="0" max="100" step="5" value="${weight}" data-rating-field-weight></label>
      <label class="oc-rating-modifier-field" data-criterion-modifier ${mode === 'modifier' ? '' : 'hidden'}><span>Обычные правила (если условие не подошло)</span><input type="text" maxlength="240" value="${esc(modifierRules)}" data-rating-field-modifier placeholder="1-3: -1; 9-10: +1"></label>
      <button type="button" data-rating-field-remove aria-label="Удалить поле">×</button>
      ${conditionalMarkup(field.conditionalModifiers, mode)}
    </div>`;
  }

  function criteriaMarkup(profile, own) {
    if (!own) return '';
    const draft = readCriteriaDraft();
    const sourceProfile = draft ? { ...profile, detailedRatingByType: draft.settings } : profile;
    const panel = type => {
      const settings = normalizeTypeSettings(sourceProfile, type);
      const rows = settings.fields.map(field => ratingFieldRow(type, field)).join('');
      const title = type === 'OP' ? 'Опенинги' : 'Эндинги';
      return `<fieldset class="oc-criteria-card ${type.toLowerCase()}" data-rating-type-panel="${type}">
        <legend>${title}</legend>
        <label class="oc-detailed-rating-switch"><input type="checkbox" data-type-detailed-enabled ${settings.enabled ? 'checked' : ''}><span><b>Включить детальную оценку ${type}</b><small>Настройка действует только для ${type}</small></span></label>
        <div class="oc-base-rating-fields">
          <div class="oc-base-rating-field" data-criterion-config data-criterion-id="song"><label>Первый базовый критерий<input type="text" maxlength="48" value="${esc(settings.songLabel)}" data-type-song-label></label><label class="oc-rating-mode-field"><span>Расчёт</span><select data-type-song-mode data-criterion-mode><option value="weight" ${settings.songMode === 'weight' ? 'selected' : ''}>Вес</option><option value="modifier" ${settings.songMode === 'modifier' ? 'selected' : ''}>Модификатор</option></select></label><label class="oc-rating-weight-field" data-criterion-weight ${settings.songMode === 'modifier' ? 'hidden' : ''}><span>Вес</span><input type="number" min="0" max="100" step="5" value="${settings.songWeight}" data-type-song-weight></label><label class="oc-rating-modifier-field" data-criterion-modifier ${settings.songMode === 'modifier' ? '' : 'hidden'}><span>Обычные правила (если условие не подошло)</span><input type="text" maxlength="240" value="${esc(settings.songModifierRules)}" data-type-song-modifier placeholder="1-3: -1; 9-10: +1"></label>${conditionalMarkup(settings.songConditionalModifiers, settings.songMode)}</div>
          <div class="oc-base-rating-field" data-criterion-config data-criterion-id="visual"><label>Второй базовый критерий<input type="text" maxlength="48" value="${esc(settings.visualLabel)}" data-type-visual-label></label><label class="oc-rating-mode-field"><span>Расчёт</span><select data-type-visual-mode data-criterion-mode><option value="weight" ${settings.visualMode === 'weight' ? 'selected' : ''}>Вес</option><option value="modifier" ${settings.visualMode === 'modifier' ? 'selected' : ''}>Модификатор</option></select></label><label class="oc-rating-weight-field" data-criterion-weight ${settings.visualMode === 'modifier' ? 'hidden' : ''}><span>Вес</span><input type="number" min="0" max="100" step="5" value="${settings.visualWeight}" data-type-visual-weight></label><label class="oc-rating-modifier-field" data-criterion-modifier ${settings.visualMode === 'modifier' ? '' : 'hidden'}><span>Обычные правила (если условие не подошло)</span><input type="text" maxlength="240" value="${esc(settings.visualModifierRules)}" data-type-visual-modifier placeholder="1-3: -1; 9-10: +1"></label>${conditionalMarkup(settings.visualConditionalModifiers, settings.visualMode)}</div>
        </div>
        <div class="oc-custom-fields-head"><b>Собственные критерии</b><span>до восьми</span></div>
        <div class="oc-custom-fields-list" data-rating-fields-list>${rows || '<div class="oc-workbench-empty" data-rating-fields-empty>Дополнительных полей пока нет.</div>'}</div>
        <button type="button" class="oc-secondary-btn oc-custom-field-add" data-rating-field-add="${type}">+ Добавить поле для ${type}</button>
      </fieldset>`;
    };
    return `<section class="oc-workbench-block oc-criteria-settings" id="oc-rating-fields-settings">
      <div class="oc-workbench-head"><div><span>личные настройки</span><h3>Детальное оценивание OP и ED</h3><p>Каждый тип включается и настраивается отдельно. Несохранённые изменения остаются в локальном черновике и не пропадают при обновлении профиля.</p></div><div class="oc-criteria-actions"><span class="oc-criteria-draft-state" data-criteria-draft-state ${draft ? '' : 'hidden'}>Черновик сохранён локально</span><button type="button" class="oc-secondary-btn" data-criteria-discard ${draft ? '' : 'hidden'}>Вернуть сохранённое</button><button type="button" class="oc-addbtn" data-criteria-save>Сохранить настройки</button></div></div>
      <div class="oc-rating-weight-hint">«Вес» формирует базовую среднюю: значения не обязаны складываться в 100. «Модификатор» прибавляется к основе по первому подходящему правилу: <b>1-3: -1; 9-10: +1</b>. Также доступны условия <b>&lt;=3</b>, <b>&gt;=9</b> и <b>*</b>.</div>
      <div class="oc-criteria-grid">${panel('OP')}${panel('ED')}</div>
      <div class="oc-criteria-savebar"><span data-criteria-save-status>Изменения хранятся в локальном черновике, пока ты их не сохранишь.</span><button type="button" class="oc-addbtn" data-criteria-save>Сохранить настройки</button></div>
    </section>`;
  }

  function coverageMarkup(entries, user, own) {
    if (!own) return '';
    queueMap = new Map();
    const data = snapshot();
    if (!data.coverageCatalogRequested || !data.coverageCatalogReady) {
      return `<section class="oc-workbench-block oc-coverage-block">
        <div class="oc-workbench-head"><div><span>прогресс каталога</span><h3>Карта покрытия</h3><p>Карта загружается по кнопке и учитывает все песни каталога.</p></div>
        <button type="button" class="oc-addbtn" data-coverage-load ${coverageLoading ? 'disabled' : ''}>${coverageLoading ? 'Загрузка карты…' : 'Загрузить карту покрытия'}</button></div>
        ${coverageError ? `<p role="alert">${esc(coverageError)}</p>` : ''}
      </section>`;
    }
    const rows = new Map();
    queueMap = new Map();
    entries.forEach(entry => {
      const year = Number(entry.year);
      const season = String(entry.season || '');
      const type = entry.type === 'ED' ? 'ED' : 'OP';
      if (!Number.isFinite(year) || !SEASONS.includes(season)) return;
      const key = `${year}|${season}|${type}`;
      if (!rows.has(key)) rows.set(key, { total: 0, rated: 0, ids: [] });
      const row = rows.get(key);
      row.total += 1;
      if (bridge()?.userScore?.(entry.id, user) !== null) row.rated += 1;
      else row.ids.push(String(entry.id));
    });
    const years = [...new Set([...rows.keys()].map(key => Number(key.split('|')[0])))].sort((a, b) => b - a);
    if (!years.length) return '';
    const cell = (year, season) => {
      const parts = ['OP', 'ED'].map(type => {
        const key = `${year}|${season}|${type}`;
        const row = rows.get(key) || { total: 0, rated: 0, ids: [] };
        if (own && row.ids.length) queueMap.set(key, row.ids);
        const done = row.total > 0 && row.rated === row.total;
        return `<button type="button" class="oc-coverage-type ${type.toLowerCase()}${done ? ' done' : ''}" data-coverage-key="${key}" ${own && row.ids.length ? '' : 'disabled'}><b>${type}</b><span>${row.rated}/${row.total}</span></button>`;
      }).join('');
      return `<div class="oc-coverage-cell"><small>${SEASON_LABELS[season]}</small>${parts}</div>`;
    };
    return `<section class="oc-workbench-block oc-coverage-block">
      <div class="oc-workbench-head"><div><span>прогресс каталога</span><h3>Карта покрытия</h3><p>${own ? 'Нажми на незавершённый OP или ED, чтобы продолжить оценку именно этого сезона.' : 'Для чужого профиля карта отображается без запуска оценки.'}</p></div></div>
      <div class="oc-coverage-table">${years.map(year => `<div class="oc-coverage-row"><strong>${year}</strong>${SEASONS.map(season => cell(year, season)).join('')}</div>`).join('')}</div>
    </section>`;
  }

  function rateLaterMarkup(entries, profile, own) {
    if (!own) return '';
    const ids = Array.from(new Set((profile?.rateLaterIds || []).map(String)));
    const map = new Map(entries.map(entry => [String(entry.id), entry]));
    const rows = ids.map(id => map.get(id)).filter(Boolean).filter(entry => bridge()?.userScore?.(entry.id, currentName()) === null);
    const list = rows.length ? rows.slice(0, 40).map(entry => `<div class="oc-later-row"><button type="button" data-later-open="${esc(entry.id)}"><b>${esc(entry.type)}</b><span>${esc(entry.title)}</span><small>${esc(entry.year || '—')} · ${esc(SEASON_LABELS[entry.season] || entry.season || '—')}</small></button><button type="button" class="oc-later-remove" data-rate-later-toggle="${esc(entry.id)}" aria-label="Убрать из очереди">×</button></div>`).join('') : '<div class="oc-workbench-empty">Очередь пока пуста. Добавить трек можно с любой карточки каталога.</div>';
    return `<section class="oc-workbench-block oc-later-block">
      <div class="oc-workbench-head"><div><span>личная очередь</span><h3>Оценить позже · ${rows.length}</h3><p>Сюда попадают только ещё не оценённые тобой треки.</p></div>${rows.length ? '<button type="button" class="oc-addbtn" data-later-start>Начать оценку</button>' : ''}</div>
      <div class="oc-later-list">${list}</div>
    </section>`;
  }

  function render(options = {}) {
    if (!options.force && document.activeElement?.closest?.('#oc-rating-fields-settings')) {
      renderPendingAfterEdit = true;
      return;
    }
    const root = ensureRoot();
    if (!root) return;
    const data = snapshot();
    const entries = Array.isArray(data.entries) ? data.entries : [];
    const user = viewedName();
    const own = Boolean(user && currentName() && sameUser(user, currentName()));
    const profile = profileFor(user) || {};
    root.innerHTML = `${rateLaterMarkup(entries, profile, own)}${criteriaMarkup(profile, own)}${coverageMarkup(entries, user, own)}`;
    root.querySelectorAll('[data-rating-type-panel]').forEach(refreshConditionalCriteria);
    root.hidden = !user;
    scanRateLaterButtons();
  }

  function collectCriteriaSettings(root = ensureRoot()) {
    const detailedRatingByType = {};
    root?.querySelectorAll('[data-rating-type-panel]').forEach(panel => {
      const type = panel.dataset.ratingTypePanel === 'ED' ? 'ED' : 'OP';
      const fields = [];
      panel.querySelectorAll('[data-rating-field-row]').forEach(row => {
        const label = String(row.querySelector('[data-rating-field-label]')?.value || '').trim().slice(0, 48);
        const id = String(row.dataset.fieldId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const weight = Math.max(0, Math.min(100, Number(row.querySelector('[data-rating-field-weight]')?.value ?? 50) || 0));
        const mode = row.querySelector('[data-rating-field-mode]')?.value === 'modifier' ? 'modifier' : 'weight';
        const modifierRules = String(row.querySelector('[data-rating-field-modifier]')?.value || '').trim().slice(0, 240);
        if (label && id) fields.push({ id, label, weight, mode, modifierRules, conditionalModifiers: collectConditionalModifiers(row) });
      });
      detailedRatingByType[type] = {
        enabled: Boolean(panel.querySelector('[data-type-detailed-enabled]')?.checked),
        songLabel: String(panel.querySelector('[data-type-song-label]')?.value || '').trim().slice(0, 48) || 'Песня',
        visualLabel: String(panel.querySelector('[data-type-visual-label]')?.value || '').trim().slice(0, 48) || 'Визуал',
        songWeight: Math.max(0, Math.min(100, Number(panel.querySelector('[data-type-song-weight]')?.value ?? 50) || 0)),
        visualWeight: Math.max(0, Math.min(100, Number(panel.querySelector('[data-type-visual-weight]')?.value ?? 50) || 0)),
        songMode: panel.querySelector('[data-type-song-mode]')?.value === 'modifier' ? 'modifier' : 'weight',
        visualMode: panel.querySelector('[data-type-visual-mode]')?.value === 'modifier' ? 'modifier' : 'weight',
        songModifierRules: String(panel.querySelector('[data-type-song-modifier]')?.value || '').trim().slice(0, 240),
        visualModifierRules: String(panel.querySelector('[data-type-visual-modifier]')?.value || '').trim().slice(0, 240),
        songConditionalModifiers: collectConditionalModifiers(panel.querySelector('[data-criterion-id="song"]')),
        visualConditionalModifiers: collectConditionalModifiers(panel.querySelector('[data-criterion-id="visual"]')),
        fields: fields.slice(0, 8)
      };
    });
    return detailedRatingByType;
  }

  function persistCriteriaDraft() {
    const settings = collectCriteriaSettings();
    if (!settings.OP || !settings.ED) return;
    const key = criteriaDraftKey();
    if (!key) return;
    try { localStorage.setItem(key, JSON.stringify({ settings, updatedAt: Date.now() })); } catch (_) {}
    document.querySelector('[data-criteria-draft-state]')?.removeAttribute('hidden');
    document.querySelector('[data-criteria-discard]')?.removeAttribute('hidden');
  }

  function modifierRulesAreValid(value) {
    const rows = String(value || '').split(/;|\n/).map(row => row.trim()).filter(Boolean);
    if (!rows.length) return false;
    const number = '[+-]?\\d+(?:[.,]\\d+)?';
    const exact = new RegExp(`^${number}$`);
    const range = new RegExp(`^${number}\\s*(?:-|–|—|\\.\\.)\\s*${number}$`);
    const comparison = new RegExp(`^(?:<=|>=|<|>)\\s*${number}$`);
    const delta = new RegExp(`^${number}$`);
    return rows.every(row => {
      const separator = row.lastIndexOf(':');
      if (separator <= 0) return false;
      const condition = row.slice(0, separator).trim();
      const modifier = row.slice(separator + 1).trim();
      return Boolean(modifier && delta.test(modifier) && (condition === '*' || exact.test(condition) || range.test(condition) || comparison.test(condition)));
    });
  }

  function syncCriterionMode(select) {
    const config = select?.closest?.('[data-criterion-config]');
    if (!config) return;
    const modifier = select.value === 'modifier';
    config.querySelector('[data-criterion-weight]')?.toggleAttribute('hidden', modifier);
    config.querySelector('[data-criterion-modifier]')?.toggleAttribute('hidden', !modifier);
    config.querySelector('[data-conditional-modifiers]')?.toggleAttribute('hidden', !modifier);
  }

  async function saveCriteria(button) {
    const root = ensureRoot();
    if (!root) return;
    const buttons = [...root.querySelectorAll('[data-criteria-save]')];
    const status = root.querySelector('[data-criteria-save-status]');
    const detailedRatingByType = collectCriteriaSettings(root);
    persistCriteriaDraft();
    const invalidCondition = [...root.querySelectorAll('[data-conditional-rule]')].find(row => {
      const config = row.closest('[data-criterion-config]');
      if (config.querySelector('[data-criterion-mode]')?.value !== 'modifier') return false;
      const rule = collectConditionalModifiers(config)[[...config.querySelectorAll('[data-conditional-rule]')].indexOf(row)];
      const panel = row.closest('[data-rating-type-panel]');
      const ids = ['song', 'visual', ...[...panel.querySelectorAll('[data-rating-field-row]')].filter(field => field.querySelector('[data-rating-field-label]')?.value.trim()).map(field => field.dataset.fieldId)];
      return !ids.includes(rule.criterionId) || rule.criterionId === config.dataset.criterionId || normalizeConditionalModifiers([rule]).length !== 1;
    });
    if (invalidCondition) {
      if (status) { status.textContent = 'Выбери другой критерий и заполни диапазон и пределы влияния: «от» не должно быть больше «до».'; status.dataset.state = 'error'; }
      invalidCondition.querySelector('select')?.focus();
      invalidCondition.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const invalidRules = [...root.querySelectorAll('[data-criterion-config]')].find(config => {
      const mode = config.querySelector('[data-criterion-mode]')?.value;
      const rules = config.querySelector('[data-criterion-modifier] input')?.value;
      const conditions = collectConditionalModifiers(config);
      return mode === 'modifier' && ((!String(rules || '').trim() && !conditions.length) || (String(rules || '').trim() && !modifierRulesAreValid(rules)));
    });
    if (invalidRules) {
      if (status) {
        status.textContent = 'Правила не сохранены: исправь выделенный модификатор.';
        status.dataset.state = 'error';
      }
      window.alert('Добавь условный диапазон или проверь обычные правила модификатора. Формат: 1-3: -1; 9-10: +1. Первым пишется диапазон или условие, после двоеточия — изменение итогового балла.');
      invalidRules.querySelector('[data-criterion-modifier] input')?.focus();
      return;
    }
    Object.values(detailedRatingByType).forEach(settings => {
      settings.songConditionalModifiers = normalizeConditionalModifiers(settings.songConditionalModifiers);
      settings.visualConditionalModifiers = normalizeConditionalModifiers(settings.visualConditionalModifiers);
      settings.fields.forEach(field => { field.conditionalModifiers = normalizeConditionalModifiers(field.conditionalModifiers); });
    });
    buttons.forEach(item => { item.disabled = true; item.textContent = 'Сохраняю…'; });
    if (status) {
      status.textContent = 'Записываю настройки в профиль…';
      status.dataset.state = 'saving';
    }
    try {
      const saveProfilePatch = bridge()?.saveProfilePatch;
      if (typeof saveProfilePatch !== 'function') throw new Error('Хранилище профиля ещё не подключено.');
      await saveProfilePatch({ detailedRatingByType });
      clearCriteriaDraft();
      renderPendingAfterEdit = false;
      buttons.forEach(item => { item.textContent = 'Сохранено ✓'; });
      if (status) {
        status.textContent = 'Настройки и правила сохранены в профиле.';
        status.dataset.state = 'success';
      }
      window.setTimeout(() => render({ force: true }), 900);
    } catch (error) {
      buttons.forEach(item => { item.disabled = false; item.textContent = 'Повторить сохранение'; });
      if (status) {
        status.textContent = `Не удалось сохранить: ${String(error?.message || 'ошибка записи')}`;
        status.dataset.state = 'error';
      }
      console.error(error);
    }
  }

  function scanRateLaterButtons() {
    if (!currentName()) return;
    document.querySelectorAll('.oc-unified-card[data-id], .oc-eval-modal[data-entry-id]:not(.oc-opening-detail-modal)').forEach(card => {
      const id = String(card.dataset.id || card.dataset.entryId || '');
      if (!id || bridge()?.userScore?.(id, currentName()) !== null) return;
      let actions = card.querySelector('.oc-card-actions, .oc-eval-actions');
      if (!actions && card.classList.contains('oc-unified-card')) {
        actions = document.createElement('div');
        actions.className = 'oc-card-actions';
        card.append(actions);
      }
      if (!actions || actions.querySelector(`[data-rate-later-toggle="${CSS.escape(id)}"]`)) return;
      const active = Boolean(bridge()?.isRateLater?.(id));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `oc-secondary-btn oc-rate-later-btn${active ? ' active' : ''}`;
      button.dataset.rateLaterToggle = id;
      button.textContent = active ? '⏱ Оценить позже ✓' : '⏱ Оценить позже';
      actions.prepend(button);
    });
  }

  document.addEventListener('click', async event => {
    const openSettings = event.target.closest('[data-open-rating-fields-settings]');
    if (openSettings) {
      event.preventDefault();
      event.stopPropagation();
      document.querySelector('[data-eval-action="close"]')?.click();
      document.querySelector('[data-modal-close]')?.click();
      document.querySelector('.oc-tab-btn[data-tab="profile"]')?.click();
      window.setTimeout(() => {
        document.querySelector('[data-profile-view="overview"]')?.click();
        window.setTimeout(() => {
          const settings = document.querySelector('#oc-rating-fields-settings');
          settings?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          settings?.classList.add('is-highlighted');
          window.setTimeout(() => settings?.classList.remove('is-highlighted'), 1600);
          const type = openSettings.dataset.ratingSettingsType === 'ED' ? 'ED' : 'OP';
          settings?.querySelector(`[data-rating-type-panel="${type}"] [data-type-detailed-enabled]`)?.focus();
        }, 80);
      }, 80);
      return;
    }
    const addCondition = event.target.closest('[data-conditional-add]');
    if (addCondition) {
      const list = addCondition.closest('[data-conditional-modifiers]').querySelector('[data-conditional-list]');
      if (list.querySelectorAll('[data-conditional-rule]').length >= 16) return;
      list.insertAdjacentHTML('beforeend', conditionalRuleRow());
      refreshConditionalCriteria(addCondition.closest('[data-rating-type-panel]'));
      persistCriteriaDraft();
      list.lastElementChild?.querySelector('select')?.focus();
      return;
    }
    const removeCondition = event.target.closest('[data-conditional-remove]');
    if (removeCondition) {
      removeCondition.closest('[data-conditional-rule]').remove();
      persistCriteriaDraft();
      return;
    }
    const addField = event.target.closest('[data-rating-field-add]');
    if (addField) {
      const type = addField.dataset.ratingFieldAdd === 'ED' ? 'ED' : 'OP';
      const list = addField.closest('[data-rating-type-panel]')?.querySelector('[data-rating-fields-list]');
      if (!list || list.querySelectorAll('[data-rating-field-row]').length >= 8) return;
      list.querySelector('[data-rating-fields-empty]')?.remove();
      list.insertAdjacentHTML('beforeend', ratingFieldRow(type));
      refreshConditionalCriteria(addField.closest('[data-rating-type-panel]'));
      persistCriteriaDraft();
      list.lastElementChild?.querySelector('input')?.focus();
      return;
    }
    const removeField = event.target.closest('[data-rating-field-remove]');
    if (removeField) {
      const list = removeField.closest('[data-rating-fields-list]');
      const panel = removeField.closest('[data-rating-type-panel]');
      removeField.closest('[data-rating-field-row]')?.remove();
      refreshConditionalCriteria(panel);
      if (list && !list.querySelector('[data-rating-field-row]')) list.innerHTML = '<div class="oc-workbench-empty" data-rating-fields-empty>Дополнительных полей пока нет.</div>';
      persistCriteriaDraft();
      return;
    }
    const discard = event.target.closest('[data-criteria-discard]');
    if (discard) {
      if (!window.confirm('Отменить несохранённые изменения детального оценивания?')) return;
      clearCriteriaDraft();
      renderPendingAfterEdit = false;
      render({ force: true });
      return;
    }
    const save = event.target.closest('[data-criteria-save]');
    if (save) { await saveCriteria(save); return; }
    const loadCoverage = event.target.closest('[data-coverage-load]');
    if (loadCoverage) {
      if (coverageLoading) return;
      coverageLoading = true;
      coverageError = '';
      render({ force: true });
      try {
        if (!bridge()?.loadCoverageCatalog) throw new Error('Обнови страницу для загрузки карты.');
        await bridge().loadCoverageCatalog();
      } catch (error) {
        coverageError = error?.message || 'Не удалось загрузить карту. Попробуй ещё раз.';
      } finally {
        coverageLoading = false;
        render({ force: true });
      }
      return;
    }
    const coverage = event.target.closest('[data-coverage-key]');
    if (coverage) {
      const ids = queueMap.get(coverage.dataset.coverageKey) || [];
      const [year, season, type] = coverage.dataset.coverageKey.split('|');
      bridge()?.startRatingQueue?.(ids, { mode: 'coverage', label: `${type} · ${SEASON_LABELS[season]} ${year}`, context: { year, season, type } });
      return;
    }
    const start = event.target.closest('[data-later-start]');
    if (start) {
      const ids = (profileFor(currentName())?.rateLaterIds || []).map(String).filter(id => bridge()?.userScore?.(id, currentName()) === null);
      bridge()?.startRatingQueue?.(ids, { mode: 'rate-later', label: 'Оценить позже', context: { owner: currentName() } });
      return;
    }
    const open = event.target.closest('[data-later-open]');
    if (open) { bridge()?.openTrack?.(open.dataset.laterOpen); return; }
    const toggle = event.target.closest('[data-rate-later-toggle]');
    if (toggle) {
      event.preventDefault();
      event.stopPropagation();
      toggle.disabled = true;
      try {
        const active = await bridge()?.toggleRateLater?.(toggle.dataset.rateLaterToggle);
        document.querySelectorAll(`[data-rate-later-toggle="${CSS.escape(toggle.dataset.rateLaterToggle)}"]`).forEach(button => {
          button.classList.toggle('active', Boolean(active));
          if (button.classList.contains('oc-rate-later-btn')) button.textContent = active ? '⏱ Оценить позже ✓' : '⏱ Оценить позже';
        });
        window.setTimeout(render, 80);
      } catch (error) { console.error(error); }
      finally { toggle.disabled = false; }
    }
  }, true);

  function queueRender() {
    if (document.activeElement?.closest?.('#oc-rating-fields-settings')) {
      renderPendingAfterEdit = true;
      return;
    }
    window.clearTimeout(renderTimer);
    renderTimer = window.setTimeout(render, 80);
  }

  document.addEventListener('input', event => {
    if (event.target?.matches?.('[data-type-song-label], [data-type-visual-label], [data-rating-field-label]')) refreshConditionalCriteria(event.target.closest('[data-rating-type-panel]'));
    if (event.target?.closest?.('#oc-rating-fields-settings [data-rating-type-panel]')) persistCriteriaDraft();
  });
  document.addEventListener('change', event => {
    if (event.target?.matches?.('[data-criterion-mode]')) syncCriterionMode(event.target);
    if (event.target?.matches?.('[data-conditional-criterion]')) event.target.closest('[data-conditional-rule]').dataset.selectedCriterion = event.target.value;
    if (event.target?.closest?.('#oc-rating-fields-settings [data-rating-type-panel]')) persistCriteriaDraft();
  });
  document.addEventListener('focusout', event => {
    if (!event.target?.closest?.('#oc-rating-fields-settings')) return;
    window.setTimeout(() => {
      if (!renderPendingAfterEdit || document.activeElement?.closest?.('#oc-rating-fields-settings')) return;
      renderPendingAfterEdit = false;
      queueRender();
    }, 0);
  });

  window.addEventListener('oped:app-data-updated', queueRender);
  window.addEventListener('oped-account-restored', queueRender);
  window.addEventListener('oped-db-ready', queueRender);
  window.addEventListener('oped:route-change', queueRender);
  document.addEventListener('click', event => {
    if (event.target.closest('[data-profile-view], #oc-profile-user')) window.setTimeout(queueRender, 0);
  });
  document.addEventListener('change', event => {
    if (event.target?.matches?.('#oc-profile-user, #oc-myname')) window.setTimeout(queueRender, 0);
  });
  new MutationObserver(() => {
    scanRateLaterButtons();
    if (!document.querySelector('#oc-rating-workbench')) queueRender();
  }).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', queueRender, { once: true });
  else queueRender();
})();
