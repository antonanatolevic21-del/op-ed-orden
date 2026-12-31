(() => {
  const directory = document.querySelector('#ev-directory');
  const menu = document.querySelector('#ev-mode-menu');
  const trigger = document.querySelector('.ev-trigger');
  const buttons = Array.from(menu.querySelectorAll('[data-mode]'));
  const params = new URLSearchParams(location.search);
  const isDirectory = !['mode','stage','room','season','resume','full','weekly','tournament'].some(key => params.has(key)) && !location.hash.startsWith('#event-room=');
  if (isDirectory) {
    // Only public descriptions live here. Access to each game is checked on its route.
    const cards = {
      rating: [200, 'Корзина, сезонный отбор и полуфинал OP', 'M6 3H18V9Q18 15 12 15T6 9ZM6 5H2Q2 11 7 11M18 5H22Q22 11 17 11M12 15V20M8 21H16'],
      endingrating: [332, 'Оценка ED от отбора до финала', 'M5 9A7 7 0 1 1 19 9A7 7 0 1 1 5 9M8 15L6 22L12 19L18 22L16 15M10 9L12 11L15 7'],
      guess: [264, 'Узнай заставку по короткому фрагменту', 'M3 16V12A9 9 0 0 1 21 12V16M3 13H7V20H5Q3 20 3 18ZM21 13H17V20H19Q21 20 21 18Z'],
      bestworst: [171, 'Предскажи фаворитов других игроков', 'M3 8L7 4L11 8M7 4V20M13 16L17 20L21 16M17 20V4'],
      predictions: [39, 'Проверь свой прогноз на сезон', 'M10 4Q10 13 2 13Q10 13 10 22Q10 13 18 13Q10 13 10 4ZM19 2V8M16 5H22'],
      codenames: [216, 'Найди карточки по подсказке капитана', 'M3 3H21V21H3ZM3 9H21M3 15H21M9 3V21M15 3V21'],
      blindtier: [301, 'Расставь треки до раскрытия списка', 'M8 5H21M8 12H17M8 19H13M3 4H4V6H3ZM3 11H4V13H3ZM3 18H4V20H3Z'],
      whoami: [166, 'Определи трек по вопросам', 'M2 12A10 10 0 1 1 22 12A10 10 0 1 1 2 12M9 9A3 3 0 1 1 14 11L12 13V14M12 17V17.2'],
      tournaments: [355, 'Выбери победителя в каждой паре', 'M3 3L7 4L19 17L17 19L4 7ZM14 20L20 14M18 18L22 22M14 8L18 4L21 3L20 7L16 11M9 15L2 22M4 14L10 20']
    };
    document.body.classList.add('ev-directory-open');
    directory.hidden = false;
    for (const tab of buttons) {
      const mode = tab.dataset.mode;
      const [hue, description, path] = cards[mode];
      if (mode === 'rating' || mode === 'guess') {
        const heading = document.createElement('h2');
        heading.textContent = mode === 'rating' ? 'Оценивание' : 'Игры и предикты';
        directory.append(heading);
      }
      const link = document.createElement('a');
      link.href = 'events.html?mode=' + mode;
      link.className = 'ev-tile';
      link.dataset.event = mode;
      link.style.setProperty('--tone', hue);
      link.innerHTML = '<div class="ev-illustration"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + path + '"/></svg></div><strong></strong><small></small>';
      link.querySelector('strong').textContent = tab.textContent;
      link.querySelector('small').textContent = description;
      directory.append(link);
    }
    window.addEventListener('hashchange', () => {
      if (location.hash.startsWith('#event-room=')) location.reload();
    });
    return;
  }

  function showTitle(tab) {
    const text = tab?.firstChild?.textContent.trim();
    if (text && trigger.firstElementChild.textContent !== text) trigger.firstElementChild.textContent = text;
  }
  showTitle(buttons.find(b => b.dataset.mode === params.get('mode')) || buttons[0]);
  const observer = new MutationObserver(changes => {
    if (changes.some(change => (change.oldValue || '').split(' ').includes('active') !== change.target.classList.contains('active'))) {
      showTitle(menu.querySelector('.ev-mode-tab.active'));
    }
  });
  buttons.forEach(tab => observer.observe(tab, { attributes:true, attributeOldValue:true, attributeFilter:['class'] }));
  const wrapper = trigger.parentNode;
  let openedByHover = false;
  function expand(value, hover = false) {
    openedByHover = hover;
    menu.hidden = !value;
    trigger.setAttribute('aria-expanded', String(value));
  }
  wrapper.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && menu.hidden) expand(true, true); });
  wrapper.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !menu.contains(document.activeElement)) expand(false); });
  trigger.addEventListener('click', () => expand(openedByHover || menu.hidden));
  menu.addEventListener('click', e => {
    const button = e.target.closest('.ev-mode-tab');
    if (button) { expand(false); showTitle(button); }
  });
  document.addEventListener('pointerdown', e => { if (!wrapper.contains(e.target)) expand(false); });
  wrapper.addEventListener('focusout', e => { if (!wrapper.contains(e.relatedTarget)) expand(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) { expand(false); trigger.focus(); }
    if (e.key === 'ArrowDown' && e.target === trigger) {
      e.preventDefault();
      expand(true);
      menu.querySelector('.ev-mode-tab:not(:disabled)')?.focus();
    }
  });
})();
