export function moveEnding(order, id, rank) {
  const next = order.slice();
  const from = next.indexOf(id);
  if (from < 0 || !Number.isInteger(rank) || rank < 1 || rank > order.length) return next;
  next.splice(from, 1);
  next.splice(rank - 1, 0, id);
  return next;
}

export function completeBallot(ids, ballot) {
  return ids.length > 0 && Array.isArray(ballot?.order) && ballot.order.length === ids.length &&
    ids.every(id => ballot.order.includes(id) && typeof ballot.comments?.[id] === 'string' &&
      ballot.comments[id].trim() && ballot.comments[id].length <= 1000);
}

export function finalBallots(state, rows) {
  return (state.participantBindings || []).map(person => {
    const ballot = rows.find(row => row.stage === 'final' && row.seasonKey === state.id &&
      row.ownerUid === person.authUid && row.id === state.id + '__' + person.authUid &&
      completeBallot(state.selectedOpeningIds, row));
    return { person, ballot };
  });
}

const drafts = new Map();
function readDraft(key) {
  if (drafts.has(key)) return drafts.get(key);
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function remember(key, value) {
  drafts.set(key, value);
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
    return true;
  } catch { return false; }
}

export function mountEndingFinal({ root, state, candidates, people, uid, admin, votes, tracks, identity,
  escape, configure, submit, year, key }) {
  const ids = state?.selectedOpeningIds || candidates;
  const results = state ? finalBallots(state, votes) : [];
  const own = results.find(r => r.person.authUid === uid);
  const title = id => escape(tracks.get(id)?.title || 'Эндинг недоступен');
  root.innerHTML = '<section class="ed-final"><div class="ev-section-label">Эндинги года · ' + year +
    '</div><h2>Финал · ' + ids.length + ' ED</h2><div data-setup></div><div data-vote></div></section>';
  const panel = root.querySelector('[data-setup]');
  const area = root.querySelector('[data-vote]');
  if (admin) {
    const selected = new Set((state?.allowedNicknames || []).map(s => s.toLowerCase()));
    const done = results.filter(r => r.ballot);
    const names = [...new Set([...(state?.allowedNicknames || []), ...people])];
    const totals = ids.map(id => ({ id, sum: done.reduce((n, r) => n + r.ballot.order.indexOf(id) + 1, 0) }))
      .sort((a,b) => a.sum - b.sum);
    panel.innerHTML = `<section class="ed-box">
      <h3>Участники финала</h3>
      <p class="ev-hint">Выбери аккаунты из списка. Если ника ещё нет, добавь его вручную.</p>
      <div class="ed-people">${names.map(n => `<label><input type="checkbox" value="${escape(n)}" ${selected.has(n.toLowerCase()) ? 'checked' : ''}> ${escape(n)}</label>`).join('')}</div>
      <input class="ed-extra" placeholder="Другие ники через запятую" aria-label="Другие участники">
      <details><summary>Состав финала · ${ids.length} ED</summary><ol>${ids.map(id => '<li>'+title(id)+'</li>').join('')}</ol></details>
      <p class="ev-hint">${state ? 'Состав зафиксирован при открытии финала.' : 'Сюда попадут сохранённые финалисты обоих полугодий. Выбери их в полуфинале.'}</p>
      <div class="ev-actions"><button class="ev-btn-main" data-open ${!ids.length ? 'disabled' : ''}>${!state ? 'Открыть финал' : state.closed ? 'Открыть снова' : 'Сохранить участников'}</button>
      ${state && !state.closed ? '<button class="ev-btn-secondary" data-close>Закрыть голосование</button>' : ''}</div>
      <p role="status"></p></section>
      ${state ? `<section class="ed-box"><h3>Сдали рейтинг · ${done.length} из ${results.length}</h3>
      ${results.map(({person,ballot}) => ballot ? `<details><summary>✓ ${escape(person.nickname)}</summary><ol>${ballot.order.map(id =>
        `<li><strong>${title(id)}</strong><p>${escape(ballot.comments[id])}</p></li>`).join('')}</ol></details>` : '<p>Ожидается · '+escape(person.nickname)+'</p>').join('')}
      ${done.length ? '<h3>Среднее место</h3>'+totals.map(r => '<p><b>'+ (r.sum / done.length).toFixed(2) +'</b> · '+title(r.id)+'</p>').join('') : ''}</section>` : ''}`;
    const save = async closed => {
      const status = panel.querySelector('[role=status]');
      const chosen = [...panel.querySelectorAll('input:checked')].map(el => el.value)
        .concat(panel.querySelector('.ed-extra').value.split(',').map(s => s.trim()).filter(Boolean));
      panel.querySelectorAll('button').forEach(el => el.disabled = true);
      status.textContent = 'Сохраняю…';
      try {
        await configure(ids, chosen, closed);
        status.textContent = 'Сохранено';
      } catch (e) { status.textContent = e.message; }
      finally { panel.querySelectorAll('button').forEach(el => el.disabled = false); }
    };
    panel.querySelector('[data-open]').onclick = () => save(false);
    const close = panel.querySelector('[data-close]');
    if (close) close.onclick = () => save(true);
  }
  if (!own || state.closed) {
    if (!admin) area.textContent = state?.closed ? 'Голосование закрыто.' : 'Для участия нужно приглашение администратора.';
    return;
  }
  if (!ids.length || ids.some(id => !tracks.has(id))) {
    area.textContent = 'Не удалось загрузить весь список финалистов.';
    return;
  }
  const storageKey = 'ed-final-v1:' + key + ':' + uid;
  const previous = readDraft(storageKey) || own.ballot;
  let order = [...new Set([...(previous?.order || []).filter(id => ids.includes(id)), ...ids])];
  const comments = Object.fromEntries(ids.map(id => [id, String(previous?.comments?.[id] || '')]));
  area.innerHTML = `<div class="ed-box"><h3>Рейтинг · ${escape(own.person.nickname)}</h3>
    <p>Поставь любимый эндинг первым. Перетаскивай за ⠿ или выбирай место в карточке. Напиши комментарий к каждому.</p>
    <div data-list></div><div class="ed-submit"><span data-progress></span>
    <button class="ev-btn-main" data-send>${own.ballot ? 'Обновить рейтинг' : 'Отправить рейтинг'}</button></div>
    <p role="status"></p></div>`;
  const list = area.querySelector('[data-list]');
  const status = area.querySelector('[role=status]');
  const send = area.querySelector('[data-send]');
  const progress = () => {
    const count = ids.filter(id => comments[id].trim()).length;
    area.querySelector('[data-progress]').textContent = 'Комментарии · ' + count + ' из ' + ids.length;
  };
  function edit() {
    progress();
    status.textContent = remember(storageKey, { order, comments })
      ? 'Черновик на этом устройстве' : 'Черновик доступен до закрытия страницы';
  }
  const cards = new Map();
  function move(id, rank) {
    if (send.disabled) return;
    order = moveEnding(order, id, rank);
    order.forEach((item, index) => {
      const card = cards.get(item);
      card.querySelector('select').value = index + 1;
      const badge = card.querySelector('.oc-profile-rank');
      badge.textContent = index + 1;
      badge.className = 'oc-profile-rank ' + (['gold','silver','bronze'][index] || '');
      list.append(card);
    });
    edit();
  }
  let drag = null;
  order.forEach((id, i) => {
    const card = document.createElement('article');
    cards.set(id, card);
    card.className = 'ed-rank';
    card.innerHTML = `<div class="ed-track">${identity(tracks.get(id), i)}</div>
      <div class="ed-controls"><span class="ed-grip" title="Перетащить">⠿</span>
      <select aria-label="Место · ${title(id)}">${ids.map((_, n) =>
        `<option value="${n + 1}" ${n === i ? 'selected' : ''}>${n+1} место</option>`).join('')}</select></div>
      <textarea required maxlength="1000" rows="2" placeholder="Комментарий к эндингу" aria-label="Комментарий · ${title(id)}"></textarea>`;
    list.append(card);
    const text = card.querySelector('textarea');
    text.value = comments[id];
    text.oninput = () => { comments[id] = text.value; edit(); };
    const select = card.querySelector('select');
    select.onchange = () => { move(id, Number(select.value)); select.focus(); };
    const grip = card.querySelector('.ed-grip');
    grip.onpointerdown = e => {
      if (e.button !== 0 || drag || send.disabled) return;
      grip.setPointerCapture(e.pointerId);
      drag = { id, pointer: e.pointerId, target: order.indexOf(id) };
      card.classList.add('ed-moving');
    };
    grip.onpointermove = e => {
      if (drag?.pointer !== e.pointerId) return;
      if (e.clientY < 70 || e.clientY > innerHeight - 70) window.scrollBy(0, e.clientY < 70 ? -22 : 22);
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ed-rank');
      list.querySelector('.ed-target')?.classList.remove('ed-target');
      drag.target = target && list.contains(target) ? [...list.children].indexOf(target) : -1;
      if (drag.target >= 0) target.classList.add('ed-target');
    };
    grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = e => {
      if (drag?.pointer !== e.pointerId) return;
      const rank = drag.target + 1;
      drag = null;
      list.querySelector('.ed-target')?.classList.remove('ed-target');
      card.classList.remove('ed-moving');
      if (rank && e.type === 'pointerup' && rank !== order.indexOf(id)+1) move(id, rank);
    };
  });
  progress();
  if (previous) status.textContent = readDraft(storageKey) ? 'Черновик восстановлен' : 'Рейтинг отправлен';
  send.onclick = async () => {
    if (!completeBallot(ids, { order, comments })) {
      status.textContent = 'Добавь комментарий к каждому эндингу.';
      cards.get(order.find(id => !comments[id].trim()))?.querySelector('textarea').focus();
      return;
    }
    send.disabled = true;
    list.inert = true;
    status.textContent = 'Отправляю…';
    try {
      await submit({ order, comments });
      remember(storageKey, null);
      status.textContent = 'Рейтинг отправлен';
    } catch (e) { status.textContent = 'Рейтинг не отправлен. ' + e.message; }
    finally { send.disabled = false; list.inert = false; }
  };
}
