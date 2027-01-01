(() => {
  if (window.__OC_TOP100_EDITOR_V2_READY__) return;
  window.__OC_TOP100_EDITOR_V2_READY__ = true;

  const VERSION = 2;
  const MAX_HISTORY = 30;
  const CONFIRMED_LEGACY_MANUAL_TOP_KEYS = new Set(['пёс_кошачий', 'пес_кошачий', 'egortos', 'кофа', 'holdes']);
  const DRAFT_PREFIX = 'oc-top100-editor-v2-draft:';
  const LOCAL_BACKUP_PREFIX = 'oc-top100-local-backups-v1:';
  const LOCAL_BACKUP_INTERVAL = 5 * 60 * 1000;
  const MAX_LOCAL_BACKUPS = 30;
  let backupBusy = false;
  let backupStatus = { key: '', phase: '', savedAt: 0, checkedAt: 0 };
  const state = {
    user: '', key: '', loaded: false, loading: false, editing: false, applying: false, saving: false,
    baseline: { OP: [], ED: [] }, draft: { OP: [], ED: [] }, undo: [], redo: [], expanded: { OP: false, ED: false },
    catalog: new Map(), meta: new Map(), scores: new Map(), scoresLoaded: false, rerenderTimer: 0, drag: null,
    candidateQuery: '', candidateFilter: 'available', candidateLimit: 40, selected: null, candidateRequest: 0,
    candidateLoadedKey: '', candidateLoading: false, candidateError: '', searchTimer: 0, catalogSearch: null, suppressClickUntil: 0
  };

  const clean = value => String(value ?? '').trim();
  const uniqueIds = values => [...new Set((Array.isArray(values) ? values : []).map(String).filter(Boolean))].slice(0, 100);
  const cloneOrder = value => ({ OP: uniqueIds(value?.OP), ED: uniqueIds(value?.ED) });
  const fingerprint = value => JSON.stringify(cloneOrder(value));
  const normalize = value => {
    try { return window.OPED_DB?.normalizeNickname?.(value) || clean(value).toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^a-zа-я0-9_-]+/gi, '_').slice(0, 60); }
    catch (_) { return clean(value).toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/[^a-zа-я0-9_-]+/gi, '_').slice(0, 60); }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const containerFor = type => document.querySelector(type === 'ED' ? '#oc-profile-ed' : '#oc-profile-op');
  const profilePanel = () => document.querySelector('#oc-profile-panel');
  const editButton = () => document.querySelector('#oc-manual-edit-btn');
  const saveButton = () => document.querySelector('#oc-manual-save-btn');
  const viewedUser = () => clean(document.querySelector('#oc-profile-user')?.value || document.querySelector('#oc-myname')?.value);
  const ownUser = () => clean(document.querySelector('#oc-myname')?.value || localStorage.getItem('op-ed-primary-account-name') || localStorage.getItem('my-display-name'));
  const isOwnProfile = () => Boolean(viewedUser() && ownUser() && normalize(viewedUser()) === normalize(ownUser()));
  const isTopView = () => profilePanel()?.dataset.profileView === 'top100';
  const isEditing = () => Boolean(editButton()?.classList.contains('active'));
  const dirty = () => fingerprint(state.draft) !== fingerprint(state.baseline);
  const draftKey = key => DRAFT_PREFIX + key;
  const isVisibleManualTop = row => {
    const key = normalize(row?.nicknameKey || row?.nickname || row?.displayName || row?.name || row?.id);
    return row?.manualCreated === true || CONFIRMED_LEGACY_MANUAL_TOP_KEYS.has(key);
  };

  function toast(message, type = '') {
    window.OC_TOAST?.show?.(message, { type });
    const status = document.querySelector('#oc-status');
    if (status) status.textContent = message;
  }

  async function firebaseTools() {
    const [{ getApp, getApps }, firestore] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js')
    ]);
    for (let attempt = 0; attempt < 120 && !getApps().length; attempt += 1) await new Promise(resolve => setTimeout(resolve, 50));
    if (!getApps().length) throw new Error('Firebase ещё не готов.');
    return { db: firestore.getFirestore(getApp()), ...firestore };
  }

  function mergeLiveCatalog(rows = window.OC_APP_BRIDGE?.snapshot?.()?.entries) {
    if (!Array.isArray(rows)) return;
    rows.forEach(row => {
      if (row?.id !== undefined && row?.id !== null) state.catalog.set(String(row.id), row);
    });
  }

  async function loadCatalog(ids = []) {
    mergeLiveCatalog();
    const missing = ids.filter(id => !state.catalog.has(String(id)));
    if (!missing.length) return;
    const rows = await window.OC_CATALOG_CACHE.byIds(missing);
    mergeLiveCatalog(rows);
  }

  async function loadUserScores(user, tools) {
    state.scores = new Map();
    state.scoresLoaded = false;
    const data = window.OC_APP_BRIDGE?.snapshot?.();
    if (data?.ratingsUsers?.some(name => normalize(name) === normalize(user))) {
      for (const row of data.ratings) {
        if (normalize(row.nicknameKey || row.nickname) !== normalize(user)) continue;
        if (row.openingId && row.score != null && Number.isFinite(Number(row.score))) {
          state.scores.set(String(row.openingId), Number(row.score));
        }
      }
      state.scoresLoaded = true;
      return;
    }
    const snapshots = [];
    try {
      snapshots.push(await tools.getDocs(tools.query(
        tools.collection(tools.db, 'ratings'),
        tools.where('nicknameKey', '==', normalize(user))
      )));
    } catch (_) {}
    if (!snapshots.some(snapshot => snapshot.size)) {
      try {
        snapshots.push(await tools.getDocs(tools.query(
          tools.collection(tools.db, 'ratings'),
          tools.where('nickname', '==', user)
        )));
      } catch (_) {}
    }
    snapshots.forEach(snapshot => snapshot.docs.forEach(doc => {
      const row = doc.data() || {};
      const id = clean(row.openingId);
      const score = Number(row.score);
      if (id && Number.isFinite(score)) state.scores.set(id, score);
    }));
    state.scoresLoaded = true;
  }

  function displayScore(value) {
    const score = value === null || value === undefined || value === '' ? NaN : Number(value);
    return Number.isFinite(score) ? score.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : '—';
  }

  function captureMetaFromDom() {
    ['OP', 'ED'].forEach(type => {
      containerFor(type)?.querySelectorAll('.oc-profile-item').forEach(card => {
        const id = clean(card.dataset.top100Id || card.dataset.explicitTopId || card.querySelector('[data-id]')?.dataset.id);
        if (!id) return;
        const img = card.querySelector('img');
        state.meta.set(`${type}:${id}`, {
          title: clean(card.querySelector('[data-top100-title]')?.textContent || state.catalog.get(String(id))?.title || card.querySelector('.oc-profile-name')?.textContent),
          meta: clean(card.querySelector('.oc-profile-meta')?.textContent),
          score: clean(card.querySelector('.oc-profile-score')?.textContent),
          image: clean(img?.getAttribute('src')), fallback: clean(img?.dataset.fallback)
        });
      });
    });
  }

  function captureInsertMeta(panel, type, id) {
    const selected = panel?.querySelector('.oc-manual-insert-result.selected');
    const img = selected?.querySelector('img') || panel?.querySelector('.oc-manual-insert-preview img');
    state.meta.set(`${type}:${id}`, {
      title: clean(panel?.querySelector('.oc-manual-insert-preview-title')?.textContent || selected?.querySelector('.oc-manual-insert-result-title')?.textContent || id),
      meta: clean(selected?.querySelector('.oc-manual-insert-result-meta')?.textContent),
      score: clean(selected?.querySelector('.oc-manual-insert-result-score')?.textContent),
      image: clean(img?.getAttribute('src')), fallback: clean(img?.dataset.fallback)
    });
  }

  function readLocalDraft(key) {
    try {
      const row = JSON.parse(localStorage.getItem(draftKey(key)) || 'null');
      if (!row || row.version !== VERSION || !row.draft) return null;
      return copyDraft(row.draft);
    } catch (_) { return null; }
  }

  function persistDraft() {
    if (!state.key) return;
    try {
      if (dirty()) localStorage.setItem(draftKey(state.key), JSON.stringify({ version: VERSION, draft: copyDraft(state.draft), savedAt: Date.now() }));
      else {
        state.baseline=copyDraft(state.draft);rememberLayout();
        localStorage.removeItem(draftKey(state.key));
      }
    } catch (_) {}
  }

  function clearLocalDraft() {
    try { if (state.key) localStorage.removeItem(draftKey(state.key)); } catch (_) {}
  }

  function readLocalBackups(key) {
    const raw = localStorage.getItem(LOCAL_BACKUP_PREFIX + key);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (data?.version !== 1 || data.key !== key || !Array.isArray(data.copies) || data.copies.some(copy =>
      !copy || !Array.isArray(copy.OP) || !Array.isArray(copy.ED) || !Number.isFinite(copy.savedAt) || copy.savedAt <= 0
    )) throw new Error('Не удалось прочитать локальные копии.');
    return data.copies.slice(0, MAX_LOCAL_BACKUPS);
  }

  function canBackUp(key) {
    return state.loaded && !state.loading && !state.saving && !state.drag && isOwnProfile() &&
      key === state.key && key === normalize(viewedUser()) && key === normalize(ownUser());
  }

  function updateBackupStatus() {
    const key = normalize(viewedUser());
    const marker = document.querySelector('[data-top100-backup-status]');
    const button = document.querySelector('[data-top100-local-history]');
    const own = isOwnProfile();
    if (button) button.hidden = !own;
    if (!marker) return;
    marker.hidden = !own;
    const status = backupStatus.key === key ? backupStatus : {};
    marker.dataset.phase = status.phase || '';
    const text = marker.querySelector('[data-top100-backup-text]');
    if (text) text.textContent = status.phase === 'copying' ? 'создаётся копия' : status.phase === 'error'
      ? 'Не удалось создать копию' : status.savedAt ? `Копия в браузере · ${new Date(status.savedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : 'Автокопия каждые 5 минут';
    marker.title = status.phase === 'error' ? `${status.message || 'Проверь доступность и свободное место хранилища браузера.'} Предыдущие копии сохранены.`
      : `${status.savedAt ? 'Последняя копия: ' + new Date(status.savedAt).toLocaleString('ru-RU') + '. ' : ''}Порядок и PNG: проверка каждые 5 минут; новая копия при изменениях. До 30 версий в этом браузере.`;
  }

  async function backupCurrentTop() {
    const key = state.key;
    if (backupBusy || !canBackUp(key)) return;
    backupBusy = true;
    let stagedImageKey = '';
    try {
      const images = window.OC_TOP100_BACKUP_IMAGES;
      if (!images || !window.OC_TOP100_PNG?.renderPages) throw new Error('Модуль резервных PNG ещё не загружен. Обнови страницу.');
      const copies = readLocalBackups(key);
      const current = cloneOrder(state.editing ? state.draft : state.baseline);
      const source = state.editing && dirty() ? 'draft' : 'saved';
      backupStatus = { key, phase: '', savedAt: copies[0]?.savedAt || 0, checkedAt: Date.now() };
      if (copies[0] && fingerprint(copies[0]) === fingerprint(current) && await images.get(copies[0].imageKey, key)) {
        updateBackupStatus(); return;
      }
      if (!canBackUp(key)) return;
      backupStatus.phase = 'copying'; updateBackupStatus();
      await new Promise(resolve => setTimeout(resolve, 350));
      if (!canBackUp(key)) { backupStatus.phase = ''; updateBackupStatus(); return; }
      await loadCatalog([...current.OP, ...current.ED]);
      if (!canBackUp(key)) return;
      const tops = Object.fromEntries(['OP', 'ED'].map(type => [type, current[type].map(id => {
        const meta = metaFor(type, id);
        return { id, ...meta, original: clean(state.catalog.get(id)?.image) };
      })]));
      const files = await window.OC_TOP100_PNG.renderPages(tops);
      if (!canBackUp(key)) { backupStatus.phase = ''; updateBackupStatus(); return; }
      const savedAt = Date.now();
      const imageKey = `${key}:${savedAt}:${Math.random().toString(36).slice(2)}`;
      await images.put({ id: imageKey, key, savedAt, files });
      stagedImageKey = imageKey;
      if (!canBackUp(key)) { backupStatus.phase = ''; updateBackupStatus(); return; }
      const latest = readLocalBackups(key);
      // Upgrade the latest order-only copy instead of keeping an identical version without PNGs.
      if (latest[0] && !latest[0].imageKey && fingerprint(latest[0]) === fingerprint(current)) latest.shift();
      const copy = { ...current, savedAt, source, imageKey, imageCount: files.length };
      const retained = [copy, ...latest].slice(0, MAX_LOCAL_BACKUPS);
      localStorage.setItem(LOCAL_BACKUP_PREFIX + key, JSON.stringify({ version: 1, key, copies: retained }));
      stagedImageKey = '';
      backupStatus.savedAt = savedAt; backupStatus.phase = ''; updateBackupStatus();
      // Retire old image records only after the new images and copy index are both committed.
      void images.prune(key, retained.map(row => row.imageKey).filter(Boolean)).catch(error => console.warn('Top-100 image cleanup failed', error));
    } catch (error) {
      backupStatus = { key, phase: 'error', message: error?.message, savedAt: backupStatus.key === key ? backupStatus.savedAt : 0, checkedAt: Date.now() };
      updateBackupStatus(); console.error('Top-100 local backup failed', error);
    } finally {
      if (stagedImageKey) void window.OC_TOP100_BACKUP_IMAGES.remove(stagedImageKey, key).catch(error => console.warn('Top-100 uncommitted image cleanup failed', error));
      if (backupStatus.key === key && backupStatus.phase === 'copying') { backupStatus.phase = ''; updateBackupStatus(); }
      backupBusy = false;
    }
  }

  function startLocalBackups() {
    setInterval(() => void backupCurrentTop(), LOCAL_BACKUP_INTERVAL);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (backupStatus.key !== state.key || Date.now() - backupStatus.checkedAt >= LOCAL_BACKUP_INTERVAL)) void backupCurrentTop();
    });
  }

  function scoreFromAllRatings(id) {
    const node = [...document.querySelectorAll('#oc-allratings-columns [data-id]')].find(el => clean(el.dataset.id) === String(id));
    const card = node?.closest('.oc-card, .oc-profile-item, article, [data-opening-id]');
    return clean(card?.querySelector('.oc-profile-score, .oc-score, .oc-unified-score')?.textContent);
  }

  function metaFor(type, id) {
    const cached = state.meta.get(`${type}:${id}`) || {};
    const entry = state.catalog.get(String(id)) || {};
    const seasons = { winter:'Зима', spring:'Весна', summer:'Лето', fall:'Осень' };
    return {
      title: clean(entry.title) || cached.title || clean(entry.anime || id),
      meta: cached.meta || [entry.year, seasons[entry.season] || entry.season].filter(Boolean).join(' · '),
      score: state.scoresLoaded
        ? (state.scores.has(String(id)) ? displayScore(state.scores.get(String(id))) : '—')
        : (cached.score || scoreFromAllRatings(id) || '—'),
      image: window.OC_APP_BRIDGE?.managedCover?.(entry) || cached.image || clean(entry.fallbackImage || entry.image), fallback: cached.fallback || clean(entry.fallbackImage),
      coverPositionY: window.OC_APP_BRIDGE?.coverPosition?.(entry.coverPositionY) ?? 50
    };
  }

  // Vacant positions belong to this browser. Published ranks remain compact OP/ED arrays.
  const readSetting = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem('oc-ranks:' + key)) ?? fallback; } catch { return fallback; }
  };
  const writeSetting = (key, value) => {
    try { localStorage.setItem('oc-ranks:' + key, JSON.stringify(value)); } catch {}
  };
  const modes = { list:'Список', grid:'Сетка', baskets:'Корзины' };
  let mode = readSetting('mode','grid');
  if (!Object.hasOwn(modes, mode)) mode = 'grid';
  let count = Math.max(1, Math.min(100, parseInt(readSetting('count',4),10) || 4));
  let collapsed = true;
  const grouped = () => state.editing && mode === 'baskets';
  const ranges = () => Array.from({length:count}, (_,i) => {
    const start = i * Math.floor(100/count) + Math.min(i,100%count);
    return {start, end:start + Math.floor(100/count) + Number(i < 100%count)};
  });
  function positions(order,type) {
    const p = order.places?.[type];
    return Array.isArray(p) && p.length === order[type].length && p.every((v,i)=>Number.isInteger(v) && v>=0 && v<100 && (!i||v>p[i-1]))
      ? p.slice() : order[type].map((_,i)=>i);
  }
  function copyDraft(order, expanded=false) {
    const data = cloneOrder(order);
    data.places = Object.fromEntries(['OP','ED'].map(type=>[type,positions({...data,places:order?.places},type)]));
    // Keep dense drafts and restored backups compatible with existing clients.
    if(!expanded && Object.values(data.places).every(list=>list.every((v,i)=>v===i)))delete data.places;
    return data;
  }
  function rememberLayout() {
    writeSetting('layout:'+state.key,copyDraft(state.baseline));
  }
  function board(type) {
    const slots = Array(100).fill(null);
    positions(state.draft,type).forEach((p,i)=>{slots[p]=state.draft[type][i];});
    return slots;
  }
  function saveBoard(type,slots) {
    const next = copyDraft(state.draft,true);
    next[type] = slots.filter(Boolean);
    next.places[type] = slots.flatMap((id,i)=>id?[i]:[]);
    setDraft(next);
  }
  function renderGroups(type,fragment) {
    const slots = board(type);
    ranges().forEach(({start,end},index)=>{
      const items = slots.slice(start,end).filter(Boolean);
      const header = document.createElement('header');
      header.className = 'oc-bucket';
      header.dataset.start = start;
      header.innerHTML = `<strong>Корзина ${index+1}</strong><span>№ ${start+1}–${end}</span><small>${items.length} / ${end-start}</small><button type="button" ${items.length<2?'disabled':''}>Дуэль</button>`;
      header.querySelector('button').onclick=()=>bucketDuel(type,start,end,index);
      fragment.append(header);
      for(let pos=start;pos<end;pos++){
        if(slots[pos]) fragment.append(makeCard(type,slots[pos],pos,true));
        else {
          const vacancy=makeDropGap(type,pos);
          vacancy.className='oc-bucket-free';
          vacancy.textContent='+ '+(pos+1);
          vacancy.setAttribute('aria-label','Поставить на место '+(pos+1));
          fragment.append(vacancy);
        }
      }
    });
  }
  function openSongSearch() {
    collapsed = false;
    syncWorkspace();
    document.querySelector('[data-workspace-filter="all"]')?.click();
    document.querySelector('.oc-workspace-search')?.focus();
  }

  function modeControls(workspace) {
    let bar = workspace.parentElement.querySelector(':scope > .oc-editor-modes');
    if (!bar) {
      bar = document.createElement('div'); bar.className='oc-editor-modes';
      workspace.parentElement.querySelector('.oc-top100-toolbar').after(bar);
      bar.innerHTML = Object.entries(modes).map(([m,title])=>`<button type="button" data-rank-mode="${m}">${title}</button>`).join('') +
        '<button type="button" class="oc-rank-add">+ Добавить</button><label>Групп <input type="number" min="1" max="100" step="1" value="'+count+'"></label><output></output><button type="button" data-toggle-pool></button>';
      bar.onclick=e=>{
        const m=e.target.dataset.rankMode;
        if(e.target.matches('.oc-rank-add')) openSongSearch();
        if(m){ mode=m;writeSetting('mode',m);renderAll(); }
        if(e.target.hasAttribute('data-toggle-pool')){ collapsed=!collapsed;syncWorkspace(); }
      };
      bar.querySelector('input').onchange=e=>{
        if(e.target.checkValidity() && e.target.value){count=e.target.valueAsNumber;writeSetting('count',count);renderAll();}
        e.target.value=count;
      };
    }
    const type=activeType();
    bar.querySelectorAll('[data-rank-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rankMode===mode)));
    bar.querySelector('label').hidden=!grouped();
    bar.querySelector('output').textContent=type+' · '+state.draft[type].length+' / 100';
    bar.querySelector('[data-toggle-pool]').textContent=collapsed?'Показать кандидатов':'Скрыть кандидатов';
    bar.querySelector('[data-toggle-pool]').setAttribute('aria-expanded',String(!collapsed));
    workspace.classList.toggle('oc-pool-closed',collapsed);
  }
  function rankDialog(title) {
    const dialog=document.createElement('dialog');
    dialog.className='oc-rank-dialog';
    dialog.innerHTML='<header><strong>'+esc(title)+'</strong><button type="button" aria-label="Закрыть">×</button></header><section></section>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    document.body.append(dialog);dialog.showModal();
    return dialog;
  }
  function rankPreview(type,id){
    const meta=metaFor(type,id);
    return `${meta.image?'<img src="'+esc(meta.image)+'" alt="">':''}<strong>${esc(meta.title)}</strong><small>${esc(meta.meta)}</small>`;
  }
  function canApply(snapshot,key){
    if(isOwnProfile() && state.editing && isTopView() && normalize(viewedUser())===key && state.key===key && !state.saving && JSON.stringify(copyDraft(state.draft))===snapshot)return true;
    toast('Топ изменился. Открой действие заново.','error');return false;
  }
  function confirmReplacement(type,id,rank) {
    const key=state.key,snapshot=JSON.stringify(copyDraft(state.draft)),out=state.draft[type][99];
    const accept=()=>{
      if(!canApply(snapshot,key))return;
      writeSetting('returned:'+key+':'+type,uniqueIds([out,...returned(type)]));
      place(type,id,rank,true);
    };
    if(typeof window.HTMLDialogElement?.prototype?.showModal!=='function'){
      if(window.confirm?.('Добавить '+type+' «'+metaFor(type,id).title+'» на место № '+rank+'? Из топа вылетит № 100 «'+metaFor(type,out).title+'».'))accept();
      return;
    }
    const dialog=rankDialog('Топ '+type+' заполнен');
    dialog.querySelector('section').innerHTML=`<p>№ ${rank} · ${esc(metaFor(type,id).title)}</p><p>Из топа вылетит № 100. Оценка сохранится.</p><div class="oc-rank-out">${rankPreview(type,out)}</div><footer><button type="button">Отмена</button><button type="button" class="oc-rank-yes">Добавить ${type}</button></footer>`;
    dialog.querySelector('footer button').onclick=()=>dialog.close();
    dialog.querySelector('.oc-rank-yes').onclick=()=>{
      dialog.close();accept();
    };
  }
  function returned(type){
    return uniqueIds(readSetting('returned:'+state.key+':'+type,[]));
  }
  // Binary insertion compares only tracks in the selected range. Commit once, via normal undo.
  function bucketDuel(type,start,end,index){
    const key=state.key,snapshot=JSON.stringify(copyDraft(state.draft)),slots=board(type);
    const ids=slots.slice(start,end).filter(Boolean);
    if(ids.length<2)return;
    const dialog=rankDialog('Дуэль · '+type+' · корзина '+(index+1));
    const body=dialog.querySelector('section');
    const history=[];
    let sorted=[ids[0]],lo=0,hi=1;
    function drawPair(){
      const mid=Math.floor((lo+hi)/2),done=sorted.length===ids.length;
      body.innerHTML=(done?
        '<p>Новый порядок в корзине</p><ol>'+sorted.map(id=>'<li>'+esc(metaFor(type,id).title)+'</li>').join('')+'</ol>':
        `<p>Что поставить выше? Расставлено ${sorted.length} из ${ids.length}</p><div class="oc-rank-pair">${[sorted[mid],ids[sorted.length]].map(id=>'<button type="button">'+rankPreview(type,id)+'</button>').join('')}</div>`)+
        '<footer><button type="button" '+(!history.length?'disabled':'')+'>Назад</button><button type="button" class="oc-rank-yes">'+(done?'В черновик':'Оставить как есть')+'</button></footer>';
      const choose=right=>{
        history.push({sorted:sorted.slice(),lo,hi});
        if(right)hi=mid;else lo=mid+1;
        if(lo===hi){ sorted.splice(lo,0,ids[sorted.length]);lo=0;hi=sorted.length; }
        drawPair();
      };
      body.querySelectorAll('.oc-rank-pair button').forEach((node,i)=>node.onclick=()=>choose(i));
      body.querySelector('footer button').onclick=()=>{({sorted,lo,hi}=history.pop());drawPair();};
      body.querySelector('.oc-rank-yes').onclick=()=>{
        if(!done)return choose(false);
        dialog.close();if(!canApply(snapshot,key))return;
        let i=0;
        for(let p=start;p<end;p++)if(slots[p])slots[p]=sorted[i++];
        saveBoard(type,slots);
      };
    }
    drawPair();
  }

  function makeCard(type, id, index, editable) {
    const meta = metaFor(type, id);
    const card = document.createElement('div');
    card.className = `oc-profile-item${editable ? ' manual oc-top100-editor-card' : ' oc-top100-editor-view-card'}`;
    card.dataset.top100Id = String(id);
    card.dataset.type = type;
    card.dataset.place = index;
    card.title = meta.title;
    if (editable) { card.tabIndex = 0; card.classList.toggle('oc-workspace-selected', state.selected?.id === String(id) && state.selected?.type === type); }
    const rankClass = index === 0 ? 'gold' : index === 1 ? 'silver' : index === 2 ? 'bronze' : '';
    const rank = editable
      ? `<button type="button" class="oc-rank-jump-btn" data-top100-action="set-rank" data-type="${type}" data-id="${esc(id)}" title="Изменить место">${index + 1}</button>`
      : `<div class="oc-profile-rank ${rankClass}">${index + 1}</div>`;
    const image = meta.image
      ? `<span class="oc-image-link"><div class="oc-profile-thumb"><img class="oc-track-image" style="--oc-cover-y:${meta.coverPositionY}%" src="${esc(meta.image)}" data-fallback="${esc(meta.fallback)}" alt="" loading="lazy" decoding="async"></div></span>`
      : `<span class="oc-image-link"><div class="oc-profile-thumb">${type}</div></span>`;
    const controls = editable
      ? `<div class="oc-move-btns"><button type="button" class="oc-move-btn" data-top100-action="up" data-type="${type}" data-id="${esc(id)}" ${index === 0 ? 'disabled' : ''}>▲</button><button type="button" class="oc-move-btn" data-top100-action="down" data-type="${type}" data-id="${esc(id)}">▼</button></div><div class="oc-manual-row-actions"><button type="button" class="oc-ar-top-btn" data-top100-action="remove" data-type="${type}" data-id="${esc(id)}">Удалить из топа</button></div><button type="button" class="oc-top100-drag-handle" data-type="${type}" data-id="${esc(id)}" aria-label="Перетащить">⋮⋮</button>`
      : '';
    const play = `<button type="button" class="oc-top100-play" data-top100-video="${esc(id)}" aria-label="Смотреть ${esc(meta.title)}">Смотреть</button>`;
    card.innerHTML = `${rank}${image}<div><div class="oc-profile-name"><span data-top100-title>${esc(meta.title)}</span></div>${meta.meta ? `<div class="oc-profile-meta">${esc(meta.meta)}</div>` : ''}${play}</div>${controls}`;
    if (!editable) {
      const badge = document.createElement('span');
      badge.className = 'oc-rank-kind';
      badge.textContent = type;
      card.append(badge);
    }
    return card;
  }

  function renderType(type) {
    const container = containerFor(type);
    if (!container || !state.loaded) return;
    const order = state.editing ? state.draft[type] : state.baseline[type];
    const visible = order;
    const fragment = document.createDocumentFragment();
    container.dataset.editorLayout = state.editing ? mode : 'view';
    if(grouped()){
      renderGroups(type,fragment);
      container.replaceChildren(fragment);return;
    }
    visible.forEach((id, index) => {
      if (state.editing && mode==="list") fragment.append(makeDropGap(type, index));
      fragment.append(makeCard(type, id, index, state.editing));
    });
    if (state.editing && mode==="list") fragment.append(makeDropGap(type, visible.length));
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'oc-empty';
      empty.textContent = 'Топ пока пуст.';
      fragment.append(empty);
    }
    container.replaceChildren(fragment);
  }

  function renderAll() {
    if (!state.loaded || !isTopView()) return;
    state.applying = true;
    try { captureMetaFromDom();
      const scroll = ['OP', 'ED'].map(type => containerFor(type)?.scrollTop || 0);
      renderType('OP'); renderType('ED'); updateToolbar(); syncWorkspace();
      ['OP', 'ED'].forEach((type, index) => { if (containerFor(type)) containerFor(type).scrollTop = scroll[index]; });
    }
    finally { requestAnimationFrame(() => { state.applying = false; }); }
  }

  function scheduleRender() {
    clearTimeout(state.rerenderTimer);
    state.rerenderTimer = setTimeout(() => { if (!state.applying && !state.drag) renderAll(); }, 0);
  }

  function pushUndo() {
    state.undo.push(copyDraft(state.draft));
    if (state.undo.length > 40) state.undo.shift();
    state.redo = [];
  }

  function setDraft(next, record = true) {
    if (record) pushUndo();
    state.draft = copyDraft(next);
    persistDraft(); renderAll();
  }

  function place(type, id, target, confirmed=false) {
    id=String(id);
    const next = copyDraft(state.draft,true), order=next[type], from=order.indexOf(id);
    if(state.key!==normalize(viewedUser()))return false;
    if(!id || !Number.isInteger(Number(target)) || Number(target)<1 || !state.editing || !isOwnProfile())return false;
    const pos=Math.min(100,Number(target))-1;
    if(from<0 && order.length>=100 && !confirmed){
      confirmReplacement(type,id,pos+1);return false;
    }
    if(grouped()){
      const slots=board(type);
      if(from>=0)slots[slots.indexOf(id)]=null;
      if(slots[pos]){
        const group=ranges().find(r=>pos>=r.start && pos<r.end);
        let gap=slots.indexOf(null,pos);
        const earlier=slots.lastIndexOf(null,pos);
        if((gap<0||gap>=group.end)&&earlier>=group.start)gap=earlier;
        if(gap<0&&earlier>=0)gap=earlier;
        if(gap<0)slots.pop();else slots.splice(gap,1);
        slots.splice(pos,0,id);
      }else slots[pos]=id;
      saveBoard(type,slots);
    }else{
      if(from>=0)order.splice(from,1);
      order.splice(pos,0,id);
      if(order.length>100)order.pop();
      if(from<0){
        const vacancies=Array.from({length:100},(_,i)=>i).filter(i=>!next.places[type].includes(i));
        const free=vacancies.find(i=>i>=pos)??vacancies.at(-1);
        if(free!==undefined)next.places[type].push(free);
        next.places[type].sort((a,b)=>a-b);
      }
      setDraft(next);
    }
    return true;
  }

  function move(type, id, offset) {
    const next = copyDraft(state.draft), order = next[type].slice();
    const from = order.indexOf(String(id)), to = from + offset;
    if (from < 0 || to < 0 || to >= order.length) return;
    const [item] = order.splice(from, 1); order.splice(to, 0, item); next[type] = order; setDraft(next);
  }

  function remove(type, id) {
    const slots=board(type),index=slots.indexOf(String(id));
    if(index>=0){slots[index]=null;saveBoard(type,slots);}
  }

  function undo() {
    if (!state.editing || !state.undo.length) return;
    state.redo.push(copyDraft(state.draft)); state.draft = state.undo.pop(); persistDraft(); renderAll();
  }
  function redo() {
    if (!state.editing || !state.redo.length) return;
    state.undo.push(copyDraft(state.draft)); state.draft = state.redo.pop(); persistDraft(); renderAll();
  }
  function resetDraft() {
    if (!state.editing || !dirty() || !window.confirm('Отменить все несохранённые изменения?')) return;
    state.undo.push(copyDraft(state.draft)); state.redo = []; state.draft = copyDraft(state.baseline); clearLocalDraft(); renderAll();
  }

  async function clearTop(button) {
    if (!state.loaded || !state.editing || !isOwnProfile() || state.saving) return;
    const type = activeType();
    if (!window.confirm(`Обнулить весь топ ${type}? Порядок и закрепления будут удалены сразу. Пометки кандидатов и оценки сохранятся; другой топ останется на месте.`)) return;
    const previous = copyDraft(state.draft);
    const next = copyDraft(previous); next[type] = [];
    setDraft(next); state.selected = null;
    const saved = await saveCurrent(button, { clearType: type });
    if (!saved) { state.draft = previous; persistDraft(); renderAll(); }
    else { state.candidateQuery = ''; state.candidateFilter = 'available'; void refreshCandidates(); }
  }

  async function loadSaved(user, force = false) {
    const key = normalize(user);
    if (!key || state.loading || (!force && state.loaded && state.key === key)) return;
    state.loading = true;
    try {
      captureMetaFromDom();
      const tools = await firebaseTools();
      const ref = tools.doc(tools.db, 'manualRanks', key);
      const [snap] = await Promise.all([
        tools.getDoc(ref).catch(() => tools.getDocFromCache(ref)),
        loadUserScores(user, tools)
      ]);
      const row = snap.exists() ? snap.data() || {} : {};
      const saved = isVisibleManualTop(row)
        ? { OP: uniqueIds(row.OP || row.manualOP), ED: uniqueIds(row.ED || row.manualED) }
        : { OP: [], ED: [] };
      state.user = user; state.key = key; const layout=readSetting('layout:'+key,null);
      state.baseline = layout && fingerprint(layout)===fingerprint(saved) ? copyDraft(layout) : copyDraft(saved);
      let local = isOwnProfile() ? readLocalDraft(key) : null;
      if (local && fingerprint(local) === fingerprint(saved)) {
        clearLocalDraft();
        local = null;
      }
      state.draft = local || copyDraft(state.baseline); state.undo = []; state.redo = []; state.loaded = true;
      await loadCatalog([...state.baseline.OP, ...state.baseline.ED, ...state.draft.OP, ...state.draft.ED]);
      state.editing = isEditing() && isOwnProfile(); renderAll();
      if (local && dirty() && state.editing) toast('Несохранённый черновик топа восстановлен.', 'success');
    } catch (error) {
      console.error('Top-100 editor load failed', error); toast('Не удалось загрузить сохранённый топ-100.', 'error');
    } finally {
      state.loading = false;
      if (state.loaded && state.key === key) void backupCurrentTop();
    }
  }

  async function saveCurrent(button, options = {}) {
    if (state.saving || !state.loaded || !isOwnProfile()) return;
    state.saving = true;
    const oldText = button?.textContent || 'Сохранить';
    if (button) { button.disabled = true; button.textContent = 'Сохраняю…'; }
    try {
      const db = window.OPED_DB;
      if (!db?.saveManualRanks) throw new Error('Firebase ещё не готов.');
      const initial = copyDraft(state.draft);
      const payload = cloneOrder(initial);
      if (options.clearType) {
        payload.manualCreated = Boolean(payload.OP.length || payload.ED.length);
        payload[`pins${options.clearType}`] = [];
      }
      const result = await db.saveManualRanks(state.user, { ...payload, expectedOrder: cloneOrder(state.baseline) });
      if (result?.pending) {
        persistDraft();
        toast('Топ-100 сохранён в браузере и ждёт отправки.', 'success');
        return true;
      }
      const verified = cloneOrder(payload);
      state.baseline = initial; rememberLayout();
      if(fingerprint(initial)===fingerprint(state.draft)){state.undo=[];state.redo=[];}
      persistDraft();renderAll();
      document.dispatchEvent(new CustomEvent('oc:top100-saved', { detail: { user: state.user, OP: verified.OP.slice(), ED: verified.ED.slice(), editorV2: true } }));
      toast(options.clearType ? 'Топ обнулён. Помеченные кандидаты остались в корзинах.' : 'Топ-100 сохранён и сразу применён ✓', 'success');
      return true;
    } catch (error) {
      console.error('Top-100 editor save failed', error); toast(error?.message || 'Не удалось сохранить топ-100.', 'error');
      return false;
    } finally {
      state.saving = false;
      if (button) { button.disabled = false; button.textContent = oldText; }
      updateToolbar();
    }
  }

  function makeDropGap(type, index) {
    const gap = document.createElement('button');
    gap.type = 'button'; gap.className = 'oc-workspace-drop-gap'; gap.dataset.workspaceGap = String(index); gap.dataset.type = type;
    gap.setAttribute('aria-label', `Вставить песню перед местом ${index + 1}`);
    gap.textContent = 'Вставить сюда'; return gap;
  }

  function insertDraftGap(type, id, gap) {
    if (!state.editing || !isOwnProfile() || !['OP','ED'].includes(type)) return;
    const entry = state.catalog.get(String(id));
    if (entry && entry.type !== type) return;
    const order = state.draft[type];
    const from = order.indexOf(String(id));
    if(grouped())return place(type,id,gap+1);
    const cleanGap = Math.max(0, Math.min(order.length, Math.round(Number(gap) || 0)));
    const target = cleanGap - (from >= 0 && from < cleanGap ? 1 : 0);
    if (from === target) return;
    return place(type, id, target + 1);
  }

  function insertWorkspaceAtPlace(type, id, rank) {
    const order = state.draft[type];
    if (!order || !Number.isInteger(rank)) return false;
    const from = order.indexOf(String(id));
    if(grouped())return place(type,id,rank);
    const max = Math.min(100, order.length + Number(from < 0));
    if (rank < 1 || rank > max) return false;
    return insertDraftGap(type, id, rank - 1 + Number(from >= 0 && from < rank - 1));
  }

  function updateWorkspaceRankForm(panel = document.querySelector('.oc-workspace-candidates')) {
    if (!panel) return;
    const form = panel.querySelector('.oc-workspace-rank');
    const type = activeType();
    const picked = state.selected?.type === type ? state.selected.id : '';
    const order = state.draft[type];
    const input = form.elements.namedItem('rank');
    const maximum = grouped()?100:Math.min(100, order.length + Number(!picked || !order.includes(picked)));
    input.max = Math.max(1, maximum);
    if (!input.value || Number(input.value) > maximum) input.value = input.max;
    input.disabled = !picked;
    form.querySelector('button').disabled = !picked;
    form.querySelector('output').textContent = picked ? metaFor(type, picked).title : '';
  }

  function ensureWorkspace() {
    let workspace = document.querySelector('.oc-top100-workspace');
    if (workspace) {
      const duel = profilePanel()?.querySelector('#oc-profile-top-duel');
      if (duel && workspace.contains(duel)) workspace.before(duel);
      return workspace;
    }
    const columns = profilePanel()?.querySelector('.oc-profile-columns');
    if (!columns) return null;
    workspace = document.createElement('div'); workspace.className = 'oc-top100-workspace';
    const panel = document.createElement('aside'); panel.className = 'oc-workspace-candidates';
    panel.innerHTML = `<header><h2>Кандидаты</h2><span data-workspace-count></span></header>
      <div class="oc-workspace-filters" aria-label="Источник песен"><button type="button" data-workspace-filter="available" aria-pressed="true">Кандидаты</button><button type="button" data-workspace-filter="all" aria-pressed="false">Поиск песен</button></div>
      <input class="oc-workspace-search" type="search" placeholder="Песня, аниме, исполнитель…" aria-label="Поиск кандидатов" autocomplete="off">
      <div class="oc-workspace-candidate-list"></div>
      <form class="oc-workspace-rank">
        <label for="oc-workspace-target-rank">Место</label>
        <input id="oc-workspace-target-rank" name="rank" type="number" min="1" max="100" step="1" inputmode="numeric" required disabled>
        <button type="submit" class="oc-soft-btn" disabled>Поставить</button>
        <output></output>
      </form>`;
    columns.before(workspace); workspace.append(panel, columns);
    const topbar = document.querySelector('.oc-topbar');
    if (topbar && typeof ResizeObserver === 'function') {
      new ResizeObserver(() => {
        workspace.style.setProperty('--oc-top100-dock-top', `${Math.ceil(topbar.getBoundingClientRect().height + 5)}px`);
      }).observe(topbar);
    }
    panel.querySelector('.oc-workspace-rank').addEventListener('submit', event => {
      event.preventDefault();
      const type = activeType();
      const selection = state.selected;
      if (selection?.type !== type) return;
      const rank = event.currentTarget.elements.namedItem('rank').valueAsNumber;
      if (!insertWorkspaceAtPlace(type, selection.id, rank)) return;
      const card = [...(containerFor(type)?.querySelectorAll('[data-top100-id]') || [])]
        .find(node => node.dataset.top100Id === selection.id);
      card?.scrollIntoView({ block: 'nearest' });
      card?.focus({ preventScroll: true });
    });
    panel.querySelector('.oc-workspace-search').addEventListener('input', event => {
      state.candidateQuery = event.target.value; state.candidateLimit = 40;
      state.candidateRequest += 1; clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => void refreshCandidates(), 250);
    });
    panel.addEventListener('click', event => {
      const filter = event.target.closest('[data-workspace-filter]');
      if (filter) {
        state.candidateFilter = filter.dataset.workspaceFilter; state.candidateQuery = ''; state.candidateLimit = 40; state.selected = null;
        panel.querySelector('.oc-workspace-search').value = ''; clearTimeout(state.searchTimer);
        void refreshCandidates(); return;
      }
      const more = event.target.closest('[data-workspace-more]');
      if (more) { state.candidateLimit += 40; renderCandidates(); return; }
      const retry = event.target.closest('[data-workspace-retry]');
      if (retry) { state.candidateLoadedKey = ''; void refreshCandidates(); return; }
      const card = event.target.closest('[data-workspace-candidate]');
      if (!card || !state.editing) return;
      selectWorkspaceSong(activeType(), card.dataset.workspaceCandidate);
      if (event.target.closest('[data-workspace-add]')) insertDraftGap(activeType(), card.dataset.workspaceCandidate, grouped()?(board(activeType()).includes(null)?board(activeType()).indexOf(null):99):state.draft[activeType()].length);
    });
    panel.addEventListener('dblclick', event => {
      const card = event.target.closest('[data-workspace-candidate]');
      if (card && !event.target.closest('button')) insertDraftGap(activeType(), card.dataset.workspaceCandidate, grouped()?(board(activeType()).includes(null)?board(activeType()).indexOf(null):99):state.draft[activeType()].length);
    });
    return workspace;
  }

  function selectWorkspaceSong(type, id) {
    state.selected = { type, id:String(id) };
    document.querySelectorAll('[data-workspace-candidate],.oc-top100-editor-card').forEach(card => {
      const selected = clean(card.dataset.workspaceCandidate || card.dataset.top100Id) === String(id) && (card.dataset.type || activeType()) === type;
      card.classList.toggle('oc-workspace-selected', selected);
      if (card.hasAttribute('data-workspace-candidate')) card.setAttribute('aria-pressed', String(selected));
    });
    updateWorkspaceRankForm();
  }

  function candidateTerms(entry) {
    return [entry.title, entry.anime, ...(entry.alternativeTitles || []), ...(entry.performers || [])].join(' ').toLocaleLowerCase('ru').replace(/ё/g,'е');
  }

  function candidateRows(type) {
    const prioritized = new Set((window.OC_APP_BRIDGE?.top100Meta?.(type)?.candidates || []).map(String));
    returned(type).forEach(id=>prioritized.add(id));
    const added = new Set(state.draft[type]);
    const q = clean(state.candidateQuery).toLocaleLowerCase('ru').replace(/ё/g,'е');
    if (state.candidateFilter === 'all' && !q) return [];
    return [...state.catalog.values()].filter(entry => entry.type === type && !added.has(String(entry.id)))
      .filter(entry => state.candidateFilter === 'all' || prioritized.has(String(entry.id)))
      .filter(entry => !q || candidateTerms(entry).includes(q))
      .sort((a,b) => Number(prioritized.has(String(b.id))) - Number(prioritized.has(String(a.id))) || (state.scores.get(String(b.id)) ?? -1) - (state.scores.get(String(a.id)) ?? -1) || clean(a.title).localeCompare(clean(b.title),'ru',{numeric:true}));
  }

  function renderCandidates() {
    const panel = document.querySelector('.oc-workspace-candidates'); if (!panel) return;
    const list = panel.querySelector('.oc-workspace-candidate-list'), scroll = list.scrollTop;
    updateWorkspaceRankForm(panel);
    panel.querySelectorAll('[data-workspace-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.workspaceFilter === state.candidateFilter)));
    const searchMode = state.candidateFilter === 'all';
    panel.querySelector('h2').textContent = searchMode ? 'Поиск песен' : 'Кандидаты';
    const input = panel.querySelector('.oc-workspace-search');
    input.placeholder = searchMode ? 'Найти в каталоге: песня, аниме, исполнитель…' : 'Найти среди кандидатов…';
    input.setAttribute('aria-label', searchMode ? 'Поиск по всему каталогу' : 'Поиск кандидатов');
    const type = activeType(), rows = candidateRows(type);
    panel.querySelector('[data-workspace-count]').textContent = `${rows.length} доступно`;
    if (state.candidateLoading) { list.innerHTML = '<div class="oc-empty">Загружаю кандидатов…</div>'; return; }
    if (state.candidateError) { list.innerHTML = '<div class="oc-empty">Не удалось загрузить кандидатов.<br><button type="button" data-workspace-retry>Повторить</button></div>'; return; }
    list.innerHTML = rows.slice(0,state.candidateLimit).map(entry => {
      const id = String(entry.id), meta = metaFor(type,id), selected = state.selected?.type === type && state.selected?.id === id;
      return `<article class="oc-workspace-candidate${selected?' oc-workspace-selected':''}" data-workspace-candidate="${esc(id)}" data-type="${type}" role="button" tabindex="0" aria-pressed="${selected}">${meta.image?`<img class="oc-track-image" style="--oc-cover-y:${meta.coverPositionY}%" src="${esc(meta.image)}" alt="" loading="lazy" decoding="async">`:`<span class="oc-workspace-noimage">${type}</span>`}<div><strong>${esc(meta.title)}</strong><small>${esc([entry.anime,meta.meta,...(entry.performers || [])].filter(Boolean).join(' · '))}</small><button type="button" class="oc-top100-play" data-top100-video="${esc(id)}" aria-label="Смотреть ${esc(meta.title)}">▶</button></div><button type="button" data-workspace-add aria-label="Добавить ${esc(meta.title)}">+</button><button type="button" class="oc-top100-drag-handle" aria-label="Перетащить ${esc(meta.title)}">⋮⋮</button></article>`;
    }).join('') || `<div class="oc-empty">${searchMode ? (clean(state.candidateQuery) ? 'В каталоге ничего не найдено.' : 'Введи название песни, аниме или исполнителя для поиска по каталогу.') : (clean(state.candidateQuery) ? 'Среди кандидатов ничего не найдено.' : 'Доступных кандидатов пока нет. Пометь песни кандидатами в их карточках.')}</div>`;
    if (rows.length > state.candidateLimit) list.insertAdjacentHTML('beforeend','<button type="button" data-workspace-more>Показать ещё 40</button>');
    list.scrollTop = scroll;
  }

  async function refreshCandidates() {
    if (!state.editing || !isOwnProfile()) return;
    const request = ++state.candidateRequest, key = state.key, type = activeType();
    state.candidateLoading = true; state.candidateError = ''; renderCandidates();
    try {
      mergeLiveCatalog();
      if (state.candidateFilter === 'all') {
        if (clean(state.candidateQuery)) {
          state.catalogSearch ||= window.OC_CATALOG_CACHE.load().catch(error => { state.catalogSearch = null; throw error; });
          mergeLiveCatalog(await state.catalogSearch);
        }
      } else {
        const ids = window.OC_APP_BRIDGE?.top100Meta?.(type)?.candidates || [];
        await loadCatalog([...ids,...returned(type)]);
      }
      if (request !== state.candidateRequest || key !== state.key || !state.editing) return;
      state.candidateLoadedKey = `${key}|${type}`;
    } catch(error) {
      if (request !== state.candidateRequest || key !== state.key) return;
      state.candidateError = error?.message || 'Ошибка загрузки';
    } finally {
      if (request === state.candidateRequest && key === state.key) { state.candidateLoading = false; renderCandidates(); }
    }
  }

  function syncWorkspace() {
    const workspace = ensureWorkspace(); if (!workspace) return;
    const enabled = state.editing && state.loaded && isOwnProfile() && isTopView();
    workspace.classList.toggle('editing', enabled);
    if(enabled)modeControls(workspace);
    const total = document.querySelector('.oc-rank-total');
    if (total) total.textContent = currentOrder().length + ' / 100';
    profilePanel()?.classList.toggle('oc-top100-workspace-editing', enabled);
    if (!enabled) { state.candidateRequest += 1; state.candidateLoading = false; return; }
    renderCandidates();
    if (state.candidateLoadedKey !== `${state.key}|${activeType()}` && !state.candidateLoading && !state.candidateError) void refreshCandidates();
  }

  document.addEventListener('click', event => {
    if (event.target.closest?.('.oc-profile-top-type-btn')) { state.selected = null; state.candidateLimit = 40; setTimeout(() => syncWorkspace(),0); return; }
    if (!state.editing || !isOwnProfile()) return;
    const gap = event.target.closest?.('[data-workspace-gap]');
    if (gap) {
      event.preventDefault();
      if (state.selected?.type === gap.dataset.type) insertDraftGap(gap.dataset.type,state.selected.id,Number(gap.dataset.workspaceGap));
      else toast('Сначала выбери кандидата или песню в топе.');
      return;
    }
    const card = event.target.closest?.('.oc-top100-editor-card');
    if (card && !event.target.closest('button')) selectWorkspaceSong(card.dataset.type,card.dataset.top100Id);
  });
  document.addEventListener('keydown', event => {
    const card = event.target.closest?.('[data-workspace-candidate],.oc-top100-editor-card');
    if (state.editing && card && event.target === card && ['Enter',' '].includes(event.key)) { event.preventDefault(); selectWorkspaceSong(card.dataset.type,card.dataset.workspaceCandidate || card.dataset.top100Id); }
  });

  function ensureToolbar() {
    if (document.querySelector('.oc-top100-toolbar')) return;
    const columns = document.querySelector('#oc-profile-panel .oc-profile-columns');
    if (!columns) return;
    const toolbar = document.createElement('div'); toolbar.className = 'oc-top100-toolbar';
    toolbar.innerHTML = `<div class="oc-top100-toolbar-type"></div><div class="oc-top100-search-wrap"><input id="oc-top100-search" type="search" placeholder="Найти в топе…" autocomplete="off"><div id="oc-top100-search-results" class="oc-top100-search-results" hidden></div></div><div class="oc-top100-jump"><input id="oc-top100-jump" type="number" min="1" max="100" placeholder="№"><button type="button" data-top100-jump>Перейти</button></div><div class="oc-top100-history-actions"><button type="button" data-top100-undo title="Отменить">↶</button><button type="button" data-top100-redo title="Вернуть">↷</button><button type="button" data-top100-reset>Сбросить</button><button type="button" data-top100-clear>Обнулить</button></div><span class="oc-top100-dirty" data-top100-dirty>Сохранено</span><div class="oc-top100-extra"><button type="button" data-top100-history>История</button><button type="button" data-top100-compare>Сравнить</button></div><div class="oc-top100-toolbar-save"></div>`;
    const actions = profilePanel().querySelector('.oc-manual-actions');
    if (actions) actions.after(toolbar);
    else columns.before(toolbar);
    const heading = document.createElement('strong');
    heading.className = 'oc-rank-heading';
    toolbar.prepend(heading);
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'oc-rank-more';
    more.textContent = 'Ещё';
    more.setAttribute('aria-expanded', 'false');
    more.onclick = () => more.setAttribute('aria-expanded', String(toolbar.classList.toggle('show-more')));
    toolbar.querySelector('.oc-top100-toolbar-save').before(more);
    const total = document.createElement('span');
    total.className = 'oc-rank-total';
    toolbar.querySelector('.oc-top100-toolbar-type').after(total);
    for (const [section, label] of [['candidates','Кандидаты'], ['duel','Дуэли']]) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = label;
      toggle.dataset.rankPanel = section;
      toggle.setAttribute('aria-controls', 'oc-profile-top-' + section);
      toggle.onclick = () => {
        const panel = document.getElementById(toggle.getAttribute('aria-controls'));
        panel?.querySelector('summary')?.click();
        if (panel?.querySelector('details[open]')) panel.scrollIntoView({block:'nearest'});
      };
      toolbar.querySelector('.oc-top100-extra').append(toggle);
    }
    const statusGroup = document.createElement('div'); statusGroup.className = 'oc-top100-save-status';
    const dirtyMarker = toolbar.querySelector('[data-top100-dirty]');
    dirtyMarker.before(statusGroup); statusGroup.append(dirtyMarker);
    const backupMarker = document.createElement('span');
    backupMarker.className = 'oc-top100-backup-status'; backupMarker.dataset.top100BackupStatus = '';
    backupMarker.setAttribute('role', 'status'); backupMarker.setAttribute('aria-live', 'polite');
    backupMarker.innerHTML = '<span class="oc-top100-backup-icon" aria-hidden="true">◌</span><span data-top100-backup-text>Автокопия каждые 5 минут</span>';
    statusGroup.append(backupMarker);
    const localHistory = document.createElement('button'); localHistory.type = 'button';
    localHistory.dataset.top100LocalHistory = ''; localHistory.textContent = 'Копии в браузере';
    toolbar.querySelector('.oc-top100-extra').append(localHistory);
    localHistory.addEventListener('click', openLocalHistory);
    updateBackupStatus();
    const switcher = document.querySelector('.oc-profile-top-type-switch'); if (switcher) toolbar.querySelector('.oc-top100-toolbar-type').append(switcher);
    const edit = editButton(), save = saveButton();
    if (edit) toolbar.querySelector('.oc-top100-toolbar-save').append(edit);
    if (save) toolbar.querySelector('.oc-top100-toolbar-save').append(save);
    toolbar.querySelector('[data-top100-undo]').addEventListener('click', undo);
    toolbar.querySelector('[data-top100-redo]').addEventListener('click', redo);
    toolbar.querySelector('[data-top100-reset]').addEventListener('click', resetDraft);
    toolbar.querySelector('[data-top100-clear]').addEventListener('click', event => void clearTop(event.currentTarget));
    toolbar.querySelector('[data-top100-history]').addEventListener('click', () => void openHistory());
    toolbar.querySelector('[data-top100-compare]').addEventListener('click', () => void openCompare());
    toolbar.querySelector('[data-top100-jump]').addEventListener('click', () => jumpTo(toolbar.querySelector('#oc-top100-jump').value));
    toolbar.querySelector('#oc-top100-jump').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); jumpTo(event.target.value); } });
    toolbar.querySelector('#oc-top100-search').addEventListener('input', renderSearch);
    toolbar.querySelector('#oc-top100-search-results').addEventListener('click', event => {
      const button = event.target.closest('[data-top100-search-place]'); if (!button) return;
      jumpTo(button.dataset.top100SearchPlace); toolbar.querySelector('#oc-top100-search-results').hidden = true;
    });
  }

  function activeType() { return document.querySelector('.oc-profile-top-type-btn.active')?.dataset.type === 'ED' ? 'ED' : 'OP'; }
  function currentOrder(type = activeType()) { return state.editing ? state.draft[type] : state.baseline[type]; }

  function jumpTo(place) {
    const index = Math.max(1, Math.min(100, Math.round(Number(place) || 1))) - 1;
    const card = containerFor(activeType())?.querySelector(`[data-place="${index}"],[data-workspace-gap="${index}"].oc-bucket-free`);
    card?.scrollIntoView({ behavior: 'smooth', block: 'center' }); card?.classList.add('oc-top100-flash');
    setTimeout(() => card?.classList.remove('oc-top100-flash'), 1500);
  }

  function renderSearch() {
    const input = document.querySelector('#oc-top100-search'), results = document.querySelector('#oc-top100-search-results');
    if (!input || !results || !state.loaded) return;
    const q = clean(input.value).toLocaleLowerCase('ru');
    if (!q) { results.hidden = true; results.innerHTML = ''; return; }
    const type = activeType();
    const rows = currentOrder(type).map((id, index) => ({ place:(grouped()?positions(state.draft,type)[index]:index) + 1, title:metaFor(type, id).title })).filter(row => row.title.toLocaleLowerCase('ru').includes(q)).slice(0, 8);
    results.innerHTML = rows.map(row => `<button type="button" data-top100-search-place="${row.place}"><strong>№${row.place}</strong><span>${esc(row.title)}</span></button>`).join('');
    results.hidden = !rows.length;
  }

  function updateToolbar() {
    ensureToolbar();
    const toolbar = document.querySelector('.oc-top100-toolbar'); if (!toolbar) return;
    state.editing = isEditing() && isOwnProfile();
    toolbar.querySelector('.oc-rank-heading').textContent = state.editing ? 'Редактор' : 'Топ-100';
    toolbar.classList.toggle('editing', state.editing); toolbar.classList.toggle('dirty', dirty());
    const marker = toolbar.querySelector('[data-top100-dirty]'); if (marker) marker.textContent = dirty() ? 'Черновик сохранён · не опубликовано' : 'Все изменения сохранены';
    const undoButton = toolbar.querySelector('[data-top100-undo]'), redoButton = toolbar.querySelector('[data-top100-redo]'), resetButton = toolbar.querySelector('[data-top100-reset]');
    if (undoButton) undoButton.disabled = !state.editing || !state.undo.length;
    if (redoButton) redoButton.disabled = !state.editing || !state.redo.length;
    if (resetButton) resetButton.disabled = !state.editing || !dirty();
    const clearButton = toolbar.querySelector('[data-top100-clear]');
    if (clearButton) clearButton.disabled = !state.editing || state.saving || !state.loaded;
    const save = saveButton(); if (save) { save.classList.toggle('active', state.editing && dirty()); save.disabled = !isOwnProfile() || state.saving; }
    updateBackupStatus();
  }

  function handleEditState() {
    const now = isEditing() && isOwnProfile();
    if (now === state.editing && state.loaded) { renderAll(); return; }
    state.editing = now;
    if (now) {
      state.draft = readLocalDraft(state.key) || copyDraft(state.baseline); state.undo = []; state.redo = []; renderAll();
    } else {
      state.draft = copyDraft(state.baseline); state.undo = []; state.redo = []; clearLocalDraft(); renderAll();
    }
  }

  function modalRoot(kind) {
    document.querySelector('.oc-top100-modal')?.remove();
    const modal = document.createElement(kind === 'video' ? 'dialog' : 'div');
    modal.className = 'oc-top100-modal';
    modal.dataset.kind = kind;
    modal.innerHTML = `<div class="oc-top100-dialog"><button type="button" class="oc-top100-modal-close" aria-label="Закрыть">×</button><div class="oc-top100-modal-body"></div></div>`;
    document.body.append(modal);
    if (kind === 'video') {
      modal.setAttribute('aria-label','Просмотр видео');
      modal.querySelector('button').innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
      modal.addEventListener('close', () => modal.remove(), {once:true});
      modal.showModal();
    }
    modal.addEventListener('click', event => {
      if (event.target === modal || event.target.closest('.oc-top100-modal-close')) kind === 'video' ? modal.close() : modal.remove();
    });
    return modal;
  }

  function safeExternalUrl(value) {
    try { const parsed = new URL(clean(value)); return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : ''; } catch (_) { return ''; }
  }
    function getDirectVideoType(url) {
      const href = safeExternalUrl(url);
      if (!href) return '';
      try {
        const parsed = new URL(href);
        const text = `${parsed.pathname} ${parsed.search}`.toLowerCase();
        if (/\.webm(?:$|[?#&\s])/.test(text) || text.includes('.webm')) return 'video/webm';
        if (/\.mp4(?:$|[?#&\s])/.test(text) || text.includes('.mp4')) return 'video/mp4';
        if (/\.ogg(?:$|[?#&\s])/.test(text) || text.includes('.ogv')) return 'video/ogg';
      } catch (e) {}
      return '';
    }

    function getVkVideoEmbedUrl(parsed, autoplay = false) {
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      const domains = ['vk.com', 'vkvideo.ru', 'vk.ru'];
      if (!domains.some(domain => host === domain || host.endsWith(`.${domain}`))) return '';

      const buildEmbedUrl = (ownerId, videoId, hash = '', hd = '2') => {
        if (!/^-?\d+$/.test(ownerId) || !/^\d+$/.test(videoId)) return '';
        const embed = new URL('https://vk.com/video_ext.php');
        embed.searchParams.set('oid', ownerId);
        embed.searchParams.set('id', videoId);
        if (hash && /^[a-z0-9_-]{1,200}$/i.test(hash)) embed.searchParams.set('hash', hash);
        embed.searchParams.set('hd', /^\d+$/.test(hd) ? hd : '2');
        if (autoplay) embed.searchParams.set('autoplay', '1');
        return embed.href;
      };

      if (parsed.pathname.toLowerCase() === '/video_ext.php') {
        return buildEmbedUrl(
          parsed.searchParams.get('oid') || '',
          parsed.searchParams.get('id') || '',
          parsed.searchParams.get('hash') || '',
          parsed.searchParams.get('hd') || '2'
        );
      }

      const candidates = [parsed.pathname, parsed.searchParams.get('z') || '', parsed.hash || ''];
      for (const candidate of candidates) {
        let decoded = candidate;
        try { decoded = decodeURIComponent(candidate); } catch (e) {}
        const match = decoded.match(/(?:video|clip)(-?\d+)_(\d+)/i);
        if (match) return buildEmbedUrl(match[1], match[2]);
      }
      return '';
    }

    function getVideoEmbedUrl(url) {
      const href = safeExternalUrl(url);
      if (!href || getDirectVideoType(href)) return '';
      try {
        const parsed = new URL(href);
        const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
        const vkEmbed = getVkVideoEmbedUrl(parsed, true);
        if (vkEmbed) return vkEmbed;
        if (host === 'youtu.be') {
          const id = parsed.pathname.split('/').filter(Boolean)[0];
          return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
        }
        if ((host === 'youtube.com' || host.endsWith('.youtube.com'))) {
          if (parsed.pathname.startsWith('/embed/')) return `${parsed.origin}${parsed.pathname}?autoplay=1&rel=0`;
          if (parsed.pathname.startsWith('/shorts/')) {
            const id = parsed.pathname.split('/').filter(Boolean)[1];
            return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
          }
          const id = parsed.searchParams.get('v');
          return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
        }
        if ((host === 'vimeo.com' || host.endsWith('.vimeo.com'))) {
          const id = parsed.pathname.split('/').filter(Boolean).find(part => /^\d+$/.test(part));
          return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1` : '';
        }
        if ((host === 'rutube.ru' || host.endsWith('.rutube.ru'))) {
          const parts = parsed.pathname.split('/').filter(Boolean);
          const idx = parts.findIndex(part => part === 'video');
          const id = idx >= 0 ? parts[idx + 1] : '';
          return id ? `https://rutube.ru/play/embed/${encodeURIComponent(id)}` : '';
        }
      } catch (e) {}
      return '';
    }

  async function showTopVideo(id) {
    const modal = modalRoot('video'), body = modal.querySelector('.oc-top100-modal-body');
    body.innerHTML = '<p>Загружаю видео…</p>';
    try {
      await loadCatalog([String(id)]);
      if (!modal.isConnected) return;
      const entry = state.catalog.get(String(id));
      const href = safeExternalUrl(entry?.link);
      const direct = getDirectVideoType(href), embed = getVideoEmbedUrl(href);
      const builtIn = window.AbobaPlayer?.isNaedist(href);
      const media = builtIn ? '<div data-aboba-mount></div>'
        : direct ? `<video class="oc-top100-video-player" controls autoplay playsinline preload="metadata" src="${esc(href)}"></video>`
        : embed ? `<iframe class="oc-top100-video-player" src="${esc(embed)}" title="Видео" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>`
        : '<p>Встроенный просмотр недоступен для этой ссылки.</p>';
      const title = clean(entry?.title) || 'Видео';
      const kind = entry?.type === 'ED' ? 'Эндинг' : entry?.type === 'OP' ? 'Опенинг' : 'Видео';
      const artists = Array.isArray(entry?.performers) ? entry.performers.filter(Boolean).join(', ') : '';
      const description = [entry?.songTitle, artists].filter(Boolean).join(' — ');
      const external = href ? `<a class="oc-preview-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer" aria-label="Открыть видео в новой вкладке" title="Открыть видео в новой вкладке"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M14 4h6v6m0-6L10 14m0-9H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/></svg><span>В новой вкладке</span></a>` : '';
      modal.setAttribute('aria-label', title);
      body.innerHTML = `<div class="oc-preview-head">
        <div class="oc-preview-text"><h2 title="${esc(title)}">${esc(title)}</h2>
          <div class="oc-preview-meta"><span class="oc-preview-kind" data-ed="${entry?.type === 'ED'}">${kind}</span>${entry?.year ? `<span>${esc(entry.year)}</span>` : ''}${description ? `<span class="oc-preview-credit" title="${esc(description)}">${esc(description)}</span>` : ''}</div>
        </div>${external}</div>
        ${href ? media : '<p>Ссылка на видео пока не добавлена.</p>'}`;
      const mount = body.querySelector('[data-aboba-mount]');
      if (mount) { mount.dataset.trackId = String(id); mount.dataset.shotTitle = title; }
      if (builtIn) window.AbobaPlayer.mount(body.querySelector('[data-aboba-mount]'), href, entry.type, 'oc-top100-video-player', window.OC_APP_BRIDGE?.managedCover?.(entry) || entry.fallbackImage || entry.image);
      if (!builtIn) modal.querySelector('.oc-top100-modal-close')?.focus();
    } catch (error) {
      if (modal.isConnected) body.innerHTML = `<p>${esc(error?.message || 'Не удалось загрузить видео.')}</p>`;
    }
  }


  const rowUser = row => clean(row.nickname || row.displayName || row.name || row.id);
  const rowOrder = (row, type) => uniqueIds(row?.[type] || row?.[`manual${type}`]);

  async function loadManualRows() {
    const tools = await firebaseTools();
    const snap = await tools.getDocs(tools.collection(tools.db, 'manualRanks'));
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(isVisibleManualTop);
  }

  async function openHistory() {
    const modal = modalRoot('history'), body = modal.querySelector('.oc-top100-modal-body');
    body.innerHTML = '<h2>История топ-100</h2><p class="oc-top100-muted">Загружаю сохранённые версии…</p>';
    try {
      const tools = await firebaseTools();
      const snap = await tools.getDoc(tools.doc(tools.db, 'manualRanks', state.key));
      const row = snap.exists() ? snap.data() || {} : {};
      const history = Array.isArray(row.history) ? row.history : [];
      body.innerHTML = `<div class="oc-top100-modal-head"><div><h2>История топ-100</h2><p>${esc(viewedUser())} · до ${MAX_HISTORY} предыдущих сохранений</p></div></div><div class="oc-top100-history-list">${history.length ? history.map((entry, index) => `<div class="oc-top100-history-row"><div><strong>${Number(entry.savedAtLocal) > 0 ? new Date(Number(entry.savedAtLocal)).toLocaleString('ru-RU') : 'Дата неизвестна'}</strong><span>OP: ${uniqueIds(entry.OP).length} · ED: ${uniqueIds(entry.ED).length}</span></div><button type="button" data-history-index="${index}" ${state.editing && isOwnProfile() ? '' : 'disabled'}>Восстановить</button></div>`).join('') : '<div class="oc-empty">Предыдущих версий пока нет. Они начнут сохраняться при следующем изменении топа.</div>'}</div>`;
      body.addEventListener('click', async event => {
        const button = event.target.closest('[data-history-index]');
        if (!button || !state.editing || !isOwnProfile()) return;
        const entry = history[Number(button.dataset.historyIndex)];
        if (!entry || !window.confirm('Восстановить эту версию в черновик? Текущий сохранённый топ изменится только после нажатия «Сохранить».')) return;
        button.disabled = true;
        try { await loadCatalog([...uniqueIds(entry.OP), ...uniqueIds(entry.ED)]); }
        catch (error) { button.disabled = false; toast('Не удалось загрузить песни этой версии. Попробуй ещё раз.', 'error'); return; }
        if (!modal.isConnected || !state.editing || !isOwnProfile()) return;
        setDraft({ OP: uniqueIds(entry.OP), ED: uniqueIds(entry.ED) });
        modal.remove();
        toast('Версия восстановлена в черновик. Проверь её и нажми «Сохранить».', 'success');
      });
    } catch (error) {
      body.innerHTML = `<h2>История топ-100</h2><div class="oc-top100-error">${esc(error?.message || 'Не удалось загрузить историю.')}</div>`;
    }
  }

  async function openLocalImages(copy, key) {
    const modal = modalRoot('local-images'), body = modal.querySelector('.oc-top100-modal-body');
    body.innerHTML = '<h2>Резервные картинки</h2><p>Загружаю PNG из браузера…</p>';
    const urls = [];
    const observer = new MutationObserver(() => {
      if (!modal.isConnected) { urls.forEach(url => URL.revokeObjectURL(url)); observer.disconnect(); }
    });
    observer.observe(document.body, { childList: true });
    try {
      const record = await window.OC_TOP100_BACKUP_IMAGES?.get(copy.imageKey, key);
      if (!modal.isConnected || !isOwnProfile() || normalize(viewedUser()) !== key) return;
      if (!record) throw new Error('PNG этой копии отсутствуют в браузере. Новая копия будет создана при следующей проверке.');
      body.innerHTML = `<h2>Резервные картинки</h2><p>${esc(new Date(copy.savedAt).toLocaleString('ru-RU'))} · PNG 3000×3000</p><div class="oc-top100-export-grid"></div>`;
      const grid = body.querySelector('.oc-top100-export-grid');
      if (!record.files.length) grid.textContent = 'В этой версии оба топа пусты.';
      for (const file of record.files) {
        const url = URL.createObjectURL(file.blob); urls.push(url);
        const card = document.createElement('div'); card.className = 'oc-top100-export-card';
        const img = document.createElement('img'); img.src = url; img.loading = 'lazy'; img.decoding = 'async';
        img.alt = `${file.type}: места ${file.from}–${file.to}`;
        const info = document.createElement('div'), title = document.createElement('strong'), link = document.createElement('a');
        title.textContent = img.alt; link.textContent = 'Скачать PNG'; link.href = url;
        link.download = `top100-${key}-${file.type.toLowerCase()}-${file.from}-${file.to}-${copy.savedAt}.png`;
        info.append(title, link); card.append(img, info); grid.append(card);
      }
    } catch (error) { if (modal.isConnected) body.textContent = error?.message || 'Не удалось открыть резервные PNG.'; }
  }

  function openLocalHistory() {
    if (!isOwnProfile()) return;
    const key = normalize(viewedUser());
    const modal = modalRoot('local-history'), body = modal.querySelector('.oc-top100-modal-body');
    try {
      const copies = readLocalBackups(key);
      const canRestore = state.loaded && state.key === key && !state.loading && !state.saving;
      body.innerHTML = `<div class="oc-top100-modal-head"><div><h2>Копии в браузере</h2><p>${esc(viewedUser())} · до ${MAX_LOCAL_BACKUPS} версий · только на этом устройстве и в этом браузере</p><p>Копии содержат порядок треков и PNG 3000×3000. Проверка каждые 5 минут. Старые копии могут содержать только порядок.</p></div></div><div class="oc-top100-history-list">${copies.length ? copies.map((copy, index) => `<div class="oc-top100-history-row"><div><strong>${esc(new Date(copy.savedAt).toLocaleString('ru-RU'))}</strong><span>OP: ${uniqueIds(copy.OP).length} · ED: ${uniqueIds(copy.ED).length} · ${copy.source === 'draft' ? 'черновик' : 'сохранённый топ'} · ${copy.imageKey ? `${Number(copy.imageCount) || 0} PNG` : 'без PNG'}</span></div><div class="oc-top100-local-history-actions">${copy.imageKey ? `<button type="button" data-local-images-index="${index}">Картинки</button>` : ''}<button type="button" data-local-history-index="${index}" ${canRestore ? '' : 'disabled'}>Восстановить</button></div></div>`).join('') : '<div class="oc-empty">Копий пока нет. Первая появится после загрузки твоего топа.</div>'}</div>`;
      body.addEventListener('click', async event => {
        const imageButton = event.target.closest('[data-local-images-index]');
        if (imageButton) {
          const copy = copies[Number(imageButton.dataset.localImagesIndex)];
          if (copy && isOwnProfile() && normalize(viewedUser()) === key) void openLocalImages(copy, key);
          return;
        }
        const button = event.target.closest('[data-local-history-index]');
        if (!button || !canBackUp(key)) return;
        const copy = copies[Number(button.dataset.localHistoryIndex)];
        if (!copy || !window.confirm('Восстановить локальную копию OP и ED в черновик? Топ на сайте изменится только после нажатия «Сохранить».')) return;
        button.disabled = true;
        let catalogMissing = false;
        try { await loadCatalog([...uniqueIds(copy.OP), ...uniqueIds(copy.ED)]); }
        catch (_) { catalogMissing = true; }
        if (!modal.isConnected || !canBackUp(key)) return;
        state.editing = true; editButton()?.classList.add('active');
        setDraft(copy); modal.remove();
        toast(`Копия восстановлена в черновик. Проверь порядок и нажми «Сохранить».${catalogMissing ? ' Названия некоторых песен загрузятся при подключении к сети.' : ''}`, 'success');
      });
    } catch (error) {
      body.innerHTML = `<h2>Копии в браузере</h2><div class="oc-top100-error">${esc(error?.message || 'Не удалось прочитать локальные копии.')}</div>`;
    }
  }

  async function openCompare() {
    const modal = modalRoot('compare'), body = modal.querySelector('.oc-top100-modal-body');
    body.innerHTML = '<h2>Сравнение топов</h2><p class="oc-top100-muted">Загружаю профили…</p>';
    try {
      const rows = await loadManualRows();
      const users = [...new Set(rows.map(rowUser).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true, sensitivity: 'base' }));
      if (users.length < 2) throw new Error('Для сравнения нужно хотя бы два сохранённых топа.');
      const byUser = user => rows.find(row => normalize(row.nicknameKey || rowUser(row)) === normalize(user));
      const current = users.find(user => normalize(user) === normalize(viewedUser())) || users[0];
      const other = users.find(user => normalize(user) !== normalize(current)) || users[1];
      body.innerHTML = `<div class="oc-top100-modal-head"><div><h2>Сравнение топов</h2><p>Совпадения, расхождения по местам и уникальные позиции.</p></div></div><div class="oc-top100-compare-controls"><select id="oc-top100-compare-a">${users.map(user => `<option ${user === current ? 'selected' : ''}>${esc(user)}</option>`).join('')}</select><span>vs</span><select id="oc-top100-compare-b">${users.map(user => `<option ${user === other ? 'selected' : ''}>${esc(user)}</option>`).join('')}</select><select id="oc-top100-compare-type"><option value="OP">Опенинги</option><option value="ED">Эндинги</option></select></div><div id="oc-top100-compare-result"></div>`;
      const render = () => {
        const a = body.querySelector('#oc-top100-compare-a').value, b = body.querySelector('#oc-top100-compare-b').value;
        const type = body.querySelector('#oc-top100-compare-type').value === 'ED' ? 'ED' : 'OP';
        const orderFor = user => normalize(user) === normalize(viewedUser()) && state.editing ? state.draft[type] : rowOrder(byUser(user), type);
        const ao = orderFor(a), bo = orderFor(b);
        const posA = new Map(ao.map((id, index) => [String(id), index + 1])), posB = new Map(bo.map((id, index) => [String(id), index + 1]));
        const title = id => metaFor(type, id).title || id;
        const common = ao.filter(id => posB.has(String(id))).map(id => ({ id:String(id), a:posA.get(String(id)), b:posB.get(String(id)) }));
        const overlap = Math.round(common.length / Math.max(1, ao.length, bo.length) * 100);
        const gaps = common.map(row => ({ ...row, gap:Math.abs(row.a - row.b) })).sort((a, b) => b.gap - a.gap).slice(0, 20);
        const onlyA = ao.filter(id => !posB.has(String(id))), onlyB = bo.filter(id => !posA.has(String(id)));
        body.querySelector('#oc-top100-compare-result').innerHTML = `<div class="oc-top100-compare-summary"><div><strong>${overlap}%</strong><span>совпадение</span></div><div><strong>${common.length}</strong><span>общих</span></div><div><strong>${onlyA.length}</strong><span>только у ${esc(a)}</span></div><div><strong>${onlyB.length}</strong><span>только у ${esc(b)}</span></div></div><h3>Самые большие расхождения</h3><div class="oc-top100-compare-table">${gaps.length ? gaps.map(row => `<div><span>${esc(title(row.id))}</span><b>№${row.a} → №${row.b}</b><em>Δ ${row.gap}</em></div>`).join('') : '<div class="oc-empty">Общих треков нет.</div>'}</div><div class="oc-top100-compare-unique"><section><h3>Только у ${esc(a)}</h3>${onlyA.slice(0, 20).map(id => `<p>№${posA.get(String(id))} · ${esc(title(id))}</p>`).join('') || '<p>—</p>'}</section><section><h3>Только у ${esc(b)}</h3>${onlyB.slice(0, 20).map(id => `<p>№${posB.get(String(id))} · ${esc(title(id))}</p>`).join('') || '<p>—</p>'}</section></div>`;
      };
      body.querySelectorAll('#oc-top100-compare-a,#oc-top100-compare-b,#oc-top100-compare-type').forEach(input => input.addEventListener('change', render));
      render();
    } catch (error) {
      body.innerHTML = `<h2>Сравнение топов</h2><div class="oc-top100-error">${esc(error?.message || 'Не удалось сравнить топы.')}</div>`;
    }
  }

  function closeInsertPanel(panel) { panel?.closest('.oc-manual-insert-zone')?.classList.remove('active'); panel?.remove(); }

  document.addEventListener('oc:top100-place', event => {
    if (!state.editing || !isOwnProfile()) return;
    const detail = event.detail || {}, type = detail.type === 'ED' ? 'ED' : 'OP', id = clean(detail.id);
    const target = Math.max(1, Math.min(100, Math.round(Number(detail.place) || 1)));
    if (!id) return;
    const row = detail.row || {};
    state.meta.set(`${type}:${id}`, {
      title: clean(row.title || id),
      meta: clean([row.year, row.season].filter(Boolean).join(' · ')),
      score: clean(row.score),
      image: clean(window.OC_APP_BRIDGE?.managedCover?.(row) || row.fallbackImage || row.image),
      fallback: clean(row.fallbackImage)
    });
    place(type, id, target);
  });

  document.addEventListener('click', event => {
    if (Date.now() < state.suppressClickUntil) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (event.target.closest?.('[data-top100-add]') && state.editing && isOwnProfile() && isTopView()) {
      event.preventDefault();event.stopImmediatePropagation();
      openSongSearch();
      return;
    }
    const play = event.target.closest?.('[data-top100-video]');
    if (play && isTopView()) {
      event.preventDefault(); event.stopImmediatePropagation(); void showTopVideo(play.dataset.top100Video); return;
    }
    const save = event.target.closest?.('#oc-manual-save-btn');
    if (save && isTopView() && isOwnProfile()) {
      event.preventDefault(); event.stopImmediatePropagation(); void saveCurrent(save); return;
    }
    const edit = event.target.closest?.('#oc-manual-edit-btn');
    if (edit && isTopView() && isOwnProfile()) {
      if (isEditing() && dirty() && !window.confirm('Есть несохранённые изменения. Завершить редактирование и отменить их?')) {
        event.preventDefault(); event.stopImmediatePropagation(); return;
      }
      setTimeout(handleEditState, 0); return;
    }
    if (!state.editing || !isOwnProfile()) return;

    const confirm = event.target.closest?.('.oc-manual-insert-confirm');
    if (confirm) {
      const panel = confirm.closest('.oc-manual-insert-panel'), zone = panel?.closest('.oc-manual-insert-zone'), selected = panel?.querySelector('.oc-manual-insert-result.selected');
      const id = clean(selected?.dataset.id), type = zone?.dataset.type === 'ED' ? 'ED' : 'OP';
      const target = Math.max(1, Math.min(100, Math.round(Number(zone?.dataset.targetPlace) || 1)));
      if (!id) return;
      event.preventDefault(); event.stopImmediatePropagation(); captureInsertMeta(panel, type, id); const changed=place(type, id, target); closeInsertPanel(panel); if(!changed)return;
      toast(`${metaFor(type, id).title}: теперь ${target}-е место.`, 'success'); return;
    }

    const action = event.target.closest?.('[data-top100-action]');
    if (action) {
      event.preventDefault(); event.stopImmediatePropagation();
      const type = action.dataset.type === 'ED' ? 'ED' : 'OP', id = clean(action.dataset.id);
      if (action.dataset.top100Action === 'up') move(type, id, -1);
      else if (action.dataset.top100Action === 'down') move(type, id, 1);
      else if (action.dataset.top100Action === 'remove') { if (window.confirm('Убрать из топ-100? Оценка останется.')) remove(type, id); }
      else if (action.dataset.top100Action === 'set-rank') {
        const current = (grouped()?board(type):state.draft[type]).indexOf(id) + 1;
        const key=state.key,snapshot=JSON.stringify(copyDraft(state.draft));
        const max=grouped()?100:state.draft[type].length;
        const dialog=rankDialog('Изменить место · '+type);
        dialog.querySelector('section').innerHTML=`<p>${esc(metaFor(type,id).title)}</p><form><label>Место от 1 до ${max} <input type="number" inputmode="numeric" min="1" max="${max}" step="1" value="${current}" required></label><button class="oc-rank-yes">Поставить</button></form>`;
        const input=dialog.querySelector('input');
        input.focus();input.select();
        dialog.querySelector('form').onsubmit=e=>{
          e.preventDefault();dialog.close();
          if(canApply(snapshot,key)&&current!==input.valueAsNumber&&place(type,id,input.valueAsNumber))jumpTo(input.valueAsNumber);
        };
      }
      return;
    }

    const legacy = event.target.closest?.('[data-action="all-to-top100"], [data-action="all-set-rank"]');
    if (legacy) {
      const id = clean(legacy.dataset.id), type = legacy.dataset.type === 'ED' ? 'ED' : 'OP'; if (!id) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (legacy.dataset.action === 'all-to-top100') place(type, id, Math.min(100, state.draft[type].length + 1));
      else {
        const current = (grouped()?board(type):state.draft[type]).indexOf(id) + 1;
        const raw = window.prompt(`Введите место от 1 до ${Math.min(100, state.draft[type].length + (current ? 0 : 1))}.`, String(current || Math.min(100, state.draft[type].length + 1))); if (raw !== null) place(type, id, raw);
      }
    }
  }, true);

  document.addEventListener('dragstart',e=>{if(state.editing&&e.target.closest?.('.oc-top100-workspace'))e.preventDefault()},true);
  // Snapshot before the grid shrinks the source. Keep the copy outside sorting and hit testing.
  function createDragPreview(drag) {
    const rect = drag.card.getBoundingClientRect();
    const host = document.createElement('div');
    host.className = 'oc-workspace-drag-ghost';
    host.inert = true;
    host.setAttribute('aria-hidden', 'true');
    const copy = drag.card.cloneNode(true);
    const originals = [drag.card, ...drag.card.querySelectorAll('*')];
    [copy, ...copy.querySelectorAll('*')].forEach((node, i) => {
      const css = getComputedStyle(originals[i]);
      node.removeAttribute('id');
      for (const prop of css) node.style.setProperty(prop, css.getPropertyValue(prop));
      node.style.transition = node.style.animation = 'none';
      node.style.pointerEvents = 'none';
      if (node.tagName === 'IMG') node.loading = 'eager';
    });
    Object.assign(copy.style, {margin:'0', position:'relative', inset:'auto', transform:'none', opacity:'1'});
    host.attachShadow({mode:'open'}).append(copy);
    const scale = Math.min(1, (innerWidth-16)/rect.width, (innerHeight-16)/rect.height);
    drag.width = rect.width * scale;
    drag.height = rect.height * scale;
    drag.dx = (drag.startX-rect.left)*scale;
    drag.dy = (drag.startY-rect.top)*scale;
    host.style.cssText = 'position:fixed;inset:0 auto auto 0;pointer-events:none;z-index:2147483646;padding:0;border:0;max-width:none;box-sizing:border-box;overflow:hidden;background:#1a1524;outline:2px solid #68fff1;box-shadow:0 12px 36px #000b;opacity:1;transform-origin:0 0';
    host.style.width = rect.width+'px';
    host.style.height = rect.height+'px';
    host.style.scale = String(scale);
    document.body.append(host);
    return host;
  }

  let dragScrollFrame = 0;
  function clearDropIndicator() {
    document.querySelectorAll('.oc-workspace-drop-active').forEach(node => node.classList.remove('oc-workspace-drop-active'));
  }
  function dragTarget(x, y, type) {
    const container = containerFor(type);
    const hit = document.elementFromPoint(x, y);
    if (!container || !hit || !container.contains(hit)) return null;
    if(mode==='grid'){
      const cells=[...container.querySelectorAll('.oc-top100-editor-card,.oc-grid-insert')].filter(el=>!el.classList.contains('oc-grid-moving'));
      const cell=hit.closest('.oc-top100-editor-card,.oc-grid-insert')||cells.reduce((best,el)=>{
        const r=el.getBoundingClientRect(),d=Math.hypot(x-r.x-r.width/2,y-r.y-r.height/2);
        return d<best.d?{d,el}:best;
      },{d:Infinity}).el;
      const pos=Math.min(99,Math.max(0,cells.indexOf(cell)));
      const from=state.draft[type].indexOf(state.drag.id);
      return pos+Number(from>=0&&from<pos);
    }
    if(grouped()){
      const slot=hit.closest('[data-place],[data-workspace-gap],.oc-bucket');
      return slot?Number(slot.dataset.place??slot.dataset.workspaceGap??slot.dataset.start):null;
    }
    const gap = hit.closest('[data-workspace-gap]');
    if (gap) return Number(gap.dataset.workspaceGap);
    const card = hit.closest('.oc-top100-editor-card');
    if (card) {
      const index = state.draft[type].indexOf(clean(card.dataset.top100Id));
      return index + (y > card.getBoundingClientRect().top + card.getBoundingClientRect().height / 2 ? 1 : 0);
    }
    return state.draft[type].length;
  }
  function updateDragTarget(drag) {
    drag.gap = dragTarget(drag.x, drag.y, drag.type);
    clearDropIndicator();
    if(mode==='grid'){
      const container=containerFor(drag.type),from=state.draft[drag.type].indexOf(drag.id);
      if(drag.gap===null){drag.marker?.remove();drag.card.classList.remove('oc-grid-moving');return;}
      const pos=drag.gap-Number(from>=0&&from<drag.gap);
      if(from>=0)drag.card.classList.add('oc-grid-moving');
      const marker=drag.marker ||= document.createElement('div');
      marker.className='oc-grid-insert';
      const next=container.querySelectorAll('.oc-top100-editor-card:not(.oc-grid-moving)')[pos]||null;
      if(!marker.isConnected||marker.nextElementSibling!==next)container.insertBefore(marker,next);
      if(marker.textContent!==String(pos+1))marker.textContent=pos+1;
      return;
    }
    if(grouped() && drag.gap!==null)containerFor(drag.type)?.querySelector(`[data-place="${drag.gap}"]`)?.classList.add('oc-workspace-drop-active');
    if (drag.gap !== null) containerFor(drag.type)?.querySelector(`[data-workspace-gap="${drag.gap}"]`)?.classList.add('oc-workspace-drop-active');
  }
  function scrollWhileDragging() {
    const drag = state.drag;
    if (!drag?.moved) { dragScrollFrame = 0; return; }
    const container = containerFor(drag.type), rect = container?.getBoundingClientRect();
    if (rect && drag.x >= rect.left && drag.x <= rect.right && drag.y >= rect.top && drag.y <= rect.bottom) {
      const margin = 55;
      const speed = drag.y < rect.top + margin ? -10 : drag.y > rect.bottom - margin ? 10 : 0;
      if (speed) { container.scrollTop += speed; updateDragTarget(drag); }
    }
    dragScrollFrame = requestAnimationFrame(scrollWhileDragging);
  }
  document.addEventListener('pointerdown', event => {
    if (state.drag || !state.editing || !isTopView() || !isOwnProfile() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const candidate = event.target.closest?.('[data-workspace-candidate]');
    const card = candidate || event.target.closest?.('.oc-top100-editor-card');
    if (!card) return;
    const handle = event.target.closest('.oc-top100-drag-handle');
    if (!handle && (event.pointerType !== 'mouse' || event.target.closest('button,input,a'))) return;
    const type = candidate ? activeType() : card.dataset.type;
    const id = clean(candidate?.dataset.workspaceCandidate || card.dataset.top100Id);
    const capture = handle || card;
    state.drag = { pointerId:event.pointerId, capture, card, type, id, startX:event.clientX, startY:event.clientY, x:event.clientX, y:event.clientY, moved:false, gap:null };
    if (handle) event.preventDefault();
    event.stopImmediatePropagation();
    try { capture.setPointerCapture(event.pointerId); } catch (_) {}
  }, true);
  document.addEventListener('pointermove', event => {
    const drag = state.drag; if (!drag || drag.pointerId !== event.pointerId) return;
    drag.x = event.clientX; drag.y = event.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!drag.moved) {
      drag.moved = true;
      drag.ghost = createDragPreview(drag);
      drag.card.classList.add('oc-top100-card-dragging');
      document.documentElement.classList.add('oc-top100-drag-active');
      dragScrollFrame = requestAnimationFrame(scrollWhileDragging);
    }
    const left = Math.max(4, Math.min(innerWidth-drag.width-4, drag.x-drag.dx));
    const top = Math.max(4, Math.min(innerHeight-drag.height-4, drag.y-drag.dy));
    drag.ghost.style.left = left+'px';
    drag.ghost.style.top = top+'px';
    updateDragTarget(drag);
  }, { capture:true, passive:false });
  function finishDrag(event, cancel = false) {
    const drag = state.drag; if (!drag || (event && drag.pointerId !== event.pointerId)) return;
    if (event && !cancel && drag.moved) { drag.x = event.clientX; drag.y = event.clientY; updateDragTarget(drag); }
    try { drag.capture.releasePointerCapture(drag.pointerId); } catch (_) {}
    cancelAnimationFrame(dragScrollFrame); dragScrollFrame = 0;
    drag.marker?.remove();drag.card.classList.remove("oc-grid-moving");drag.ghost?.remove(); drag.card.classList.remove('oc-top100-card-dragging');
    document.documentElement.classList.remove('oc-top100-drag-active'); clearDropIndicator(); state.drag = null;
    if (!cancel && drag.moved && drag.gap !== null && state.editing && isOwnProfile()) {
      event?.preventDefault(); state.suppressClickUntil = Date.now() + 300;
      state.selected = { type:drag.type, id:drag.id };
      insertDraftGap(drag.type, drag.id, drag.gap);
    }
  }
  document.addEventListener('pointerup', event => finishDrag(event), true);
  document.addEventListener('pointercancel', event => finishDrag(event, true), true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.drag) finishDrag(null, true);
  }, true);
  window.addEventListener('blur', () => finishDrag(null, true));
  document.addEventListener('keydown', event => {
    if (!state.editing || !isTopView() || /input|textarea|select/i.test(event.target?.tagName || '')) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
    else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
  });

  function monitorDom() {
    ['OP', 'ED'].forEach(type => {
      const container = containerFor(type); if (!container) return;
      new MutationObserver(records => {
        if (state.applying || state.drag || !state.loaded || !isTopView()) return;
        const editorPanelOnly = records.every(record =>
          record.target?.closest?.('.oc-top100-inline-search-panel') ||
          [...record.addedNodes, ...record.removedNodes].every(node => node.nodeType !== 1 || node.matches?.('.oc-top100-inline-search-panel'))
        );
        if (!editorPanelOnly) scheduleRender();
      }).observe(container, { childList:true, subtree:true });
    });
    const edit = editButton(); if (edit) new MutationObserver(() => setTimeout(handleEditState, 0)).observe(edit, { attributes:true, attributeFilter:['class'] });
    const panel = profilePanel();
    if (panel) new MutationObserver(() => {
      syncTop100ViewState();
      if (isTopView()) void loadSaved(viewedUser(), state.key !== normalize(viewedUser()));
    }).observe(panel, { attributes:true, attributeFilter:['data-profile-view','class'] });
    document.querySelector('#oc-profile-user')?.addEventListener('change', () => {
      state.loaded = false; state.selected = null; state.candidateRequest += 1; state.candidateLoadedKey = ''; state.candidateError = ''; state.expanded = { OP:false, ED:false }; setTimeout(() => void loadSaved(viewedUser(), true), 0);
    });
  }

  async function init() {
    ensureToolbar(); monitorDom(); syncTop100ViewState();
    startLocalBackups();
    if (isTopView()) await loadSaved(viewedUser(), true);
    document.documentElement.classList.remove('oc-top100-loading');
  }

  window.OC_TOP100_DRAFT = {
    async applyOrder(type, order) {
      const safeType = type === 'ED' ? 'ED' : 'OP';
      if (!isOwnProfile()) return false;
      if (!state.loaded) await loadSaved(viewedUser(), true);
      state.editing = true;
      editButton()?.classList.add('active');
      const next = copyDraft(state.draft);
      next[safeType] = uniqueIds(order);
      setDraft(next);
      toast('Результат дуэлей перенесён в общий черновик топ‑100. Проверь порядок и сохрани его.', 'success');
      return true;
    },
    snapshot() {
      return { baseline: cloneOrder(state.baseline), draft: cloneOrder(state.draft), dirty: dirty() };
    }
  };

  window.addEventListener('oped-db-ready', () => { if (isTopView()) void loadSaved(viewedUser(), !state.loaded); });
  window.addEventListener('oped-account-restored', () => { if (isTopView()) void loadSaved(viewedUser(), true); });
  let previousTopView = null;
  function syncTop100ViewState() {
    const current = isTopView();
    if (previousTopView === current) return;
    previousTopView = current;
    if (!current) { finishDrag(null, true); syncWorkspace(); }
    void window.OC_APP_BRIDGE?.refreshRouteSubscriptions?.();
    if (current) void loadSaved(viewedUser(), true);
  }

  window.addEventListener('oped:app-data-updated', event => {
    const reason = clean(event.detail?.reason);
    if (reason === 'catalog-updated') mergeLiveCatalog(event.detail?.snapshot?.entries);
    if (!isTopView() || (state.editing && dirty())) return;
    if (reason === 'manual-ranks-saved' || reason === 'top100-candidates-added' || reason === 'top100-pins-saved') {
      void loadSaved(viewedUser(), true);
    }
  });
  window.addEventListener('beforeunload', event => { if (!dirty()) return; event.preventDefault(); event.returnValue = ''; });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => void init(), { once:true });
  else void init();
})();



