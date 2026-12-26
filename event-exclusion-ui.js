import { suggest } from './filter-picker.js?v=1';

export const GAME_ENTITY_GROUPS = [
  { kind: 'performer', field: 'performers', label: 'Исполнители' },
  { kind: 'studio', field: 'studios', label: 'Студии' },
  { kind: 'director', field: 'directors', label: 'Режиссёры' },
  { kind: 'franchise', field: 'franchises', label: 'Франшизы' }
];

// Keep the active tab when a game's settings form is rebuilt after a pick.
const activeTabs = new Map();

export function bindExclusions(select, getNames, onChange) {
  const field = select.closest('.ev-exclusion-field');
  const selected = new Set(Array.from(select.selectedOptions, option => option.value));
  let active = activeTabs.get(select.id) || GAME_ENTITY_GROUPS[0];

  const picker = document.createElement('div');
  picker.className = 'ev-exclusion-picker';
  picker.dataset.exclusionFor = select.id;
  picker.innerHTML = `
    <div class="ev-exclusion-tabs"></div>
    <div class="ev-exclusion-panel active">
      <div class="ev-exclusion-tools">
        <input type="search" class="ev-exclusion-search" autocomplete="off">
        <button type="button" class="ev-exclusion-reset">Сбросить</button>
      </div>
      <div class="ev-exclusion-list"></div>
    </div>`;
  const tabs = picker.querySelector('.ev-exclusion-tabs');
  const search = picker.querySelector('input');
  const reset = picker.querySelector('.ev-exclusion-reset');
  const list = picker.querySelector('.ev-exclusion-list');
  search.disabled = select.disabled;

  function commit() {
    // The blind tier builder also reads option:checked on other form changes.
    select.replaceChildren(...Array.from(selected, token => new Option(token, token, true, true)));
    const y = window.scrollY;
    search.value = '';
    render();
    onChange([...selected]);
    if (!select.isConnected) requestAnimationFrame(() => {
      if (document.getElementById(select.id)) window.scrollTo(0, y);
    });
  }

  function row(name, checked) {
    const token = active.kind + '::' + name;
    const label = document.createElement('label');
    label.className = 'ev-exclusion-item';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = checked;
    box.disabled = select.disabled;
    box.dataset.exclusionToken = token;
    const text = document.createElement('span');
    text.textContent = name;
    label.append(box, text);
    box.addEventListener('change', () => {
      if (select.disabled) return;
      if (box.checked) selected.add(token);
      else selected.delete(token);
      commit();
    });
    return label;
  }

  function render() {
    const names = [];
    const counts = new Map();
    for (const token of selected) {
      const split = token.indexOf('::');
      const kind = token.slice(0, split);
      counts.set(kind, (counts.get(kind) || 0) + 1);
      if (kind === active.kind) names.push(token.slice(split + 2));
    }
    for (const tab of tabs.children) {
      const kind = tab.dataset.exclusionTab;
      tab.classList.toggle('active', kind === active.kind);
      tab.setAttribute('aria-pressed', String(kind === active.kind));
      tab.lastElementChild.textContent = counts.get(kind) || 0;
    }
    search.placeholder = 'Поиск · ' + active.label.toLowerCase();
    search.setAttribute('aria-label', 'Поиск исключений · ' + active.label);
    reset.disabled = select.disabled || !names.length;
    reset.title = 'Сбросить исключения · ' + active.label;
    list.dataset.exclusionList = active.kind;
    const query = search.value.trim();
    const matches = query ? suggest(getNames(active.field), query, names) : [];
    const rows = [...matches.map(name => row(name, false)), ...names.map(name => row(name, true))];
    if (query && !matches.length) {
      const empty = document.createElement('div');
      empty.className = 'ev-exclusion-empty';
      empty.textContent = 'Нет новых совпадений';
      rows.unshift(empty);
    }
    list.replaceChildren(...rows);
    list.scrollTop = 0;
  }

  for (const group of GAME_ENTITY_GROUPS) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'ev-exclusion-tab';
    tab.dataset.exclusionTab = group.kind;
    tab.innerHTML = `<span>${group.label}</span><span class="ev-exclusion-tab-count"></span>`;
    tab.onclick = () => {
      active = group;
      activeTabs.set(select.id, group);
      search.value = '';
      render();
      search.focus({ preventScroll: true });
    };
    tabs.append(tab);
  }
  search.addEventListener('input', render);
  search.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      list.querySelector('input:not(:checked)')?.click();
    } else if (event.key === 'Escape') {
      search.value = '';
      render();
    }
  });
  reset.onclick = () => {
    if (select.disabled) return;
    for (const token of selected) {
      if (token.startsWith(active.kind + '::')) selected.delete(token);
    }
    commit();
  };
  field.insertBefore(picker, field.querySelector('.ev-guess-note'));
  render();
}
