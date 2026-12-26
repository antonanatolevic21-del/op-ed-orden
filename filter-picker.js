// The hidden select contains only applied values. Statistics and saved filters
// can update it without ever materializing the full directory as DOM nodes.
const normalize = text => text.trim().toLowerCase().replace(/ё/g, 'е');

export function suggest(values, text, selected) {
  const query = normalize(text);
  if (!query) return [];
  const exact = [], starts = [], contains = [];
  const skip = new Set(selected);
  for (const value of values) {
    if (skip.has(value)) continue;
    const name = normalize(value);
    if (name === query) exact.push(value);
    else if (starts.length < 8 && name.startsWith(query)) starts.push(value);
    else if (contains.length < 8 && name.includes(query)) contains.push(value);
  }
  return [...exact, ...starts, ...contains].slice(0, 8);
}

export function bindPicker(select, values, onChange) {
  const field = select.closest('.oc-field');
  const input = field.querySelector('[data-filter-suggest]');
  const choices = document.createElement('div');
  const tags = document.createElement('div');
  tags.className = 'oc-filter-tags';
  choices.className = 'oc-filter-matches';
  choices.id = select.id + '-matches';
  choices.setAttribute('role', 'listbox');
  input.id = select.id + '-query';
  field.querySelector('label').htmlFor = input.id;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', choices.id);
  input.after(choices);
  select.after(tags);
  let cursor = -1;
  const selected = () => Array.from(select.selectedOptions, opt => opt.value);
  function close() {
    cursor = -1;
    choices.replaceChildren();
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
  }
  function clear() {
    input.value = '';
    close();
  }
  function commit(next) {
    clear();
    sync(next);
    select.dispatchEvent(new Event('change', { bubbles: true }));
    input.focus({ preventScroll: true });
  }
  function sync(next) {
    const current = selected();
    if (tags.childElementCount === next.length && select.options.length === next.length &&
        next.every((value, i) => value === current[i] && tags.children[i].dataset.value === value)) return;
    select.replaceChildren(...next.map(value => new Option(value, value, false, true)));
    tags.replaceChildren(...next.map(value => {
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.dataset.value = value;
      tag.textContent = value + ' ×';
      tag.setAttribute('aria-label', 'Убрать ' + value);
      tag.onclick = () => commit(selected().filter(item => item !== value));
      return tag;
    }));
  }
  function search() {
    close();
    if (!input.value.trim()) return;
    const matches = suggest(values(), input.value, selected());
    for (const value of matches) {
      const item = document.createElement('div');
      item.setAttribute('role', 'option');
      item.id = choices.id + '-' + choices.childElementCount;
      item.textContent = value;
      item.onmousedown = event => event.preventDefault();
      item.onclick = () => commit([...selected(), value]);
      choices.append(item);
    }
    input.setAttribute('aria-expanded', String(matches.length > 0));
  }
  input.addEventListener('input', search);
  input.addEventListener('focus', search);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const items = choices.children;
    if (event.key === 'Escape') { clear(); return; }
    if (!items.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      items[Math.max(cursor, 0)].click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      cursor = cursor < 0 ? (down ? 0 : items.length - 1) : (cursor + (down ? 1 : -1) + items.length) % items.length;
      Array.from(items).forEach((item, i) => item.setAttribute('aria-selected', String(i === cursor)));
      input.setAttribute('aria-activedescendant', items[cursor].id);
      items[cursor].scrollIntoView({ block: 'nearest' });
    }
  });
  select.addEventListener('change', () => { clear(); onChange(selected()); });
  close();
  return { sync, clear };
}
