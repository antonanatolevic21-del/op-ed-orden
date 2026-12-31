    import { bindExclusions, GAME_ENTITY_GROUPS } from './event-exclusion-ui.js?v=2';
    import { linksReady, popularity, animeLinks } from './anime-links.js?v=2';
    import { levels, weekInfo, fraction, statistics, difficulty, lineup } from './weekly-quiz.js?v=2';
    import { initializeApp, getApp, getApps } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
    import {
      getFirestore,
      getDocFromServer, getDocsFromServer, Timestamp,
      runTransaction,
      collection,
      doc,
      setDoc,
      deleteDoc,
      getDoc,
      onSnapshot,
      query,
      where,
      documentId,
      arrayUnion,
      arrayRemove,
      serverTimestamp
    } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
    import { getAuth, signInAnonymously, signInWithEmailAndPassword, setPersistence, browserLocalPersistence, browserSessionPersistence } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
    import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app-check.js";
    import { firebaseConfig, adminUids, appCheckSiteKey } from './firebase-config.js';
    import { normalizeCoverPosition, coverPositionAttribute } from './track-cover-position.js?v=1';
    import { readGameActivity, saveGameActivity, clearGameActivity, isResumableRoom } from './resume-activity.js?v=2';

    import { watchPublicScores } from './rating-index.js?v=quota1';
    import { mountEndingFinal, completeBallot } from './ending-final.js?v=1';

    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    if (appCheckSiteKey) {
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
      });
    }
    const db = getFirestore(app);
    const auth = getAuth(app);
    // Supplement the published game pool once per visit with newly edited songs.
    window.OC_CATALOG_UPDATES = async since => {
      const [updates, removals] = await Promise.all([
        getDocsFromServer(query(collection(db, 'openings'), where('updatedAt', '>=', Timestamp.fromMillis(since - 120000)))),
        getDocFromServer(doc(db, 'meta', 'catalogRemovals'))
      ]);
      return [
        ...updates.docs.map(item => ({ ...item.data(), id: item.id })),
        ...(removals.data()?.ids || []).map(id => ({ id, removed: true }))
      ];
    };

    const CURRENT_EVENT_YEAR = 2026;
    const SEMIFINAL_META_KEY = `${CURRENT_EVENT_YEAR}_semifinal_meta`;
    const EVENT_YEAR_KEY = 'event-current-year';
    const NAME_KEY = 'my-display-name';
    const ACCESS_KEY = 'event-access-level';
    const MAIN_ACCESS_KEY = 'op-ed-access-level';
    const PRIMARY_NAME_KEY = 'op-ed-primary-account-name';
    const ACCOUNT_PROFILE_CACHE_KEY = 'op-ed-auth-profile-v1';
    const GUEST_SLOT_KEY = 'event-guest-slot';
    const ADMIN_UNLOCKED_KEY = 'event-admin-unlocked';
    const LOCAL_EVENTS_MODE = false;
    const LOCAL_EVENT_SEASONS_KEY = 'aboba-events-local-seasons-v1';
    const LOCAL_EVENT_RATINGS_KEY = 'aboba-events-local-ratings-v1';
    const EVENT_BASKET_KEY = 'aboba-events-basket-v1';
    const EVENT_UI_PREFS_KEY = 'aboba-events-ui-preferences-v1';
    const NATURAL_COLLATOR = new Intl.Collator(['ru', 'en'], { numeric: true, sensitivity: 'base' });
    const compareNatural = (left, right) => NATURAL_COLLATOR.compare(String(left ?? ''), String(right ?? ''));

    function parseEventRoomInvite() {
      const match = String(location.hash || '').match(/^#event-room=([^:]+):([^:]+):(.+)$/);
      if (!match) return null;
      try {
        const mode = decodeURIComponent(match[1]);
        const id = decodeURIComponent(match[2]);
        const code = decodeURIComponent(match[3]);
        if (!['bestworst', 'codenames', 'whoami'].includes(mode) || !id || !code) return null;
        return { mode, id, code };
      } catch (_) {
        return null;
      }
    }

    const INITIAL_EVENT_ROOM_INVITE = parseEventRoomInvite();

    function eventLoadErrorMessage(error, fallback = 'Не удалось загрузить комнату.') {
      const code = String(error?.code || '').toLowerCase();
      const message = String(error?.message || '');
      const lower = message.toLowerCase();
      if (code.includes('resource-exhausted') || lower.includes('quota exceeded')) {
        return 'Лимит базы данных временно исчерпан. Попробуй открыть приглашение немного позже.';
      }
      if (String(error?.name || '').toLowerCase().includes('quotaexceeded') || lower.includes('quotaexceeded')) {
        return 'Локальный кэш браузера переполнен. Перезагрузи страницу — приглашение откроется без постоянного кэша.';
      }
      return message || fallback;
    }

    function readEventUiPreferences() {
      try {
        const value = JSON.parse(localStorage.getItem(EVENT_UI_PREFS_KEY) || '{}');
        return value && typeof value === 'object' ? value : {};
      } catch (_) {
        return {};
      }
    }

    const savedEventUiPreferences = readEventUiPreferences();
    const WINNER_COUNT_BY_TARGET = { 10: 2, 15: 3, 20: 4 };
    const WILDCARD_SLOT_COUNT_BY_TARGET = { 10: 2, 15: 1, 20: 0 };
    const BASE_WILDCARD_SLOT_COUNT = 2;
    const MAX_WILDCARD_SLOT_COUNT_PER_UNKNOWN_SEASON = 2;
    const USER_PASSWORD = '6664352';
    const PERSONAL_ACCOUNT_AUTH_ENABLED = true;
    const PERSONAL_ACCOUNT_DISABLED_MESSAGE = 'Регистрация сейчас недоступна. Попробуйте позже.';
    const GUEST_PASSWORD_RE = /^235-64[-\s]?(0[1-9]|1[0-5])$/;
    const ADMIN_NICKNAMES = new Set(['пес_кошачий', 'пёс_кошачий', 'toxexex', 'egortos', 'кофа']);
    const ADMIN_UIDS = new Set(adminUids);
    const SEASONS = ['winter', 'spring', 'summer', 'fall'];
    const SEASON_LABEL = { winter: 'Зима', spring: 'Весна', summer: 'Лето', fall: 'Осень' };
    const STAGE_LABEL = { basket: 'Корзина', first: 'Первый этап', semi: 'Полуфинал', final: 'Финал' };

    function normalizeSeasonRange(raw = {}) {
      let fromYear = Number.isFinite(Number(raw.fromYear)) && String(raw.fromYear).trim() ? String(Math.trunc(Number(raw.fromYear))) : '';
      let toYear = Number.isFinite(Number(raw.toYear)) && String(raw.toYear).trim() ? String(Math.trunc(Number(raw.toYear))) : '';
      let fromSeason = SEASONS.includes(raw.fromSeason) ? raw.fromSeason : 'winter';
      let toSeason = SEASONS.includes(raw.toSeason) ? raw.toSeason : 'fall';

      // Миграция старых настроек «один год + один сезон».
      if (!fromYear && !toYear && raw.year !== undefined && raw.year !== null && String(raw.year).trim()) {
        fromYear = String(Math.trunc(Number(raw.year)));
        toYear = fromYear;
        if (SEASONS.includes(raw.season)) {
          fromSeason = raw.season;
          toSeason = raw.season;
        }
      }

      if (fromYear && toYear) {
        const fromPoint = Number(fromYear) * 4 + SEASONS.indexOf(fromSeason);
        const toPoint = Number(toYear) * 4 + SEASONS.indexOf(toSeason);
        if (fromPoint > toPoint) {
          [fromYear, toYear] = [toYear, fromYear];
          [fromSeason, toSeason] = [toSeason, fromSeason];
        }
      }
      return { fromYear, fromSeason, toYear, toSeason };
    }

    function openingInSeasonRange(opening, raw = {}) {
      const range = normalizeSeasonRange(raw);
      const year = Number(opening?.year);
      const seasonIndex = SEASONS.indexOf(String(opening?.season || ''));
      if (!Number.isFinite(year) || seasonIndex < 0) return !range.fromYear && !range.toYear;
      const point = year * 4 + seasonIndex;
      if (range.fromYear) {
        const start = Number(range.fromYear) * 4 + SEASONS.indexOf(range.fromSeason);
        if (point < start) return false;
      }
      if (range.toYear) {
        const end = Number(range.toYear) * 4 + SEASONS.indexOf(range.toSeason);
        if (point > end) return false;
      }
      return true;
    }

    function seasonRangeYearOptions(values, selected, emptyLabel) {
      const unique = [...new Set(values.map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
      return `<option value="">${escapeHtml(emptyLabel)}</option>${unique.map(value => `<option value="${value}" ${String(selected) === String(value) ? 'selected' : ''}>${value}</option>`).join('')}`;
    }

    function seasonRangeSeasonOptions(selected) {
      return SEASONS.map(season => `<option value="${season}" ${selected === season ? 'selected' : ''}>${escapeHtml(SEASON_LABEL[season])}</option>`).join('');
    }

    function normalizeGameExclusions(raw = {}) {
      const current = Array.isArray(raw.excludedEntities) ? raw.excludedEntities : [];
      return [...new Set(current.map(String).filter(value => value.includes('::')))];
    }

    const SCORE_WORDS = { 1:'залупа', 2:'очень слабо', 3:'слабо', 4:'ниже среднего', 5:'средне', 6:'норм', 7:'хорошо', 8:'сильно', 9:'почти пик', 10:'пик' };

    const $ = (sel) => document.querySelector(sel);

    function fitDisplayedTrackImage(image) {
      if (!(image instanceof HTMLImageElement)) return;
      const applyFit = () => requestAnimationFrame(() => {
        const box = image.parentElement?.getBoundingClientRect();
        if (!image.naturalWidth || !image.naturalHeight || !box?.width || !box?.height) return;
        const sourceRatio = image.naturalWidth / image.naturalHeight;
        const targetRatio = box.width / box.height;
        const isTooNarrow = sourceRatio < targetRatio;
        const isTooWideAndFlat = sourceRatio > targetRatio * 1.15;
        image.classList.toggle('oc-track-image-crop', isTooNarrow || isTooWideAndFlat);
      });
      if (image.complete) applyFit();
      else image.addEventListener('load', applyFit, { once: true });
    }

    document.addEventListener('load', event => {
      if (event.target?.matches?.('img.oc-track-image')) fitDisplayedTrackImage(event.target);
    }, true);
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (!(node instanceof Element)) return;
      if (node.matches('img.oc-track-image')) fitDisplayedTrackImage(node);
      node.querySelectorAll?.('img.oc-track-image').forEach(fitDisplayedTrackImage);
    }))).observe(document.documentElement, { childList: true, subtree: true });

    const appEl = $('#ev-app');
    const stageTabs = $('#ev-stage-tabs');
    const nameInput = $('#ev-myname');
    const accessBadge = $('#ev-access-badge');
    const roleSwitch = $('#ev-role-switch');
    const authModal = $('#ev-auth-modal');
    const authPass = $('#ev-auth-pass');
    const authSave = $('#ev-auth-save');
    const authError = $('#ev-auth-error');
    const nameModal = $('#ev-name-modal');
    const modalName = $('#ev-modal-name');
    const modalAccountEmail = $('#ev-modal-account-email');
    const modalAccountPass = $('#ev-modal-account-pass');
    const rememberAccountInput = $('#ev-remember-account');
    const nameSave = $('#ev-name-save');
    const nameClose = $('#ev-name-close');
    const nameError = $('#ev-name-error');
    const evaluatorEl = $('#ev-evaluator');
    const postModalEl = $('#ev-post-modal');
    const guessGameEl = $('#ev-guess-game');
    const POST_PRIORITY_NICKS = ['Egortos', 'Кофа', 'Toxexex'];
    const FIXED_PARTICIPANTS = ['Egortos', 'Кофа', 'Toxexex'];
    const ENDING_FIXED_PARTICIPANTS = FIXED_PARTICIPANTS.slice(0, 2);

    let accessLevel = localStorage.getItem(ACCESS_KEY) || '';
    let guestSlot = Math.max(0, Math.min(15, Number(localStorage.getItem(GUEST_SLOT_KEY) || 0) || 0));
    let adminUnlocked = false;
    let myName = localStorage.getItem(NAME_KEY) || '';
    let activeMode = String(window.OC_EVENTS_INITIAL_MODE || savedEventUiPreferences.activeMode || 'rating');
    let activeStage = String(savedEventUiPreferences.activeStage || 'basket');
    let activeSeason = SEASONS.includes(savedEventUiPreferences.activeSeason) ? savedEventUiPreferences.activeSeason : 'winter';
    let activeEndingPeriod = savedEventUiPreferences.activeEndingPeriod === 'h2' ? 'h2' : 'h1';
    let openings = [];
    let openingsById = new Map();
    let tournamentEntries = [];
    let tournamentsMounted = false;
    let mainRatings = [];
    let userProfiles = [];
    const guessFilters = {
      search: '',
      count: 50,
      answerMode: 'four',
      answerTarget: 'song',
      playMode: 'standard',
      clipSeconds: 10,
      listenCount: 3,
      source: 'all',
      type: '',
      fromYear: '',
      fromSeason: 'winter',
      toYear: '',
      toSeason: 'fall',
      excludedEntities: [],
      content: 'all',
      users: [],
      scoreLogic: 'and',
      scoreOverallCmp: 'gte',
      scoreOverallValue: '',
      scoreSongCmp: 'gte',
      scoreSongValue: '',
      scoreVisualCmp: 'gte',
      scoreVisualValue: ''
    };
    if (savedEventUiPreferences.guessFilters && typeof savedEventUiPreferences.guessFilters === 'object') {
      Object.assign(guessFilters, savedEventUiPreferences.guessFilters);
    }
    guessFilters.excludedEntities = normalizeGameExclusions(guessFilters);
    delete guessFilters.studio; delete guessFilters.director; delete guessFilters.performer; delete guessFilters.franchise;
    const blindTierFilters = {
      search: '',
      count: 10,
      source: 'all',
      type: '',
      fromYear: '',
      fromSeason: 'winter',
      toYear: '',
      toSeason: 'fall',
      excludedEntities: [],
      content: 'all',
      users: [],
      scoreLogic: 'and',
      scoreOverallCmp: 'gte',
      scoreOverallValue: '',
      scoreSongCmp: 'gte',
      scoreSongValue: '',
      scoreVisualCmp: 'gte',
      scoreVisualValue: '',
      answerTarget: 'song'
    };
    if (savedEventUiPreferences.blindTierFilters && typeof savedEventUiPreferences.blindTierFilters === 'object') {
      Object.assign(blindTierFilters, savedEventUiPreferences.blindTierFilters);
    }
    blindTierFilters.excludedEntities = normalizeGameExclusions(blindTierFilters);
    delete blindTierFilters.studio; delete blindTierFilters.director; delete blindTierFilters.performer; delete blindTierFilters.franchise;
    let guessResultIds = [];
    let guessMessage = '';
    let guessGameState = null;
    let guessSuggestionIndex = -1;
    let guessCollections = [];
    let guessCollectionStatus = '';
    let guessCollectionDraft = {
      open: false,
      editId: '',
      title: '',
      autoCount: 0,
      autoIds: [],
      manualIds: [],
      search: ''
    };
    const BW_ROOM_COLLECTION = 'bestWorstRooms';
    const BW_ROOM_ID = 'current';
    const BW_SUBMISSION_COLLECTION = 'bestWorstSubmissions';
    const EVENT_ROOM_SELECTION_KEY = 'aboba-event-room-selection-v1';
    let selectedEventRooms = (() => {
      try {
        const saved = JSON.parse(localStorage.getItem(EVENT_ROOM_SELECTION_KEY) || '{}');
        return {
          bestworst: String(saved.bestworst || ''),
          codenames: String(saved.codenames || ''),
          whoami: String(saved.whoami || '')
        };
      } catch (_) {
        return { bestworst:'', codenames:'', whoami:'' };
      }
    })();
    let bestWorstRooms = [];
    let codenamesRooms = [];
    let whoAmIRooms = [];
    const eventRoomCache = {
      bestworst:new Map(),
      codenames:new Map(),
      whoami:new Map()
    };
    const eventRoomSubscriptions = {
      bestworst:new Map(),
      codenames:new Map(),
      whoami:new Map()
    };
    let pendingEventRoomMetadata = null;
    let eventRoomInviteHandled = false;
    const spectatorPresenceRegistered = new Set();
    const unlockedEventRooms = new Set((() => {
      try {
        const rows = JSON.parse(localStorage.getItem('aboba-event-unlocked-rooms-v1') || '[]');
        return Array.isArray(rows) ? rows : [];
      } catch (_) { return []; }
    })());
    const bestWorstFilters = {
      mode: 'both',
      typeFilter: 'OP',
      perRound: 6,
      rounds: 5,
      grouping: 'none',
      fromYear: '',
      fromSeason: 'winter',
      toYear: '',
      toSeason: 'fall',
      excludedEntities: [],
      content: 'all',
      source: 'ratings',
      users: [],
      scoreLogic: 'and',
      scoreOverallCmp: 'gte',
      scoreOverallValue: '',
      scoreSongCmp: 'gte',
      scoreSongValue: '',
      scoreVisualCmp: 'gte',
      scoreVisualValue: ''
    };
    if (savedEventUiPreferences.bestWorstFilters && typeof savedEventUiPreferences.bestWorstFilters === 'object') {
      Object.assign(bestWorstFilters, savedEventUiPreferences.bestWorstFilters);
    }
    bestWorstFilters.excludedEntities = normalizeGameExclusions(bestWorstFilters);
    delete bestWorstFilters.studio; delete bestWorstFilters.director; delete bestWorstFilters.performer; delete bestWorstFilters.franchise;
    let bestWorstRoom = null;
    let bestWorstSubmissions = [];
    let bestWorstStatus = '';
    let bestWorstDraft = {};
    let bestWorstDraftKey = '';
    let bestWorstRevealPending = false;
    let bestWorstRenderedRoundKey = '';
    const PREDICTION_COLLECTION = 'eventPredictions';
    const PREDICTION_START_YEAR = 2026;
    const PREDICTION_START_SEASON = 'fall';
    let predictionDocs = new Map();
    let predictionYear = Number(savedEventUiPreferences.predictionYear || 2026);
    let predictionSeason = SEASONS.includes(savedEventUiPreferences.predictionSeason) ? savedEventUiPreferences.predictionSeason : 'fall';
    let predictionDraft = null;
    let predictionDraftKey = '';
    let predictionDraftDirty = false;
    let predictionStatus = '';
    const CODENAMES_COLLECTION = 'eventCodenames';
    const CODENAMES_ROOM_ID = 'current';
    let codenamesRoom = null;
    let codenamesStatus = '';
    const BLIND_TIER_KEY = 'aboba-events-blind-tier-v1';
    const WHO_AM_I_COLLECTION = 'eventCodenames';
    const WHO_AM_I_ROOM_ID = 'whoami-current';
    let blindTierState = null;
    let blindTierPreviewOpen = false;
    let whoAmIRoom = null;
    let whoAmIStatus = '';
    let whoAmISettingsDraft = {
      type: String(savedEventUiPreferences.whoAmISettings?.type || ''),
      fromYear: String(savedEventUiPreferences.whoAmISettings?.fromYear || ''),
      toYear: String(savedEventUiPreferences.whoAmISettings?.toYear || '')
    };
    let whoAmIQuestionDraft = '';
    let whoAmIGuessDraft = '';
    let whoAmIPickDraft = '';

    function saveEventRoomSelection() {
      try { localStorage.setItem(EVENT_ROOM_SELECTION_KEY, JSON.stringify(selectedEventRooms)); } catch (_) {}
    }

    function eventRoomId(mode) {
      return String(selectedEventRooms[mode] || '');
    }

    function personalEventUid() {
      return auth.currentUser?.isAnonymous ? '' : currentActorUid();
    }

    async function restoreEventActivity() {
      if (new URL(location.href).searchParams.get('resume') !== '1') return;
      const uid = personalEventUid();
      const saved = readGameActivity(uid);
      if (!saved || saved.mode !== activeMode || !canAccessMode(activeMode)) return;
      if (saved.mode === 'blindtier') return;
      try {
        const snapshot = await getDoc(eventRoomRef(saved.mode, saved.room));
        if (uid !== personalEventUid() || activeMode !== saved.mode) return;
        const room = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
        if (!isResumableRoom(room, uid)) {
          clearGameActivity(uid, saved.mode, saved.room);
          if (eventRoomId(saved.mode) === saved.room) setEventRoom(saved.mode, '');
          return;
        }
        eventRoomCache[saved.mode].set(saved.room, room);
        setEventRoom(saved.mode, saved.room);
        refreshEventRoomList(saved.mode, { skipPresence: true });
      } catch (error) {
        console.warn('Saved event room could not be opened', error);
      }
    }

    function updateRoomActivity(mode, touch = false) {
      const room = currentEventRoom(mode);
      const uid = personalEventUid();
      if (activeMode !== mode || !room?.id || !uid || INITIAL_EVENT_ROOM_INVITE) return;
      if (isResumableRoom(room, uid)) saveGameActivity(uid, mode, room.id, touch);
      else clearGameActivity(uid, mode, room.id);
    }

    function setEventRoom(mode, id) {
      if (!id) clearGameActivity(personalEventUid(), mode, eventRoomId(mode));
      selectedEventRooms[mode] = String(id || '');
      saveEventRoomSelection();
      if (mode === 'bestworst') bestWorstRoom = bestWorstRooms.find(room => room.id === selectedEventRooms.bestworst) || null;
      if (mode === 'codenames') codenamesRoom = codenamesRooms.find(room => room.id === selectedEventRooms.codenames) || null;
      if (mode === 'whoami') whoAmIRoom = whoAmIRooms.find(room => room.id === selectedEventRooms.whoami) || null;
      if (id) updateRoomActivity(mode, true);
    }

    function newEventRoomId(prefix) {
      return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
    }

    async function eventRoomCodeHash(value, salt = '') {
      const bytes = new TextEncoder().encode(`oped-room:${String(salt || '')}:${String(value || '').trim().toLowerCase()}`);
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      return [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2,'0')).join('');
    }

    function saveUnlockedEventRooms() {
      try { localStorage.setItem('aboba-event-unlocked-rooms-v1', JSON.stringify([...unlockedEventRooms])); } catch (_) {}
    }

    function eventRoomCollection(mode) {
      return mode === 'bestworst' ? BW_ROOM_COLLECTION : CODENAMES_COLLECTION;
    }

    function eventRoomRegistryId(mode) {
      if (mode === 'bestworst') return BW_ROOM_ID;
      if (mode === 'whoami') return WHO_AM_I_ROOM_ID;
      return CODENAMES_ROOM_ID;
    }

    function eventRoomRegistryRef(mode) {
      return doc(db, eventRoomCollection(mode), eventRoomRegistryId(mode));
    }

    async function registerEventRoom(mode, id) {
      if (!id || id === eventRoomRegistryId(mode)) return;
      await setDoc(eventRoomRegistryRef(mode), { roomIds:arrayUnion(id), registryUpdatedAt:serverTimestamp() }, { merge:true });
    }

    async function unregisterEventRoom(mode, id) {
      if (!id || id === eventRoomRegistryId(mode)) return;
      await setDoc(eventRoomRegistryRef(mode), { roomIds:arrayRemove(id), registryUpdatedAt:serverTimestamp() }, { merge:true });
    }

    function refreshEventRoomList(mode, options = {}) {
      const rows = [...eventRoomCache[mode].values()];
      if (mode === 'bestworst') {
        bestWorstRooms = rows;
        bestWorstRoom = rows.find(room => room.id === eventRoomId(mode)) || null;
        if (!options.skipPresence) restoreEventRoomPresence(mode, bestWorstRoom);
        if (bestWorstRoom?.status === 'lobby' && bestWorstRoom.settings) Object.assign(bestWorstFilters, normalizeBestWorstSettings(bestWorstRoom.settings));
        if (!bestWorstRoom || bestWorstRoom.status !== 'playing') bestWorstDraftKey = '';
        void bwMaybeAutoReveal();
      } else if (mode === 'codenames') {
        codenamesRooms = rows;
        codenamesRoom = rows.find(room => room.id === eventRoomId(mode)) || null;
        if (!options.skipPresence) restoreEventRoomPresence(mode, codenamesRoom);
      } else {
        whoAmIRooms = rows;
        whoAmIRoom = rows.find(room => room.id === eventRoomId(mode)) || null;
        if (!options.skipPresence) restoreEventRoomPresence(mode, whoAmIRoom);
      }
      updateRoomActivity(mode);
      if (!options.skipInvite) void consumeEventRoomInvite();
      if (activeMode === mode) scheduleFirebaseRender(mode === 'whoami' ? 'whoami' : 'other');
    }

    function syncEventRoomSubscriptions(mode, roomIds = []) {
      const registryId = eventRoomRegistryId(mode);
      const desired = new Set(roomIds.map(String).filter(id => id && id !== registryId));
      eventRoomSubscriptions[mode].forEach((unsubscribe, id) => {
        if (desired.has(id)) return;
        unsubscribe();
        eventRoomSubscriptions[mode].delete(id);
        eventRoomCache[mode].delete(id);
      });
      desired.forEach(id => {
        if (eventRoomSubscriptions[mode].has(id)) return;
        const unsubscribe = onSnapshot(eventRoomRef(mode, id), snapshot => {
          if (snapshot.exists()) eventRoomCache[mode].set(id, { id:snapshot.id, ...snapshot.data() });
          else eventRoomCache[mode].delete(id);
          refreshEventRoomList(mode);
        }, error => {
          console.error(`${mode} room snapshot error`, id, error);
          eventRoomCache[mode].delete(id);
          refreshEventRoomList(mode);
        });
        eventRoomSubscriptions[mode].set(id, unsubscribe);
      });
      refreshEventRoomList(mode);
    }

    function eventRoomRef(mode, id = eventRoomId(mode)) {
      if (!id) throw new Error('Сначала выбери лобби.');
      return doc(db, eventRoomCollection(mode), id);
    }

    let inviteSubmissionUnsubscribe = null;
    let inviteSubmissionGameId = '';
    let inviteAdmissionState = 'pending';
    let inviteLoginPending = false;

    function watchInvitedBestWorstSubmissions(room) {
      const gameId = String(room?.gameId || '');
      if (!gameId || inviteSubmissionGameId === gameId) return;
      inviteSubmissionUnsubscribe?.();
      inviteSubmissionGameId = gameId;
      inviteSubmissionUnsubscribe = onSnapshot(
        query(collection(db, BW_SUBMISSION_COLLECTION), where('gameId', '==', gameId)),
        snapshot => {
          bestWorstSubmissions = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
          void bwMaybeAutoReveal();
          scheduleFirebaseRender('other');
        },
        error => {
          console.error('invited bestWorstSubmissions snapshot error', error);
          bestWorstStatus = eventLoadErrorMessage(error, 'Не удалось прочитать ответы комнаты.');
          scheduleFirebaseRender('other');
        }
      );
    }

    function hasPersonalEventLogin() {
      return Boolean(auth.currentUser && !auth.currentUser.isAnonymous);
    }

    async function admitInitialEventRoomInvite(invite, room) {
      if (inviteAdmissionState !== 'pending') return;
      inviteAdmissionState = 'checking';
      if (room.isPrivate && room.accessCodeHash !== await eventRoomCodeHash(invite.code, room.accessCodeSalt || '')) {
        inviteAdmissionState = 'rejected';
        alert('Ссылка на закрытую комнату содержит неверный код.');
        return;
      }

      unlockedEventRooms.add(invite.id);
      saveUnlockedEventRooms();
      selectedEventRooms[invite.mode] = invite.id;
      activeMode = invite.mode;
      eventRoomInviteHandled = true;
      refreshEventRoomList(invite.mode, { skipPresence: true, skipInvite: true });
      render();

      // Сначала показываем загруженную комнату, затем решаем, можно ли в ней остаться.
      await new Promise(resolve => requestAnimationFrame(() => window.setTimeout(resolve, 250)));
      if (!hasPersonalEventLogin()) {
        inviteAdmissionState = 'waiting-login';
        inviteLoginPending = true;
        selectedEventRooms[invite.mode] = '';
        saveEventRoomSelection();
        refreshEventRoomList(invite.mode, { skipPresence: true, skipInvite: true });
        render();
        showNameModal('Комната загружена. Войди в личный аккаунт, чтобы остаться в ней.');
        return;
      }

      inviteAdmissionState = 'active';
      eventRoomInviteHandled = false;
      if (invite.mode === 'bestworst') watchInvitedBestWorstSubmissions(room);
      refreshEventRoomList(invite.mode);
    }

    function subscribeInitialEventRoomInvite(invite) {
      onSnapshot(eventRoomRef(invite.mode, invite.id), snapshot => {
        if (!snapshot.exists()) {
          appEl.innerHTML = '<div class="ev-empty">Комната из приглашения не найдена или уже удалена.</div>';
          return;
        }
        const room = { id: snapshot.id, ...snapshot.data() };
        eventRoomCache[invite.mode].set(invite.id, room);
        if (inviteAdmissionState === 'pending') void admitInitialEventRoomInvite(invite, room);
        else if (inviteAdmissionState === 'active') {
          if (invite.mode === 'bestworst') watchInvitedBestWorstSubmissions(room);
          refreshEventRoomList(invite.mode);
        }
      }, error => {
        console.error('invited event room snapshot error', error);
        appEl.innerHTML = `<div class="ev-empty">${escapeHtml(eventLoadErrorMessage(error))}</div>`;
      });
    }

    function currentEventRoom(mode) {
      if (mode === 'bestworst') return bestWorstRoom;
      if (mode === 'codenames') return codenamesRoom;
      return whoAmIRoom;
    }

    function eventRoomPlayerKey(mode) {
      return mode === 'whoami' ? whoPlayerKey() : normalizeNickname(myName);
    }

    function eventRoomPlayers(room) {
      return Array.isArray(room?.players) ? room.players.filter(player => player?.key && player?.name) : [];
    }

    function eventRoomIsHost(mode, room = currentEventRoom(mode)) {
      if (!room) return false;
      if (room.hostUid) return room.hostUid === currentActorUid() || isAdmin();
      return normalizeNickname(room.hostKey) === eventRoomPlayerKey(mode) || (!room.hostKey && isAdmin());
    }

    function eventRoomSpectators(room) {
      const playerKeys = new Set(eventRoomPlayers(room).map(player => player.key));
      return (Array.isArray(room?.spectators) ? room.spectators : [])
        .filter(person => person?.key && person?.name && !playerKeys.has(person.key))
        .filter(person => !person.seenAtLocal || Date.now() - Date.parse(person.seenAtLocal) < 20 * 60 * 1000);
    }

    async function updateEventRoomSpectator(mode, room, present) {
      if (!room?.id) return;
      const key = eventRoomPlayerKey(mode);
      const name = String(myName || '').trim();
      if (!key || !name || eventRoomPlayers(room).some(player => player.key === key)) return;
      const spectators = eventRoomSpectators(room).filter(person => person.key !== key);
      if (present) spectators.push({ key, name, ownerUid:currentActorUid(), seenAtLocal:new Date().toISOString() });
      await setDoc(eventRoomRef(mode, room.id), { spectators, updatedAtLocal:new Date().toISOString(), updatedAt:serverTimestamp() }, { merge:true });
    }

    async function openEventRoom(mode, room) {
      if (!room) return;
      setEventRoom(mode, room.id);
      await updateEventRoomSpectator(mode, room, true).catch(error => console.warn('spectator register failed', error));
      spectatorPresenceRegistered.add(`${mode}:${room.id}`);
      render();
    }

    async function closeEventRoom(mode) {
      const room = currentEventRoom(mode);
      if (room) await updateEventRoomSpectator(mode, room, false).catch(error => console.warn('spectator unregister failed', error));
      if (room) spectatorPresenceRegistered.delete(`${mode}:${room.id}`);
      pendingEventRoomMetadata = null;
      setEventRoom(mode, '');
      render();
    }

    async function removeSelfFromSpectators(mode, room = currentEventRoom(mode)) {
      if (!room?.id) return;
      const key = eventRoomPlayerKey(mode);
      const spectators = eventRoomSpectators(room).filter(person => person.key !== key);
      await setDoc(eventRoomRef(mode, room.id), { spectators, updatedAtLocal:new Date().toISOString(), updatedAt:serverTimestamp() }, { merge:true });
      spectatorPresenceRegistered.delete(`${mode}:${room.id}`);
    }

    function restoreEventRoomPresence(mode, room) {
      if (!room?.id || eventRoomPlayers(room).some(player => player.key === eventRoomPlayerKey(mode))) return;
      const presenceKey = `${mode}:${room.id}`;
      if (spectatorPresenceRegistered.has(presenceKey)) return;
      spectatorPresenceRegistered.add(presenceKey);
      void updateEventRoomSpectator(mode, room, true).catch(error => {
        spectatorPresenceRegistered.delete(presenceKey);
        console.warn('spectator restore failed', error);
      });
    }

    async function consumeEventRoomInvite() {
      if (eventRoomInviteHandled || !location.hash.startsWith('#event-room=')) return;
      const match = location.hash.match(/^#event-room=([^:]+):([^:]+):(.+)$/);
      if (!match) return;
      const mode = decodeURIComponent(match[1]);
      if (!['bestworst','codenames','whoami'].includes(mode)) return;
      const id = decodeURIComponent(match[2]);
      const code = decodeURIComponent(match[3]);
      const rooms = mode === 'bestworst' ? bestWorstRooms : mode === 'codenames' ? codenamesRooms : whoAmIRooms;
      const room = rooms.find(row => row.id === id);
      if (!room) return;
      eventRoomInviteHandled = true;
      if (room.isPrivate && room.accessCodeHash !== await eventRoomCodeHash(code, room.accessCodeSalt || '')) {
        alert('Ссылка на закрытую комнату содержит неверный код.');
        return;
      }
      unlockedEventRooms.add(id);
      saveUnlockedEventRooms();
      activeMode = mode;
      history.replaceState(null, '', `${location.pathname}${location.search}`);
      await openEventRoom(mode, room);
    }

    function bwRoomDoc() {
      const id = eventRoomId('bestworst');
      if (!id) throw new Error('Сначала выбери лобби.');
      return doc(db, BW_ROOM_COLLECTION, id);
    }

    function bwIsHost(room = bestWorstRoom) {
      return room ? eventRoomIsHost('bestworst', room) : isAdmin();
    }

    function whoRoomDoc() {
      const id = eventRoomId('whoami');
      if (!id) throw new Error('Сначала выбери лобби.');
      return doc(db, WHO_AM_I_COLLECTION, id);
    }
    let guessPlaybackTimer = null;
    let guessYouTubePlayer = null;
    let guessYouTubeApiPromise = null;
    const guessPlayableSourceCache = new Map();
    const guessValidatedOpeningSources = new Map();
    let seasonDocs = new Map();
    let eventRatings = [];
    let eventBasket = {};
    let eventBasketError = '';
    let eventAltLinks = new Map();
    let eventNotifications = new Map();
    let noticePopupOpen = false;
    const locallyHandledNoticeIds = new Set();
    let renderTimer = null;
    let evaluatorQueue = [];
    let evaluatorIndex = 0;

    function loadLocalEventData() {
      try {
        const seasonsRaw = JSON.parse(localStorage.getItem(LOCAL_EVENT_SEASONS_KEY) || '{}');
        seasonDocs = new Map(Object.entries(seasonsRaw && typeof seasonsRaw === 'object' ? seasonsRaw : {}));
      } catch (e) {
        console.warn('local event seasons load failed', e);
        seasonDocs = new Map();
      }
      try {
        const ratingsRaw = JSON.parse(localStorage.getItem(LOCAL_EVENT_RATINGS_KEY) || '[]');
        eventRatings = Array.isArray(ratingsRaw) ? ratingsRaw : [];
      } catch (e) {
        console.warn('local event ratings load failed', e);
        eventRatings = [];
      }
      loadEventBasket();
    }

    function saveLocalSeasonDoc(key, patch) {
      const docKey = String(key);
      const current = seasonDocs.get(docKey) || {};
      const next = {
        ...current,
        ...patch,
        id: docKey,
        updatedAtLocal: new Date().toISOString()
      };
      seasonDocs.set(docKey, next);
      if (LOCAL_EVENTS_MODE) {
        localStorage.setItem(LOCAL_EVENT_SEASONS_KEY, JSON.stringify(Object.fromEntries(seasonDocs.entries())));
        scheduleRender();
      } else {
        scheduleRender();
        const payload = { ...next, updatedAt: serverTimestamp() };
        delete payload.id;
        setDoc(doc(db, 'eventSeasons', docKey), payload, { merge: true })
          .catch(e => console.error('eventSeasons save failed', e));
      }
      return next;
    }

    function saveLocalEventRating(row) {
      const id = `${row.seasonKey}__${row.nicknameKey}__${row.openingId}`;
      const currentIndex = eventRatings.findIndex(r => String(r.id || '') === id);
      const previous = currentIndex >= 0 ? eventRatings[currentIndex] : {};
      const next = {
        ...previous,
        ...row,
        id,
        updatedAtLocal: new Date().toISOString()
      };
      if (currentIndex >= 0) eventRatings[currentIndex] = next;
      else eventRatings.push(next);
      if (LOCAL_EVENTS_MODE) {
        localStorage.setItem(LOCAL_EVENT_RATINGS_KEY, JSON.stringify(eventRatings));
        scheduleRender();
      } else {
        const payload = { ...next, updatedAt: serverTimestamp() };
        delete payload.id;
        setDoc(doc(db, 'eventRatings', id), payload, { merge: true })
          .catch(e => console.error('eventRatings save failed', e));
      }
      return next;
    }


    function loadEventBasket() {
      if (!LOCAL_EVENTS_MODE) return eventBasket;
      try {
        const raw = JSON.parse(localStorage.getItem(EVENT_BASKET_KEY) || '{}');
        eventBasket = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      } catch (e) {
        console.warn('event basket load failed', e);
        eventBasket = {};
      }
      return eventBasket;
    }

    function saveEventBasket() {
      if (LOCAL_EVENTS_MODE) {
        localStorage.setItem(EVENT_BASKET_KEY, JSON.stringify(eventBasket && typeof eventBasket === 'object' ? eventBasket : {}));
        scheduleRender();
        return;
      }
      scheduleRender();
      const writes = Object.entries(eventBasket && typeof eventBasket === 'object' ? eventBasket : {}).map(([key, value]) => {
        const payload = { ...(value || {}), key, updatedAt: serverTimestamp() };
        return setDoc(doc(db, 'eventBasket', key), payload, { merge: true });
      });
      Promise.all(writes).catch(e => console.error('eventBasket save failed', e));
    }

    function basketSeasonKey(season) {
      return `${CURRENT_EVENT_YEAR}_${season}`;
    }

    function normalizeBasketBuckets(buckets) {
      const source = buckets && typeof buckets === 'object' ? buckets : {};
      const seen = new Set();
      const out = { unassigned: [], guaranteed: [], variable: [] };
      ['unassigned', 'guaranteed', 'variable'].forEach(bucket => {
        (Array.isArray(source[bucket]) ? source[bucket] : []).map(String).filter(Boolean).forEach(id => {
          if (seen.has(id)) return;
          seen.add(id);
          out[bucket].push(id);
        });
      });
      return out;
    }

    function getBasketState(season) {
      const key = basketSeasonKey(season);
      const raw = eventBasket[key] || {};
      const buckets = normalizeBasketBuckets(raw.buckets);
      return {
        key,
        year: CURRENT_EVENT_YEAR,
        season,
        target: [10, 15, 20].includes(Number(raw.target)) ? Number(raw.target) : 15,
        buckets
      };
    }

    function setBasketState(season, patch) {
      const current = getBasketState(season);
      eventBasket[current.key] = {
        ...eventBasket[current.key],
        key: current.key,
        year: CURRENT_EVENT_YEAR,
        season,
        target: patch.target !== undefined ? patch.target : current.target,
        buckets: normalizeBasketBuckets(patch.buckets || current.buckets),
        updatedAtLocal: new Date().toISOString()
      };
      saveEventBasket();
      return getBasketState(season);
    }

    function basketAllIds(state) {
      return [...state.buckets.unassigned, ...state.buckets.guaranteed, ...state.buckets.variable].map(String);
    }

    function moveBasketItem(season, openingId, toBucket) {
      if (!['unassigned', 'guaranteed', 'variable'].includes(toBucket)) return;
      const state = getBasketState(season);
      const id = String(openingId);
      const buckets = normalizeBasketBuckets(state.buckets);
      ['unassigned', 'guaranteed', 'variable'].forEach(bucket => {
        buckets[bucket] = buckets[bucket].filter(x => String(x) !== id);
      });
      buckets[toBucket].push(id);
      setBasketState(season, { buckets });
    }

    function setBasketTarget(season, target) {
      setBasketState(season, { target: Number(target) || 15 });
    }

    function removeMissingBasketIds(state) {
      // Важно: корзина может прийти из Firebase раньше, чем успеет загрузиться
      // коллекция openings. Раньше в этот момент все id считались «пропавшими»
      // и страница ивентов сразу затирала корзину пустым списком.
      // Поэтому чистим несуществующие id только после фактической загрузки OP/ED.
      if (!openingsById || openingsById.size === 0) return state;
      const buckets = normalizeBasketBuckets(state.buckets);
      let changed = false;
      ['unassigned', 'guaranteed', 'variable'].forEach(bucket => {
        const next = buckets[bucket].filter(id => openingsById.has(String(id)));
        if (next.length !== buckets[bucket].length) changed = true;
        buckets[bucket] = next;
      });
      if (changed) return setBasketState(state.season, { buckets });
      return state;
    }

    function normalizeNickname(nickname) {
      return String(nickname || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-zа-яё0-9_-]+/gi, '_')
        .slice(0, 60);
    }

    function cachedMainProfile(uid) {
      for (const storage of [sessionStorage, localStorage]) {
        try {
          const cached = JSON.parse(storage.getItem(ACCOUNT_PROFILE_CACHE_KEY) || 'null');
          if (cached?.uid === uid && cached.profile) return cached.profile;
        } catch (error) { storage.removeItem(ACCOUNT_PROFILE_CACHE_KEY); }
      }
      return null;
    }

    function registeredSeasonProfile() {
      const context = window.OC_EVENTS_REGISTERED_SEASON_GUEST;
      const user = auth.currentUser;
      if (!context?.profile || !user || user.isAnonymous || isAdminUid(user.uid) ||
          String(context.uid) !== String(user.uid)) return null;
      return context.profile;
    }

    async function restoreMainSiteLogin() {
      if (typeof auth.authStateReady === 'function') await auth.authStateReady();
      const firebaseUser = auth.currentUser;
      const authenticated = firebaseUser && !firebaseUser.isAnonymous;
      const cachedProfile = authenticated ? cachedMainProfile(firebaseUser.uid) : null;
      const seasonalProfile = registeredSeasonProfile();
      const profileName = String(seasonalProfile?.nickname || seasonalProfile?.nicknameKey || cachedProfile?.nickname || cachedProfile?.nicknameKey || firebaseUser?.displayName || '').trim();
      const mainAccess = String(sessionStorage.getItem(MAIN_ACCESS_KEY) || '').trim();
      const savedName = String(localStorage.getItem(PRIMARY_NAME_KEY) || localStorage.getItem(NAME_KEY) || '').trim();
      const restoredName = profileName || savedName;
      if (!restoredName || (!authenticated && !['user', 'admin'].includes(mainAccess))) return false;

      myName = restoredName;
      const verifiedPersonalAdmin = authenticated && isAdminUid(firebaseUser.uid);
      accessLevel = verifiedPersonalAdmin ? 'admin' : seasonalProfile ? 'guest' : 'user';
      guestSlot = 0;
      if (seasonalProfile && !canAccessMode(activeMode)) activeMode = defaultAccessibleMode();
      adminUnlocked = accessLevel === 'admin';
      localStorage.setItem(NAME_KEY, myName);
      localStorage.setItem(ACCESS_KEY, accessLevel);
      localStorage.setItem(GUEST_SLOT_KEY, '0');
      localStorage.setItem(ADMIN_UNLOCKED_KEY, adminUnlocked ? '1' : '0');
      return true;
    }

    function protectedProfile(name) {
      const key = normalizeNickname(name);
      return userProfiles.find(row => normalizeNickname(row.nicknameKey || row.nickname || row.id) === key && row.authUid) || null;
    }

    function knownEventAccount(name) {
      const key = normalizeNickname(name);
      if (!key) return false;
      if (userProfiles.some(row => normalizeNickname(row.nicknameKey || row.nickname || row.id) === key)) return true;
      if (mainRatings.some(row => normalizeNickname(row.nicknameKey || row.nickname) === key)) return true;
      return SEASONS.some(season => cleanParticipantSlots(getSeasonState(season).allowedNicknames || []).some(nick => normalizeNickname(nick) === key));
    }

    function seasonKey(season) {
      return `${CURRENT_EVENT_YEAR}_${season}`;
    }

    function getCalendarSeason(date = new Date()) {
      const month = date.getMonth() + 1;
      if (month <= 3) return 'winter';
      if (month <= 6) return 'spring';
      if (month <= 9) return 'summer';
      return 'fall';
    }

    function getGuestNicknameForSeason(state) {
      if (!isGuest()) return '';
      const profile = registeredSeasonProfile();
      if (profile) {
        const key = normalizeNickname(profile.nicknameKey || profile.nickname);
        const slots = Array.isArray(state.allowedNicknames) ? state.allowedNicknames.slice(0, 15) : [];
        const nickname = slots.find(name => normalizeNickname(name) === key);
        if (!nickname || state.closed) return '';
        const bindings = Array.isArray(state.participantBindings) ? state.participantBindings : [];
        const binding = bindings.find(row => normalizeNickname(row.nicknameKey || row.nickname) === key);
        if (binding?.authUid && String(binding.authUid) !== currentActorUid()) return '';
        return String(nickname).trim();
      }
      if (!guestSlot) return '';
      return String(state.allowedNicknames[guestSlot - 1] || '').trim();
    }

    function findGuestSeasonStates() {
      if (!isGuest() || (!guestSlot && !registeredSeasonProfile())) return [];
      const myKey = normalizeNickname(myName);
      if (!myKey) return [];
      // В админском гостевом режиме ник в шапке остаётся админским,
      // а оценка сохраняется от имени участника выбранного слота.
      return SEASONS
        .map(season => getSeasonState(season))
        .filter(state => {
          if (state.closed) return false;
          const nickname = getGuestNicknameForSeason(state);
          const guestKey = normalizeNickname(nickname);
          return !!guestKey && (isAdminGuestPreview() || guestKey === myKey);
        });
    }

    function findGuestEndingStates() {
      if (!isGuest() || (!guestSlot && !registeredSeasonProfile())) return [];
      return ['h1', 'h2'].map(period => endingPeriodState(period))
        .filter(state => !endingManualPeriod(state) && isAllowedForSeason(state));
    }

    function findGuestSeasonState() {
      return findGuestSeasonStates()[0] || null;
    }

    function cleanNickList(values) {
      const used = new Set();
      const out = [];
      (values || []).forEach(value => {
        const name = String(value || '').trim();
        const key = normalizeNickname(name);
        if (!name || !key || used.has(key)) return;
        used.add(key);
        out.push(name);
      });
      return out.slice(0, 15);
    }

    function cleanParticipantSlots(values, fixedParticipants = FIXED_PARTICIPANTS) {
      const raw = Array.isArray(values) ? values : [];
      const out = Array.from({ length: 15 }, () => '');
      const used = new Set();
      const firstFreeSlot = fixedParticipants.length;
      fixedParticipants.forEach((name, idx) => {
        out[idx] = name;
        used.add(normalizeNickname(name));
      });

      const fixedAlreadyInSlots = fixedParticipants.every((name, idx) => normalizeNickname(raw[idx]) === normalizeNickname(name));
      const looksSlotBased = raw.length >= 15 || fixedAlreadyInSlots;

      const fillNextFree = (name) => {
        const clean = String(name || '').trim();
        const key = normalizeNickname(clean);
        if (!clean || !key || used.has(key)) return;
        const pos = out.findIndex((value, idx) => idx >= firstFreeSlot && !value);
        if (pos < 0) return;
        out[pos] = clean;
        used.add(key);
      };

      if (looksSlotBased) {
        for (let idx = firstFreeSlot; idx < 15; idx += 1) {
          const name = String(raw[idx] || '').trim();
          const key = normalizeNickname(name);
          if (!name || !key || used.has(key)) continue;
          out[idx] = name;
          used.add(key);
        }
        for (let idx = 0; idx < firstFreeSlot; idx += 1) {
          fillNextFree(raw[idx]);
        }
      } else {
        raw.forEach(value => fillNextFree(value));
      }

      return out;
    }

    function isAdminNickname(name = myName) {
      return ADMIN_NICKNAMES.has(normalizeNickname(name));
    }
    function isAdminUid(uid = auth.currentUser?.uid) { return ADMIN_UIDS.has(String(uid || '')); }
    function isAdmin() { return adminUnlocked && accessLevel === 'admin' && isAdminUid(); }
    function currentActorUid() { return String(auth.currentUser?.uid || ''); }
    function isUser() { return accessLevel === 'user'; }
    function isGuest() { return accessLevel === 'guest'; }
    function isAdminGuestPreview() { return adminUnlocked && accessLevel === 'guest' && isAdminNickname(getSavedAdminNickname()); }
    function hasAccess() { return isUser() || accessLevel === 'guest' || isAdmin(); }
    function canAccessMode(mode) {
      const requested = String(mode || 'rating');
      if (requested === 'rating' || requested === 'endingrating') return Boolean(registeredSeasonProfile()) || isGuest() || isAdmin();
      if (requested === 'predictions') return isAdmin();
      if (requested === 'tournaments') return hasAccess() && Boolean(personalEventUid());
      return hasAccess();
    }

    function defaultAccessibleMode() {
      return isGuest() || isAdmin() ? 'rating' : 'guess';
    }

    function getSavedAdminNickname() {
      return String(localStorage.getItem(NAME_KEY) || '').trim();
    }

    function saveAdminNicknameFromUi() {
      if (isGuest() && !isAdminGuestPreview()) return getSavedAdminNickname();
      const current = String(nameInput?.value || myName || '').trim();
      if (current) {
        localStorage.setItem(NAME_KEY, current);
        myName = current;
      }
      return current || getSavedAdminNickname();
    }

    function fillRoleSwitch() {
      if (!roleSwitch) return;
      roleSwitch.innerHTML = [
        '<option value="admin">Роль: админ</option>',
        ...Array.from({ length: 15 }, (_, i) => {
          const n = String(i + 1).padStart(2, '0');
          return `<option value="guest-${n}">Роль: гость #${n}</option>`;
        })
      ].join('');
    }

    function updateAccessUi() {
      const isAdminPreview = adminUnlocked && isGuest();
      accessBadge.textContent = isAdmin() ? 'админ' : isUser() ? 'участник' : isGuest() && registeredSeasonProfile() ? 'гость · аккаунт' : isGuest() ? `${isAdminPreview ? 'просмотр · ' : ''}гость #${String(guestSlot).padStart(2, '0')}` : 'вход не выполнен';
      accessBadge.style.color = isAdmin() ? 'var(--pink)' : isUser() ? 'var(--green)' : isGuest() ? 'var(--cyan)' : 'var(--muted)';
      if (nameInput) {
        nameInput.value = myName;
        nameInput.disabled = isAdminPreview || Boolean(registeredSeasonProfile());
        nameInput.placeholder = isAdminPreview ? 'админский аккаунт' : (isGuest() ? 'введите свой ник' : 'ваш ник');
      }
      if (roleSwitch) {
        roleSwitch.classList.toggle('hidden', !adminUnlocked);
        roleSwitch.value = isGuest() ? `guest-${String(guestSlot).padStart(2, '0')}` : 'admin';
      }
      const homeLink = document.querySelector('#ev-back-home');
      if (homeLink) homeLink.style.display = hasAccess() ? 'inline-flex' : 'none';
      const tabs = document.querySelector('.ev-tabs');
      const showFinal = activeMode === 'endingrating' && seasonDocs.get(endingPeriodKey('final'))?.participantBindings?.some(p => p.authUid === personalEventUid());
      if (tabs) tabs.classList.toggle('guest-mode', isGuest() && !showFinal);
      const modeSwitch = document.querySelector('.ev-mode-switch');
      if (modeSwitch) modeSwitch.style.gridTemplateColumns = '';
      document.querySelectorAll('.ev-tab').forEach(btn => { btn.style.display = isGuest() && !(showFinal && ['first', 'final'].includes(btn.dataset.stage)) ? 'none' : ''; });
      document.querySelectorAll('.ev-mode-tab').forEach(btn => {
        const allowed = canAccessMode(btn.dataset.mode);
        btn.style.display = allowed ? '' : 'none';
        btn.disabled = !allowed;
      });
    }

    function escapeHtml(value) {
      return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
    }

    function getOpeningTitle(opening) {
      return String(opening?.title || opening?.anime || 'Без названия');
    }

    function getMixedOpeningTitle(opening, mixedTypes = false) {
      const title = getOpeningTitle(opening).trim();
      const type = String(opening?.type || '').toUpperCase();
      if (!mixedTypes || !['OP', 'ED'].includes(type) || /\b(?:OP|ED)(?:\s*#?\d+)?\b/iu.test(title)) return title;
      return `${title} ${type}`;
    }

    function normalizeOpeningAlternativeTitles(value) {
      const raw = Array.isArray(value)
        ? value
        : String(value || '').split(/\n|;/).flatMap(part => part.split(' / '));
      const seen = new Set();
      return raw.map(item => String(item || '').trim()).filter(item => {
        const key = item.toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ');
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function getOpeningSearchTitles(opening) {
      const seen = new Set();
      return [getOpeningTitle(opening), opening?.anime, ...(opening?.alternativeTitles || [])]
        .map(value => String(value || '').trim())
        .filter(value => {
          const key = normalizeGuessAnswer(value);
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    }

    function normalizeOpening(row) {
      return {
        id: String(row.id || ''),
        title: String(row.title || row.anime || 'Без названия'),
        anime: String(row.anime || ''),
        type: row.type === 'ED' ? 'ED' : 'OP',
        year: row.year === null || row.year === undefined || row.year === '' ? null : Number(row.year),
        season: String(row.season || ''),
        studios: Array.isArray(row.studios) ? row.studios : [],
        directors: Array.isArray(row.directors) ? row.directors : [],
        performers: Array.isArray(row.performers) ? row.performers : [],
        franchises: Array.isArray(row.franchises) ? row.franchises : [],
        animeRefs: row.animeRefs,
        quizDifficulty: row.quizDifficulty,
        alternativeTitles: normalizeOpeningAlternativeTitles(row.alternativeTitles || row.altTitles || row.aliases || row.alternativeNames || row.altNames),
        image: String(row.image || ''),
        fallbackImage: String(row.fallbackImage || row.imageFallback || ''),
        coverPositionY: normalizeCoverPosition(row.coverPositionY),
        sameSongGroupId: String(row.sameSongGroupId || row.songGroupId || '').trim(),
        sameSongTitle: String(row.sameSongTitle || row.songGroupTitle || '').trim(),
        link: String(row.link || ''),
        notes: String(row.notes || ''),
        isChinese: Boolean(row.isChinese || row.chinese || row.isChina || row.chineseOpening),
        isMovie: Boolean(row.isMovie || row.movie || row.isFilm || row.filmOpening),
        isShortened: Boolean(row.isShortened || row.shortened || row.isShort || row.short || row.shortOpening || row.shortenedOpening)
      };
    }

    function openingGameSignature(opening) {
      return JSON.stringify([
        opening.id,
        opening.title,
        opening.anime,
        opening.type,
        opening.year,
        opening.season,
        opening.studios,
        opening.directors,
        opening.performers,
        opening.franchises,
        opening.alternativeTitles,
        opening.image,
        opening.fallbackImage,
        opening.coverPositionY,
        opening.sameSongGroupId,
        opening.sameSongTitle,
        opening.link,
        opening.notes,
        opening.isChinese,
        opening.isMovie,
        opening.isShortened
      ]);
    }

    function safeUrl(value) {
      const raw = String(value || '').trim();
      if (!raw) return '';
      try {
        const url = new URL(raw, window.location.href);
        if (!['http:', 'https:'].includes(url.protocol)) return '';
        return url.href;
      } catch (e) {
        return '';
      }
    }

    function getDirectVideoType(value) {
      const href = safeUrl(value);
      if (!href) return '';
      try {
        const url = new URL(href);
        const text = `${url.pathname} ${url.search}`.toLowerCase();
        if (/\.webm(?:$|[?#&\s])/.test(text) || text.includes('.webm')) return 'video/webm';
        if (/\.mp4(?:$|[?#&\s])/.test(text) || text.includes('.mp4')) return 'video/mp4';
        if (/\.ogg(?:$|[?#&\s])/.test(text) || text.includes('.ogv')) return 'video/ogg';
      } catch (e) {}
      return '';
    }

    function getVkVideoEmbedUrl(url, autoplay = false) {
      const host = url.hostname.replace(/^www\./, '').toLowerCase();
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

      if (url.pathname.toLowerCase() === '/video_ext.php') {
        return buildEmbedUrl(
          url.searchParams.get('oid') || '',
          url.searchParams.get('id') || '',
          url.searchParams.get('hash') || '',
          url.searchParams.get('hd') || '2'
        );
      }

      const candidates = [url.pathname, url.searchParams.get('z') || '', url.hash || ''];
      for (const candidate of candidates) {
        let decoded = candidate;
        try { decoded = decodeURIComponent(candidate); } catch (e) {}
        const match = decoded.match(/(?:video|clip)(-?\d+)_(\d+)/i);
        if (match) return buildEmbedUrl(match[1], match[2]);
      }
      return '';
    }

    function getVideoEmbedUrl(value) {
      const href = safeUrl(value);
      if (!href || getDirectVideoType(href)) return '';
      try {
        const url = new URL(href);
        const host = url.hostname.replace(/^www\./, '').toLowerCase();
        const vkEmbed = getVkVideoEmbedUrl(url, true);
        if (vkEmbed) return vkEmbed;
        if (host === 'youtu.be') {
          const id = url.pathname.split('/').filter(Boolean)[0];
          return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
        }
        if (host.endsWith('youtube.com')) {
          if (url.pathname.startsWith('/embed/')) return `${url.origin}${url.pathname}?autoplay=1&rel=0`;
          if (url.pathname.startsWith('/shorts/')) {
            const id = url.pathname.split('/').filter(Boolean)[1];
            return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
          }
          const id = url.searchParams.get('v');
          return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
        }
        if (host.endsWith('vimeo.com')) {
          const id = url.pathname.split('/').filter(Boolean).find(part => /^\d+$/.test(part));
          return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1` : '';
        }
        if (host.endsWith('rutube.ru')) {
          const parts = url.pathname.split('/').filter(Boolean);
          const idx = parts.findIndex(part => part === 'video');
          const id = idx >= 0 ? parts[idx + 1] : '';
          return id ? `https://rutube.ru/play/embed/${encodeURIComponent(id)}` : '';
        }
      } catch (e) {
        return '';
      }
      return '';
    }

    function parseAltLinksText(value) {
      return String(value || '')
        .split(/\n+/)
        .map(line => line.trim())
        .filter(Boolean)
        .map((line, idx) => {
          const match = line.match(/^(.*?)(?:\s+[—-]\s+|\s*\|\s*)(https?:\/\/\S+)$/i);
          const rawUrl = match ? match[2] : line;
          const url = safeUrl(rawUrl);
          if (!url) return null;
          const label = match && match[1].trim() ? match[1].trim() : `Ссылка ${idx + 1}`;
          return { label, url };
        })
        .filter(Boolean)
        .slice(0, 12);
    }

    function formatAltLinksText(links) {
      return (Array.isArray(links) ? links : [])
        .map((link, idx) => {
          const url = safeUrl(link?.url || link);
          if (!url) return '';
          const label = String(link?.label || `Ссылка ${idx + 1}`).trim();
          return `${label} — ${url}`;
        })
        .filter(Boolean)
        .join('\n');
    }

    function getAltLinkValues(openingId) {
      const row = eventAltLinks.get(String(openingId)) || {};
      let youtubeUrl = safeUrl(row.youtubeUrl || row.youtube || '');
      let vkUrl = safeUrl(row.vkUrl || row.vk || '');
      if (Array.isArray(row.links)) {
        row.links.forEach(link => {
          const url = safeUrl(link?.url || link);
          if (!url) return;
          const label = String(link?.label || '').toLowerCase();
          let host = '';
          try { host = new URL(url).hostname.toLowerCase(); } catch (_) { host = ''; }
          if (!youtubeUrl && (label.includes('youtube') || host.includes('youtube.com') || host.includes('youtu.be'))) youtubeUrl = url;
          if (!vkUrl && (label.includes('вк') || label.includes('vk') || host.includes('vk.com') || host.includes('vkvideo.ru'))) vkUrl = url;
        });
      }
      return { youtubeUrl, vkUrl };
    }

    function getAltLinks(openingId) {
      const { youtubeUrl, vkUrl } = getAltLinkValues(openingId);
      return [
        youtubeUrl ? { label: 'YouTube', url: youtubeUrl } : null,
        vkUrl ? { label: 'ВК', url: vkUrl } : null
      ].filter(Boolean);
    }

    async function saveAltLinks(openingId, values) {
      const id = String(openingId || '');
      if (!id) return;
      const youtubeUrl = safeUrl(values?.youtubeUrl || '');
      const vkUrl = safeUrl(values?.vkUrl || '');
      const links = [
        youtubeUrl ? { label: 'YouTube', url: youtubeUrl } : null,
        vkUrl ? { label: 'ВК', url: vkUrl } : null
      ].filter(Boolean);
      const payload = {
        openingId: id,
        youtubeUrl,
        vkUrl,
        links,
        updatedBy: myName || '',
        updatedAtLocal: new Date().toISOString()
      };
      eventAltLinks.set(id, { id, ...payload });
      scheduleRender();
      if (!LOCAL_EVENTS_MODE) {
        await setDoc(doc(db, 'eventAltLinks', id), {
          ...payload,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
    }

    function renderVideoBlock(opening) {
      const img = opening.image ? `<img class="oc-track-image"${coverPositionAttribute(opening)} src="${escapeHtml(opening.image)}" alt="" referrerpolicy="no-referrer" />` : 'Нет картинки';
      const href = safeUrl(opening.link);
      const directType = getDirectVideoType(href);
      const embed = directType ? '' : getVideoEmbedUrl(href);
      if (!href) return `<div class="ev-image">${img}</div>`;
      return `
        <button type="button" class="ev-video-cover" data-shot-title="${escapeHtml(opening.title || '')}" data-video-url="${escapeHtml(href)}" data-video-type="${escapeHtml(directType)}" data-embed-url="${escapeHtml(embed)}" title="Запустить видео">
          <div class="ev-image">${img}</div>
        </button>
      `;
    }

    function renderAltLinksBlock(openingId) {
      const links = getAltLinks(openingId);
      const values = getAltLinkValues(openingId);
      const linksHtml = links.length
        ? `<div class="ev-alt-list">${links.map(link => `<a href="${escapeHtml(safeUrl(link.url))}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(link.label)}</a>`).join('')}</div>`
        : '<div class="ev-hint">Альтернативные ссылки пока не добавлены.</div>';
      const adminEdit = isAdmin()
        ? `
          <div class="ev-alt-edit open" id="ev-alt-edit">
            <label class="ev-field">YouTube
              <input id="ev-alt-youtube" type="url" placeholder="https://youtube.com/..." value="${escapeHtml(values.youtubeUrl || '')}" />
            </label>
            <label class="ev-field" style="margin-top:8px;">ВК
              <input id="ev-alt-vk" type="url" placeholder="https://vk.com/..." value="${escapeHtml(values.vkUrl || '')}" />
            </label>
            <div class="ev-modal-actions" style="justify-content:flex-start;margin-top:10px;">
              <button type="button" class="ev-btn-secondary" id="ev-alt-save">Сохранить ссылки</button>
            </div>
            <div class="ev-error" id="ev-alt-error"></div>
          </div>
        `
        : '';
      if (!links.length && !isAdmin()) return '';
      return `
        <section class="ev-alt-links">
          <div class="ev-alt-title">Альтернативные ссылки</div>
          ${linksHtml}
          ${adminEdit}
        </section>
      `;
    }

    function seasonDefaultOpeningIds(season) {
      return openings
        .filter(o => o.type === 'OP' && Number(o.year) === CURRENT_EVENT_YEAR && o.season === season)
        .sort((a, b) => compareNatural(getOpeningTitle(a), getOpeningTitle(b)))
        .slice(0, 15)
        .map(o => String(o.id));
    }

    function getSeasonState(season) {
      const key = seasonKey(season);
      const docData = seasonDocs.get(key) || {};
      const selectedOpeningIds = Array.isArray(docData.selectedOpeningIds)
        ? docData.selectedOpeningIds.map(String).filter(id => openingsById.has(id)).slice(0, 20)
        : [];
      return {
        key,
        year: CURRENT_EVENT_YEAR,
        season,
        stage: 'first',
        closed: !!docData.closed,
        allowedNicknames: registeredSeasonProfile() ? (Array.isArray(docData.allowedNicknames) ? docData.allowedNicknames.slice(0, 15) : []) : cleanParticipantSlots(docData.allowedNicknames || []),
        participantBindings: Array.isArray(docData.participantBindings) ? docData.participantBindings : [],
        selectedOpeningIds,
        basketTarget: [10, 15, 20].includes(Number(docData.basketTarget)) ? Number(docData.basketTarget) : getBasketState(season).target,
        semifinalOpeningIds: Array.isArray(docData.semifinalOpeningIds) ? docData.semifinalOpeningIds.map(String).filter(id => openingsById.has(id)) : [],
        semifinalTieWinnerIds: Array.isArray(docData.semifinalTieWinnerIds) ? docData.semifinalTieWinnerIds.map(String) : []
      };
    }

    function getSeasonRatings(key) {
      return eventRatings.filter(r => String(r.seasonKey || '') === key && String(r.stage || 'first') === 'first');
    }

    function eventRatingNickname(state) {
      if (isAdminGuestPreview()) return getGuestNicknameForSeason(state);
      return myName;
    }

    function getMyEventRating(key, openingId) {
      const state = SEASONS.map(season => getSeasonState(season)).find(row => String(row.key) === String(key))
        || (String(key).startsWith('ending_') ? endingPeriodState(String(key).endsWith('_h2') ? 'h2' : 'h1') : null);
      const myKey = normalizeNickname(eventRatingNickname(state));
      if (!myKey) return null;
      return eventRatings.find(r => String(r.seasonKey || '') === key && String(r.openingId || '') === String(openingId) && String(r.nicknameKey || '') === myKey) || null;
    }

    function isAllowedForSeason(state) {
      const guestNick = getGuestNicknameForSeason(state);
      const guestKey = normalizeNickname(guestNick);
      if (!guestKey || state.closed || !isGuest()) return false;
      if (isAdminGuestPreview()) return true;
      return guestKey === normalizeNickname(myName);
    }

    function avgForOpeningInSeason(key, openingId) {
      const rows = getSeasonRatings(key).filter(r => String(r.openingId || '') === String(openingId) && typeof Number(r.score) === 'number' && !Number.isNaN(Number(r.score)));
      if (!rows.length) return null;
      const avg = rows.reduce((sum, r) => sum + Number(r.score), 0) / rows.length;
      return { avg, count: rows.length };
    }

    function sumForOpeningInSeason(key, openingId) {
      const rows = getSeasonRatings(key).filter(r => String(r.openingId || '') === String(openingId) && Number.isFinite(Number(r.score)));
      const total = rows.reduce((sum, r) => sum + Number(r.score), 0);
      const scoreCounts = Array(11).fill(0);
      rows.forEach(row => {
        const score = Number(row.score);
        if (Number.isInteger(score) && score >= 1 && score <= 10) scoreCounts[score] += 1;
      });
      return { total, count: rows.length, scoreCounts };
    }

    // Equal sums are resolved by the number of 10s, then 9s, down to 1s.
    function compareSemifinalCandidates(a, b) {
      const totalDifference = b.total - a.total;
      if (totalDifference) return totalDifference;
      for (let score = 10; score >= 1; score -= 1) {
        const difference = (b.scoreCounts?.[score] || 0) - (a.scoreCounts?.[score] || 0);
        if (difference) return difference;
      }
      return compareNatural(a.title, b.title) || compareNatural(a.id, b.id);
    }

    function getParticipantRatingProgress(state) {
      const selectedIds = (state?.selectedOpeningIds || []).map(String).filter(id => openingsById.has(id));
      const selectedSet = new Set(selectedIds);
      const ratings = getSeasonRatings(state?.key);
      const byUser = new Map();
      ratings.forEach(row => {
        const nicknameKey = String(row?.nicknameKey || normalizeNickname(row?.nickname || ''));
        const openingId = String(row?.openingId || '');
        if (!nicknameKey || !selectedSet.has(openingId) || !Number.isFinite(Number(row?.score))) return;
        if (!byUser.has(nicknameKey)) byUser.set(nicknameKey, new Set());
        byUser.get(nicknameKey).add(openingId);
      });
      return cleanParticipantSlots(state?.allowedNicknames || [], state?.eventKind === 'ending-year' ? ENDING_FIXED_PARTICIPANTS : FIXED_PARTICIPANTS).map((nickname, idx) => {
        const nicknameKey = normalizeNickname(nickname);
        const done = nicknameKey && byUser.has(nicknameKey) ? byUser.get(nicknameKey).size : 0;
        const total = selectedIds.length;
        return {
          idx,
          nickname,
          nicknameKey,
          ownerUid: currentActorUid(),
          done,
          total,
          complete: !!nicknameKey && total > 0 && done >= total
        };
      });
    }

    function getUserSeasonCompletion(state, nicknameKey, extraRows = []) {
      const selectedIds = (state?.selectedOpeningIds || []).map(String).filter(id => openingsById.has(id));
      const selectedSet = new Set(selectedIds);
      const key = String(nicknameKey || '');
      if (!key || !selectedIds.length) return { done: 0, total: selectedIds.length, complete: false };
      const done = new Set();
      [...getSeasonRatings(state?.key), ...extraRows].forEach(row => {
        const rowKey = String(row?.nicknameKey || normalizeNickname(row?.nickname || ''));
        const openingId = String(row?.openingId || '');
        if (rowKey === key && selectedSet.has(openingId) && Number.isFinite(Number(row?.score))) {
          done.add(openingId);
        }
      });
      return { done: done.size, total: selectedIds.length, complete: done.size >= selectedIds.length };
    }

    function isUserSeasonComplete(state, nicknameKey) {
      return getUserSeasonCompletion(state, nicknameKey).complete;
    }

    function isEgortosNoticeReceiver() {
      const key = normalizeNickname(myName);
      return key === 'egortos' || key === 'gortos';
    }

    async function maybeCreateSeasonCompletionNotice(state, nicknameKey, ratingRow, wasComplete) {
      if (LOCAL_EVENTS_MODE || isAdmin() || isAdminGuestPreview() || wasComplete) return;
      const progress = getUserSeasonCompletion(state, nicknameKey, [ratingRow]);
      if (!progress.complete) return;
      const seasonLabel = SEASON_LABEL[state.season] || state.season;
      const year = state.year || CURRENT_EVENT_YEAR;
      const nickname = String(ratingRow?.nickname || myName || nicknameKey || '').trim() || nicknameKey;
      const siteUrl = `${window.location.origin}${window.location.pathname}`;
      const noticeId = `seasonComplete__${state.key}__${nicknameKey}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
      try {
        await setDoc(doc(db, 'eventNotifications', noticeId), {
          eventType: 'season-complete',
          seasonKey: state.key,
          season: state.season,
          seasonLabel,
          year,
          nickname,
          nicknameKey,
          ratingCount: progress.done,
          totalRatings: progress.total,
          siteUrl,
          acknowledged: false,
          createdAtLocal: new Date().toISOString(),
          createdAt: serverTimestamp()
        }, { merge: false });
      } catch (e) {
        console.error('season completion notice failed', e);
      }
    }

    function maybeShowCompletionNotice() {
      if (LOCAL_EVENTS_MODE || noticePopupOpen || !isEgortosNoticeReceiver()) return;
      const notices = Array.from(eventNotifications.values())
        .filter(row => row?.eventType === 'season-complete' && !row?.acknowledged && !locallyHandledNoticeIds.has(String(row.id)))
        .sort((a, b) => String(a.createdAtLocal || '').localeCompare(String(b.createdAtLocal || '')));
      const notice = notices[0];
      if (!notice) return;
      noticePopupOpen = true;
      locallyHandledNoticeIds.add(String(notice.id));
      setTimeout(async () => {
        const seasonLabel = notice.seasonLabel || SEASON_LABEL[notice.season] || notice.season || 'сезон';
        const year = notice.year || CURRENT_EVENT_YEAR;
        const ratingCount = notice.ratingCount || notice.totalRatings || 0;
        const title = `${notice.nickname || 'Пользователь'} добавил оценки: ${ratingCount} OP · ${seasonLabel} ${year}`;
        const text = `${title}\n\nОткрой страницу ивентов, чтобы проверить оценки.`;
        alert(text);
        try {
          await setDoc(doc(db, 'eventNotifications', String(notice.id)), {
            acknowledged: true,
            acknowledgedBy: myName || 'Egortos',
            acknowledgedByKey: normalizeNickname(myName || 'Egortos'),
            acknowledgedAtLocal: new Date().toISOString(),
            acknowledgedAt: serverTimestamp()
          }, { merge: true });
        } catch (e) {
          console.error('notice acknowledge failed', e);
        } finally {
          noticePopupOpen = false;
          setTimeout(maybeShowCompletionNotice, 100);
        }
      }, 50);
    }

    function getCompletedParticipantCount(state) {
      return getParticipantRatingProgress(state).filter(row => row.complete).length;
    }

    function getChanceRequirement(rows, candidateId, slotCount, totalVoters = 15) {
      const candidate = (rows || []).find(row => String(row.id) === String(candidateId));
      if (!candidate || slotCount <= 0) return null;
      const remaining = Math.max(0, totalVoters - Number(candidate.count || 0));
      // Для предварительного списка считаем лучший сценарий для кандидата:
      // он добирает нужные баллы, а конкуренты теоретически могут получить минимум
      // за оставшиеся оценки. Если даже так не догнать границу, шанс потерян.
      const otherMinimums = (rows || [])
        .filter(row => String(row.id) !== String(candidateId))
        .map(row => Number(row.total || 0) + Math.max(0, totalVoters - Number(row.count || 0)))
        .sort((a, b) => b - a);
      const thresholdIndex = Math.max(0, Math.min(slotCount, otherMinimums.length) - 1);
      const threshold = otherMinimums.length >= slotCount ? otherMinimums[thresholdIndex] : 0;
      const unavoidableMinimum = remaining;
      const needed = Math.max(unavoidableMinimum, threshold - Number(candidate.total || 0));
      const maximum = remaining * 10;
      if (needed > maximum) return null;
      return {
        remaining,
        needed: Math.max(0, Math.ceil(needed)),
        maximum,
        threshold,
        average: remaining > 0 ? Math.max(0, needed) / remaining : 0
      };
    }

    function getSeasonPotentialWinnerRows(state) {
      const completedParticipants = getCompletedParticipantCount(state);
      if (completedParticipants < 10 || isSeasonFullyRated(state)) return { completedParticipants, rows: [] };
      const winnerCount = getWinnerCountForSeason(state);
      const rows = (state.selectedOpeningIds || [])
        .map(id => {
          const opening = openingsById.get(String(id));
          const score = sumForOpeningInSeason(state.key, id);
          return { id: String(id), title: opening?.title || String(id), total: score.total, count: score.count, scoreCounts: score.scoreCounts };
        })
        .sort(compareSemifinalCandidates)
        .slice(0, winnerCount);
      return { completedParticipants, winnerCount, rows };
    }

    function getWinnerCountForSeason(state) {
      const rawTarget = Number(state?.basketTarget || getBasketState(state?.season || activeSeason).target || 15);
      return WINNER_COUNT_BY_TARGET[rawTarget] || 3;
    }

    function getWildcardSlotCountForSeason(state) {
      const rawTarget = Number(state?.basketTarget || getBasketState(state?.season || activeSeason).target || 15);
      return WILDCARD_SLOT_COUNT_BY_TARGET[rawTarget] || 0;
    }


    function isSeasonConfirmedForWildcard(state) {
      return Array.isArray(state?.selectedOpeningIds) && state.selectedOpeningIds.length > 0;
    }

    function getAllWildcardStates() {
      return SEASONS.map(season => getSeasonState(season));
    }

    function getConfirmedWildcardStates() {
      return getAllWildcardStates().filter(state => isSeasonConfirmedForWildcard(state));
    }

    function getPotentialWildcardDisplayLimit(states = null) {
      const baseStates = Array.isArray(states) ? states : getAllWildcardStates();
      const total = BASE_WILDCARD_SLOT_COUNT + baseStates.reduce((sum, state) => {
        return sum + (isSeasonConfirmedForWildcard(state)
          ? getWildcardSlotCountForSeason(state)
          : MAX_WILDCARD_SLOT_COUNT_PER_UNKNOWN_SEASON);
      }, 0);
      return Math.max(BASE_WILDCARD_SLOT_COUNT, Math.min(10, total));
    }

    function getSemifinalMeta() {
      return seasonDocs.get(SEMIFINAL_META_KEY) || {};
    }

    function saveSemifinalMeta(patch) {
      return saveLocalSeasonDoc(SEMIFINAL_META_KEY, {
        stage: 'semi',
        year: CURRENT_EVENT_YEAR,
        metaKey: SEMIFINAL_META_KEY,
        ...patch,
        updatedAtLocal: new Date().toISOString()
      });
    }

    function fullRatingProgress(state) {
      const slots = cleanParticipantSlots(state.allowedNicknames || []);
      const users = slots.map(normalizeNickname).filter(Boolean);
      const requiredUserCount = 15;
      const selectedIds = (state.selectedOpeningIds || []).map(String).filter(id => openingsById.has(id));
      const total = selectedIds.length * requiredUserCount;
      const allowedSet = new Set(users);
      const selectedSet = new Set(selectedIds);
      const doneSet = new Set(getSeasonRatings(state.key)
        .filter(r => allowedSet.has(String(r.nicknameKey || '')) && selectedSet.has(String(r.openingId || '')) && Number.isFinite(Number(r.score)))
        .map(r => `${r.nicknameKey}__${r.openingId}`));
      return {
        done: doneSet.size,
        total,
        userCount: users.length,
        openingCount: selectedIds.length,
        complete: selectedIds.length > 0 && users.length === requiredUserCount && doneSet.size >= total
      };
    }

    function isSeasonFullyRated(state) {
      return fullRatingProgress(state).complete;
    }

    function getSeasonWinnerPlan(state) {
      const winnerCount = getWinnerCountForSeason(state);
      const progress = fullRatingProgress(state);
      const ranked = (state.selectedOpeningIds || [])
        .map(id => {
          const opening = openingsById.get(String(id));
          const sum = sumForOpeningInSeason(state.key, id);
          return {
            id: String(id),
            title: opening ? opening.title : String(id),
            total: sum.total,
            count: sum.count,
            scoreCounts: sum.scoreCounts
          };
        })
        .sort(compareSemifinalCandidates);
      if (!ranked.length) return { winnerCount, ranked: [], auto: [], candidates: [], chosen: [], finalIds: [], needManual: 0, ready: false, complete: false, progress };
      if (!progress.complete) {
        const saved = Array.isArray(state.semifinalOpeningIds) ? state.semifinalOpeningIds.map(String).filter(id => openingsById.has(id)) : [];
        return { winnerCount, ranked, auto: [], candidates: [], chosen: [], finalIds: saved, needManual: 0, ready: false, complete: false, progress };
      }
      const auto = ranked.slice(0, winnerCount);
      const candidates = [];
      const chosen = [];
      const finalRows = auto;
      return {
        winnerCount,
        ranked,
        auto,
        candidates,
        chosen,
        finalIds: finalRows.map(row => row.id),
        needManual: 0,
        ready: finalRows.length === Math.min(winnerCount, ranked.length),
        complete: true,
        progress
      };
    }

    function getDirectSemifinalIdsForState(state) {
      const plan = getSeasonWinnerPlan(state);
      if (plan.complete) return plan.ready ? plan.finalIds : [];
      return Array.isArray(state.semifinalOpeningIds)
        ? state.semifinalOpeningIds.map(String).filter(id => openingsById.has(id)) : [];
    }

    function getAllSemifinalRows() {
      const direct = SEASONS.flatMap(season => {
        const state = getSeasonState(season);
        const ids = getDirectSemifinalIdsForState(state);
        return ids.map((id, idx) => {
          const sum = sumForOpeningInSeason(state.key, id);
          return { source: 'direct', season, seasonKey: state.key, id, idx, total: sum.total, count: sum.count };
        });
      });
      const meta = getSemifinalMeta();
      const wildcardPlan = getSemifinalWildcardPlan();
      const computedWildcards = wildcardPlan.ready ? wildcardPlan.finalIds : [];
      const savedWildcards = Array.isArray(meta.wildcardOpeningIds) ? meta.wildcardOpeningIds.map(String).filter(id => openingsById.has(id)) : [];
      const wildcards = (computedWildcards.length ? computedWildcards : savedWildcards)
        .filter((id, idx, arr) => arr.indexOf(String(id)) === idx);
      const wildcardRows = wildcards.map((id, idx) => {
        const origin = findOpeningSeasonState(id);
        const sum = origin ? sumForOpeningInSeason(origin.key, id) : { total: 0, count: 0 };
        return { source: 'wildcard', season: origin?.season || '', seasonKey: origin?.key || '', id, idx, total: sum.total, count: sum.count };
      });
      const lockedForEgortos = getSemifinalLockedIds();
      const egortos = Array.isArray(meta.egortosSelectedIds) ? meta.egortosSelectedIds.map(String).filter(id => openingsById.has(id) && !lockedForEgortos.has(String(id))) : [];
      const egortosRows = egortos.map((id, idx) => {
        const origin = findOpeningSeasonState(id);
        const sum = origin ? sumForOpeningInSeason(origin.key, id) : { total: 0, count: 0 };
        return { source: 'egortos', season: origin?.season || '', seasonKey: origin?.key || '', id, idx, total: sum.total, count: sum.count };
      });
      return [...direct, ...wildcardRows, ...egortosRows];
    }

    function findOpeningSeasonState(openingId) {
      const id = String(openingId);
      return SEASONS.map(season => getSeasonState(season)).find(state => (state.selectedOpeningIds || []).map(String).includes(id)) || null;
    }

    function getSemifinalWildcardPlan() {
      const meta = getSemifinalMeta();
      const allStates = getAllWildcardStates();
      const confirmedStates = allStates.filter(state => isSeasonConfirmedForWildcard(state));
      const completedStates = confirmedStates.filter(state => isSeasonFullyRated(state));

      // plan.slots — это максимально возможное число дополнительных слотов по сетке:
      // базовые 2 + уже известные бонусы подтверждённых сезонов + максимум (+2) за ещё неизвестные сезоны.
      // Даже если гарантированно сейчас доступно меньше, показываем список до этого максимума,
      // чтобы не казалось, что потенциальные слоты пропали.
      const slots = getPotentialWildcardDisplayLimit(allStates);
      const earnedSlots = completedStates.length
        ? Math.min(slots, BASE_WILDCARD_SLOT_COUNT + completedStates.reduce((sum, state) => sum + getWildcardSlotCountForSeason(state), 0))
        : 0;

      const directSet = new Set();
      completedStates.forEach(state => getDirectSemifinalIdsForState(state).forEach(id => directSet.add(String(id))));

      const completedPool = completedStates.flatMap(state => (state.selectedOpeningIds || [])
        .map(String)
        .filter(id => openingsById.has(id) && !directSet.has(id))
        .map(id => {
          const opening = openingsById.get(id);
          const score = sumForOpeningInSeason(state.key, id);
          return {
            id,
            season: state.season,
            seasonKey: state.key,
            title: opening?.title || id,
            total: score.total,
            count: score.count,
            scoreCounts: score.scoreCounts,
            potential: false
          };
        }))
        .filter((row, idx, arr) => arr.findIndex(x => String(x.id) === String(row.id)) === idx)
        .sort(compareSemifinalCandidates);

      const effectiveEarnedSlots = Math.min(earnedSlots, completedPool.length);
      const displayLimit = Math.min(slots, completedPool.length);
      let above = [];
      let tie = [];
      let below = completedPool.slice();
      let overflow = 0;
      let excluded = [];
      let guaranteedRows = [];
      let finalIds = [];
      let ready = effectiveEarnedSlots === 0;

      if (effectiveEarnedSlots > 0) {
        above = completedPool.slice(0, effectiveEarnedSlots);
        below = completedPool.slice(effectiveEarnedSlots);
        finalIds = above.map(row => row.id);
        ready = true;
        guaranteedRows = above;
      }

      const guaranteedDisplayIds = new Set(guaranteedRows.map(row => row.id));
      const visibleRows = completedPool.slice(0, displayLimit).map((row, idx) => ({
        ...row,
        potential: idx >= effectiveEarnedSlots && !guaranteedDisplayIds.has(row.id)
      }));

      return {
        slots,
        earnedSlots,
        displayLimit,
        confirmedStates,
        completedStates,
        partialStates: [],
        allConfirmedComplete: confirmedStates.length > 0 && completedStates.length === confirmedStates.length,
        directSet,
        ranked: completedPool,
        visibleRows,
        potentialRows: visibleRows.filter(row => row.potential),
        above,
        tie,
        below,
        included: ready ? completedPool.filter(row => finalIds.includes(row.id)) : above,
        excluded,
        finalIds: ready ? finalIds : [],
        overflow,
        ready,
        savedIds: Array.isArray(meta.wildcardOpeningIds) ? meta.wildcardOpeningIds.map(String).filter(id => openingsById.has(id)) : []
      };
    }

    function toggleWildcardExclusion(openingId) {
      if (!bwIsHost()) return;
      const plan = getSemifinalWildcardPlan();
      if (!plan.overflow) return;
      const id = String(openingId);
      const tieIds = new Set(plan.tie.map(row => row.id));
      if (!tieIds.has(id)) return;
      let excluded = plan.excluded.slice();
      if (excluded.includes(id)) excluded = excluded.filter(x => x !== id);
      else if (excluded.length < plan.overflow) excluded.push(id);
      saveSemifinalMeta({ wildcardExcludedIds: excluded });
    }

    function saveWildcardSemifinalBasket() {
      if (!isAdmin()) return;
      const plan = getSemifinalWildcardPlan();
      const expected = Math.min(plan.earnedSlots || 0, plan.ranked.length);
      if (!expected) {
        alert('Пока нет полностью оценённого сезона, из которого можно сохранить гарантированные дополнительные проходы.');
        return;
      }
      if (!plan.ready || plan.finalIds.length !== expected) {
        alert('Сначала нужно исключить лишние OP на границе прохода, чтобы гарантированных проходящих осталось ровно столько, сколько уже доступно слотов.');
        return;
      }
      saveSemifinalMeta({
        wildcardOpeningIds: plan.finalIds,
        wildcardExcludedIds: plan.excluded,
        wildcardSavedAtLocal: new Date().toISOString()
      });
    }


    function getSemifinalLockedIds() {
      const locked = new Set();
      SEASONS.forEach(season => {
        getDirectSemifinalIdsForState(getSeasonState(season)).forEach(id => locked.add(String(id)));
      });
      const meta = getSemifinalMeta();
      const wildcardPlan = getSemifinalWildcardPlan();
      const wildcardIds = wildcardPlan.ready && wildcardPlan.finalIds.length
        ? wildcardPlan.finalIds
        : (Array.isArray(meta.wildcardOpeningIds) ? meta.wildcardOpeningIds : []);
      wildcardIds.forEach(id => {
        if (openingsById.has(String(id))) locked.add(String(id));
      });
      return locked;
    }

    function getEgortosPickPlan() {
      const meta = getSemifinalMeta();
      const locked = getSemifinalLockedIds();
      const seen = new Set();
      const candidates = [];
      SEASONS.forEach(season => {
        const state = getSeasonState(season);
        (state.selectedOpeningIds || []).map(String).filter(id => openingsById.has(id)).forEach(id => {
          if (locked.has(id) || seen.has(id)) return;
          seen.add(id);
          const opening = openingsById.get(id);
          const score = sumForOpeningInSeason(state.key, id);
          candidates.push({
            id,
            season,
            seasonKey: state.key,
            title: opening?.title || id,
            total: score.total,
            count: score.count,
            scoreCounts: score.scoreCounts
          });
        });
      });
      candidates.sort(compareSemifinalCandidates);
      const candidateIds = new Set(candidates.map(row => row.id));
      const selectedIds = (Array.isArray(meta.egortosSelectedIds) ? meta.egortosSelectedIds : [])
        .map(String)
        .filter(id => candidateIds.has(id))
        .filter((id, idx, arr) => arr.indexOf(id) === idx)
        .slice(0, 2);
      return { candidates, selectedIds, locked, ready: selectedIds.length === 2 };
    }

    function saveEgortosPicks(ids) {
      if (!isAdmin()) return;
      const plan = getEgortosPickPlan();
      const candidateIds = new Set(plan.candidates.map(row => row.id));
      const cleanIds = (ids || [])
        .map(String)
        .filter(id => candidateIds.has(id))
        .filter((id, idx, arr) => arr.indexOf(id) === idx)
        .slice(0, 2);
      if (cleanIds.length !== 2) {
        alert('Нужно выбрать ровно 2 разных OP для слотов Egortos.');
        return;
      }
      saveSemifinalMeta({
        egortosSelectedIds: cleanIds,
        egortosSelectedAtLocal: new Date().toISOString()
      });
    }

    function saveSemifinalWinners(state, ids, extra = {}) {
      const cleanIds = (ids || []).map(String).filter(id => openingsById.has(id));
      saveLocalSeasonDoc(state.key, {
        stage: 'first',
        year: state.year,
        season: state.season,
        seasonKey: state.key,
        allowedNicknames: state.allowedNicknames,
        selectedOpeningIds: state.selectedOpeningIds,
        closed: state.closed,
        basketTarget: state.basketTarget || getBasketState(state.season).target,
        semifinalOpeningIds: cleanIds,
        ...extra
      });
    }

    function toggleTieWinner(state, openingId) {
      if (!isAdmin()) return;
      const plan = getSeasonWinnerPlan(state);
      if (!plan.complete) { alert('Сначала должны быть проставлены все 15 оценок по сезону.'); return; }
      if (!plan.candidates.length || !plan.needManual) return;
      const id = String(openingId);
      const candidateIds = new Set(plan.candidates.map(row => row.id));
      if (!candidateIds.has(id)) return;
      let chosenIds = Array.isArray(state.semifinalTieWinnerIds) ? state.semifinalTieWinnerIds.map(String).filter(x => candidateIds.has(x)) : [];
      if (chosenIds.includes(id)) chosenIds = chosenIds.filter(x => x !== id);
      else if (chosenIds.length < plan.needManual) chosenIds.push(id);
      const tempState = { ...state, semifinalTieWinnerIds: chosenIds };
      const nextPlan = getSeasonWinnerPlan(tempState);
      saveSemifinalWinners(state, nextPlan.finalIds, {
        semifinalTieWinnerIds: chosenIds,
        semifinalUpdatedAtLocal: new Date().toISOString()
      });
    }

    function recalcSemifinalWinners(state) {
      if (!isAdmin()) return;
      const plan = getSeasonWinnerPlan(state);
      if (!plan.complete) { alert('Сначала должны быть проставлены все 15 оценок по сезону.'); return; }
      if (plan.candidates.length && !plan.ready) {
        alert(`На границе прохода ничья. Сначала выбери ${plan.needManual} OP через «это победитель». Кнопка не добавляет всю спорную группу целиком.`);
        return;
      }
      const candidateSet = new Set(plan.candidates.map(row => row.id));
      const chosenIds = plan.candidates.length
        ? (state.semifinalTieWinnerIds || []).map(String).filter(id => candidateSet.has(id)).slice(0, plan.needManual)
        : [];
      saveSemifinalWinners(state, plan.finalIds, {
        semifinalTieWinnerIds: chosenIds,
        semifinalUpdatedAtLocal: new Date().toISOString()
      });
    }

    function ratingProgress(state) {
      const ratings = getSeasonRatings(state.key);
      const users = state.allowedNicknames.map(normalizeNickname).filter(Boolean);
      const total = state.selectedOpeningIds.length * users.length;
      const doneSet = new Set(ratings.filter(r => state.selectedOpeningIds.includes(String(r.openingId || ''))).map(r => `${r.nicknameKey}__${r.openingId}`));
      return { done: doneSet.size, total };
    }

    function scheduleFirebaseRender(source = 'other') {
      if (activeMode === 'whoami' && source !== 'whoami' && source !== 'openings-initial') return;
      scheduleRender();
    }

    function scheduleRender() {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(() => { renderTimer = null; render(); }, 60);
    }


    function bwClamp(value, min, max, fallback) {
      const number = Number(value);
      if (!Number.isFinite(number)) return fallback;
      return Math.max(min, Math.min(max, Math.round(number)));
    }

    function normalizeBestWorstSettings(raw = {}) {
      const mode = ['best', 'worst', 'both'].includes(raw.mode) ? raw.mode : 'both';
      const typeFilter = ['OP', 'ED', 'both'].includes(raw.typeFilter) ? raw.typeFilter : 'OP';
      const grouping = ['none', 'year', 'yearSeason', 'performer', 'director', 'studio', 'franchise'].includes(raw.grouping) ? raw.grouping : 'none';
      const content = ['default', 'chinese', 'movie', 'shortened', 'chinese-movie', 'chinese-shortened', 'movie-shortened', 'all'].includes(raw.content) ? raw.content : 'all';
      const range = normalizeSeasonRange(raw);
      return {
        mode,
        typeFilter,
        perRound: bwClamp(raw.perRound, 2, 20, 6),
        rounds: bwClamp(raw.rounds, 1, 20, 5),
        grouping,
        banDraft: Boolean(raw.banDraft),
        ...range,
        excludedEntities: normalizeGameExclusions(raw),
        content,
        source: raw.source === 'all' ? 'all' : 'ratings',
        users: Array.isArray(raw.users) ? [...new Set(raw.users.map(normalizeNickname).filter(Boolean))] : [],
        scoreLogic: raw.scoreLogic === 'or' ? 'or' : 'and',
        scoreOverallCmp: ['gte','gt','eq','lte','lt'].includes(raw.scoreOverallCmp) ? raw.scoreOverallCmp : 'gte',
        scoreOverallValue: raw.scoreOverallValue === '' || raw.scoreOverallValue == null ? '' : Number(raw.scoreOverallValue),
        scoreSongCmp: ['gte','gt','eq','lte','lt'].includes(raw.scoreSongCmp) ? raw.scoreSongCmp : 'gte',
        scoreSongValue: raw.scoreSongValue === '' || raw.scoreSongValue == null ? '' : Number(raw.scoreSongValue),
        scoreVisualCmp: ['gte','gt','eq','lte','lt'].includes(raw.scoreVisualCmp) ? raw.scoreVisualCmp : 'gte',
        scoreVisualValue: raw.scoreVisualValue === '' || raw.scoreVisualValue == null ? '' : Number(raw.scoreVisualValue)
      };
    }

    function bwCurrentSettings() {
      const source = isAdmin() && (!bestWorstRoom || bestWorstRoom.status === 'lobby') ? bestWorstFilters : (bestWorstRoom?.settings || bestWorstFilters);
      return normalizeBestWorstSettings(source);
    }

    function bwCurrentUserKey() {
      return normalizeNickname(myName);
    }

    function bwPlayers(room = bestWorstRoom) {
      return Array.isArray(room?.players)
        ? room.players.map(player => ({ key: normalizeNickname(player?.key || player?.name), name: String(player?.name || player?.key || '').trim(), ready: Boolean(player?.ready) })).filter(player => player.key && player.name)
        : [];
    }

    function bwReadyPlayers(room = bestWorstRoom) {
      return bwPlayers(room).filter(player => player.ready);
    }

    function bwModeUses(settings, kind) {
      return settings.mode === 'both' || settings.mode === kind;
    }

    function bwModeLabel(mode) {
      if (mode === 'best') return 'Только лучшее';
      if (mode === 'worst') return 'Только худшее';
      return 'Лучшее и худшее';
    }

    function bwTypeLabel(typeFilter) {
      if (typeFilter === 'ED') return 'Только эндинги';
      if (typeFilter === 'both') return 'Опенинги и эндинги';
      return 'Только опенинги';
    }

    function bwGroupingLabel(grouping) {
      return ({ none: 'Без группировки', year: 'По году', yearSeason: 'По году и сезону', performer: 'По исполнителю', director: 'По режиссёру', studio: 'По студии', franchise: 'По франшизе' })[grouping] || 'Без группировки';
    }

    function bwConcreteGroupLabel(settings, round) {
      const grouping = normalizeBestWorstSettings(settings).grouping;
      const value = String(round?.groupLabel || '').trim();
      if (grouping === 'year') return { kind: 'Год', value: value || 'Не указан' };
      if (grouping === 'yearSeason') return { kind: 'Год и сезон', value: value || 'Не указаны' };
      if (grouping === 'performer') return { kind: 'Исполнитель', value: value || 'Не указан' };
      if (grouping === 'director') return { kind: 'Режиссёр', value: value || 'Не указан' };
      if (grouping === 'studio') return { kind: 'Студия', value: value || 'Не указана' };
      if (grouping === 'franchise') return { kind: 'Франшиза', value: value || 'Не указана' };
      return null;
    }

    function bwRoundRenderKey(room = bestWorstRoom) {
      if (!room || room.status !== 'playing') return '';
      const roundIndex = Number(room.currentRound || 0);
      const round = room.rounds?.[roundIndex] || {};
      const settings = normalizeBestWorstSettings(room.settings);
      const players = bwReadyPlayers(room).map(player => player.key).join(',');
      return [
        room.gameId || '', room.status || '', room.phase || '', roundIndex,
        settings.mode, settings.typeFilter, settings.grouping, settings.perRound,
        round.groupKey || '', round.groupLabel || '',
        (round.openingIds || []).join(','), players
      ].join('|');
    }

    function bwPatchRoundDraftUi() {
      const room = bestWorstRoom;
      if (!room || room.status !== 'playing' || room.phase !== 'answering') return;
      const meKey = bwCurrentUserKey();
      const own = bestWorstDraft[meKey] || {};
      document.querySelectorAll('[data-bw-opening-card]').forEach(card => {
        const openingId = String(card.dataset.openingId || '');
        card.classList.toggle('active-best', String(own.best || '') === openingId);
        card.classList.toggle('active-worst', String(own.worst || '') === openingId);
      });
      document.querySelectorAll('[data-bw-flag]').forEach(button => {
        const kind = button.dataset.bwFlag;
        const openingId = String(button.dataset.openingId || '');
        button.classList.toggle('active', String(own[kind] || '') === openingId);
      });
      document.querySelectorAll('[data-bw-answer]').forEach(select => {
        const targetKey = normalizeNickname(select.dataset.targetKey);
        const kind = select.dataset.bwAnswer;
        const row = bestWorstDraft[targetKey] || {};
        const selected = String(row[kind] || '');
        const blocked = String(row[kind === 'best' ? 'worst' : 'best'] || '');
        if (select.value !== selected) select.value = selected;
        Array.from(select.options).forEach(option => {
          option.disabled = Boolean(option.value && option.value === blocked && option.value !== selected);
        });
      });
    }

    function bwPatchRoundProgressUi() {
      const room = bestWorstRoom;
      if (!room || room.status !== 'playing') return;
      const players = bwReadyPlayers(room);
      const submittedKeys = new Set(bwRoundSubmissions(room).map(row => normalizeNickname(row.guesserKey || row.guesserName)));
      const counter = document.querySelector('#ev-bw-submitted-count strong');
      if (counter) counter.textContent = `${submittedKeys.size}/${players.length}`;
      document.querySelectorAll('[data-bw-progress-key]').forEach(item => {
        const key = normalizeNickname(item.dataset.bwProgressKey);
        const done = submittedKeys.has(key);
        item.classList.toggle('done', done);
        const name = item.dataset.bwProgressName || key;
        item.textContent = `${done ? '✓' : '…'} ${name}`;
      });
      const submit = document.querySelector('#ev-bw-submit');
      if (submit) submit.textContent = submittedKeys.has(bwCurrentUserKey()) ? 'Обновить ответ' : 'Готово';
    }

    function bwPatchRoundStatusUi() {
      const status = document.querySelector('#ev-bw-status');
      if (!status) return;
      const bad = /не удалось|нужно|сначала|не выбрано|не может|поставь/i.test(bestWorstStatus || '');
      status.classList.toggle('bad', bad);
      status.classList.toggle('ok', Boolean(bestWorstStatus) && !bad);
      status.textContent = bestWorstStatus || '';
      status.hidden = !bestWorstStatus;
    }

    function bwPatchRoundUi() {
      bwPatchRoundDraftUi();
      bwPatchRoundProgressUi();
      bwPatchRoundStatusUi();
    }

    function bwScoreConditions(settings) {
      return [
        { metric: 'score', cmp: settings.scoreOverallCmp, raw: settings.scoreOverallValue },
        { metric: 'songScore', cmp: settings.scoreSongCmp, raw: settings.scoreSongValue },
        { metric: 'visualScore', cmp: settings.scoreVisualCmp, raw: settings.scoreVisualValue }
      ].map(row => {
        if (row.raw === '' || row.raw == null) return null;
        const target = Number(row.raw);
        return Number.isFinite(target) ? { metric: row.metric, cmp: row.cmp, target } : null;
      }).filter(Boolean);
    }

    function bwRatingContext(settings) {
      const selectedUsers = new Set((settings.users || []).map(normalizeNickname).filter(Boolean));
      const allRatingUsers = new Set();
      const valuesByOpening = new Map();
      mainRatings.forEach(rating => {
        const openingId = String(rating.openingId || '');
        const userKey = normalizeNickname(rating.nicknameKey || rating.nickname || '');
        if (!openingId || !userKey) return;
        allRatingUsers.add(userKey);
        if (selectedUsers.size && !selectedUsers.has(userKey)) return;
        if (!valuesByOpening.has(openingId)) valuesByOpening.set(openingId, { score: [], songScore: [], visualScore: [], rows: [], ratingCount: 0 });
        const bucket = valuesByOpening.get(openingId);
        const row = {};
        bucket.ratingCount += 1;
        ['score', 'songScore', 'visualScore'].forEach(metric => {
          if (rating[metric] == null) return;
          const value = Number(rating[metric]);
          if (!Number.isFinite(value)) return;
          bucket[metric].push(value);
          row[metric] = value;
        });
        bucket.rows.push(row);
      });
      const allUsersSelected = !selectedUsers.size || (allRatingUsers.size > 0 && [...allRatingUsers].every(key => selectedUsers.has(key)));
      return { selectedUsers, allUsersSelected, valuesByOpening };
    }

    function bwRatingFilterMatches(openingId, settings, context) {
      const bucket = context.valuesByOpening.get(String(openingId));
      if (!bucket || !bucket.ratingCount) return false;
      const conditions = bwScoreConditions(settings);
      if (!conditions.length) return true;
      if (context.allUsersSelected) {
        const checks = conditions.map(condition => {
          const values = bucket[condition.metric] || [];
          if (!values.length) return false;
          const average = values.reduce((sum, value) => sum + value, 0) / values.length;
          return guessCompare(average, condition.cmp, condition.target);
        });
        return settings.scoreLogic === 'or' ? checks.some(Boolean) : checks.every(Boolean);
      }
      return bucket.rows.some(row => {
        const checks = conditions.map(condition => guessCompare(Number(row[condition.metric]), condition.cmp, condition.target));
        return settings.scoreLogic === 'or' ? checks.some(Boolean) : checks.every(Boolean);
      });
    }

    function bwParticipantScoreMap(players) {
      const playerKeys = new Set((players || []).map(player => normalizeNickname(player.key || player.name)).filter(Boolean));
      const map = new Map();
      mainRatings.forEach(rating => {
        const userKey = normalizeNickname(rating.nicknameKey || rating.nickname || '');
        const openingId = String(rating.openingId || '');
        if (rating.score == null) return;
        const score = Number(rating.score);
        if (!playerKeys.has(userKey) || !openingId || !Number.isFinite(score)) return;
        if (!map.has(userKey)) map.set(userKey, new Map());
        map.get(userKey).set(openingId, score);
      });
      return map;
    }

    function bwOpeningMatches(opening, settings, ratingContext) {
      if (settings.typeFilter !== 'both' && opening.type !== settings.typeFilter) return false;
      if (!getGuessPlaybackSource(opening)) return false;
      if (!openingInSeasonRange(opening, settings)) return false;
      if (openingHasExcludedEntity(opening, settings.excludedEntities)) return false;
      const content = guessContentFlags(settings.content);
      if (!content.showChinese && opening.isChinese) return false;
      if (!content.showMovie && opening.isMovie) return false;
      if (!content.showShortened && opening.isShortened) return false;
      if (settings.source === 'ratings' && !bwRatingFilterMatches(opening.id, settings, ratingContext)) return false;
      return true;
    }

    function getBestWorstCandidates(settings, players = [], requireParticipantRatings = false) {
      const normalized = normalizeBestWorstSettings(settings);
      const ratingContext = bwRatingContext(normalized);
      const scoreMap = requireParticipantRatings ? bwParticipantScoreMap(players) : null;
      return openings.filter(opening => {
        if (!bwOpeningMatches(opening, normalized, ratingContext)) return false;
        if (!requireParticipantRatings) return true;
        return players.every(player => scoreMap.get(player.key)?.has(String(opening.id)));
      });
    }

    function bwGroupBuckets(candidates, grouping) {
      const buckets = new Map();
      const add = (key, label, opening) => {
        const cleanKey = String(key || '').trim();
        if (!cleanKey) return;
        if (!buckets.has(cleanKey)) buckets.set(cleanKey, { key: cleanKey, label: String(label || cleanKey), rows: [] });
        const bucket = buckets.get(cleanKey);
        if (!bucket.rows.some(row => String(row.id) === String(opening.id))) bucket.rows.push(opening);
      };
      candidates.forEach(opening => {
        if (grouping === 'year') add(`year:${opening.year ?? 'none'}`, String(opening.year ?? 'Год не указан'), opening);
        else if (grouping === 'yearSeason') add(`ys:${opening.year ?? 'none'}:${opening.season || 'none'}`, `${opening.year ?? 'Год не указан'} · ${SEASON_LABEL[opening.season] || opening.season || 'Сезон не указан'}`, opening);
        else if (grouping === 'performer') (opening.performers || []).forEach(value => add(`performer:${normalizeGuessAnswer(value)}`, value, opening));
        else if (grouping === 'director') (opening.directors || []).forEach(value => add(`director:${normalizeGuessAnswer(value)}`, value, opening));
        else if (grouping === 'studio') (opening.studios || []).forEach(value => add(`studio:${normalizeGuessAnswer(value)}`, value, opening));
        else if (grouping === 'franchise') (opening.franchises || []).forEach(value => add(`franchise:${normalizeGuessAnswer(value)}`, value, opening));
        else add('all', 'Без группировки', opening);
      });
      return [...buckets.values()];
    }

    function bwBuildTruth(openingIds, players, scoreMap) {
      const truth = {};
      for (const player of players) {
        const rows = openingIds.map(id => ({ id: String(id), score: Number(scoreMap.get(player.key)?.get(String(id))) }));
        if (rows.some(row => !Number.isFinite(row.score))) return null;
        const max = Math.max(...rows.map(row => row.score));
        const min = Math.min(...rows.map(row => row.score));
        if (!(max > min)) return null;
        truth[player.key] = {
          name: player.name,
          bestIds: rows.filter(row => Math.abs(row.score - max) < .0001).map(row => row.id),
          worstIds: rows.filter(row => Math.abs(row.score - min) < .0001).map(row => row.id),
          bestScore: max,
          worstScore: min
        };
      }
      return truth;
    }

    // Разные технические версии одного и того же OP/ED не должны попадать
    // в один раунд. Служебный хвост удаляется только для сравнения:
    // «Название — TV Version», «Название (NC Version 2)» и
    // «Название — версия 3» получают один ключ, но исходные названия не меняются.
    function bwOpeningVariantKey(opening) {
      if (opening?.sameSongGroupId) return 'song:' + String(opening.sameSongGroupId);
      const fallback = `id:${String(opening?.id || '')}`;
      let title = normalizeGuessAnswer(getOpeningTitle(opening));
      if (!title || title === 'без названия') return fallback;

      const bracketedTechnicalSuffix = /\s*[([{][^\]})]*(?:верси(?:я|и|ю)|version|ver\.?|tv\s*size|tv\s*ver(?:sion)?|nc(?:op|ed)?|creditless|textless|clean|no\s*credits?|без\s*титров|broadcast|bd\s*ver(?:sion)?|pc\s*[-–— ]*верси(?:я|и|ю))[^\]})]*[)\]}]\s*$/iu;
      const namedVersionSuffix = /\s*(?:[-–—:|/]\s*)?(?:(?:tv|bd|web|broadcast|full|short|pc)\s*[-–— ]*)?(?:version|ver\.?|верси(?:я|и|ю)|вариант|редакция|edit|cut|mix)\s*(?:№|#)?\s*(?:\d+(?:[._-]\d+)*|[ivx]+|[a-zа-я])?\s*$/iu;
      const technicalSuffix = /\s*(?:[-–—:|/]\s*)?(?:nc(?:op|ed)?|creditless|textless|clean|no\s*credits?|без\s*титров|tv\s*size|tv\s*ver(?:sion)?|bd\s*ver(?:sion)?|broadcast\s*ver(?:sion)?)(?:\s*(?:№|#)?\s*\d+)?\s*$/iu;
      const compactVersionSuffix = /\s+(?:v\.?|ver\.?)\s*\d+(?:[._-]\d+)*\s*$/iu;

      // Хвостов может быть несколько: например «(TV Size) [Version 2]».
      let previous = '';
      while (title && title !== previous) {
        previous = title;
        title = title
          .replace(bracketedTechnicalSuffix, ' ')
          .replace(namedVersionSuffix, ' ')
          .replace(technicalSuffix, ' ')
          .replace(compactVersionSuffix, ' ')
          .replace(/\s*[-–—:|/]\s*$/u, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      }

      return title ? `title:${title}` : fallback;
    }

    function bwDistinctVariantCount(rows) {
      return new Set((rows || []).map(bwOpeningVariantKey)).size;
    }

    function bwPickDistinctOpenings(rows, count) {
      const selected = [];
      const usedVariants = new Set();
      for (const opening of guessShuffle(rows || [])) {
        const variantKey = bwOpeningVariantKey(opening);
        if (usedVariants.has(variantKey)) continue;
        usedVariants.add(variantKey);
        selected.push(String(opening.id));
        if (selected.length >= count) return selected;
      }
      return null;
    }

    function bwDraftEligibleBuckets(settings, bannedKeys = []) {
      const candidates = getBestWorstCandidates(settings);
      const originalBuckets = bwGroupBuckets(candidates, settings.grouping);
      const banned = new Set((bannedKeys || []).map(String));
      const bannedOpeningIds = new Set(originalBuckets.filter(bucket => banned.has(bucket.key)).flatMap(bucket => bucket.rows.map(row => String(row.id))));
      const allowedCandidates = candidates.filter(opening => !bannedOpeningIds.has(String(opening.id)));
      const buckets = bwGroupBuckets(allowedCandidates, settings.grouping).filter(bucket => bwDistinctVariantCount(bucket.rows) >= settings.perRound && !banned.has(bucket.key));
      return { candidates: allowedCandidates, buckets };
    }

    function bwDraftChoiceMap(buckets, players) {
      const pool = guessShuffle(buckets).map(bucket => ({ key: bucket.key, label: bucket.label }));
      if (pool.length < 3) throw new Error('Для бана и антибана нужно хотя бы три подходящие группы.');
      const choices = {};
      players.forEach((player, playerIndex) => {
        const offset = (playerIndex * 3) % pool.length;
        choices[player.key] = Array.from({ length: 3 }, (_, cardIndex) => pool[(offset + cardIndex) % pool.length]);
      });
      return choices;
    }

    function bwBuildRounds(settings, players, options = {}) {
      const bannedKeys = [...new Set((options.bannedKeys || []).map(String).filter(Boolean))];
      const requiredKeys = [...new Set((options.requiredKeys || []).map(String).filter(Boolean))];
      const prepared = bwDraftEligibleBuckets(settings, bannedKeys);
      const candidates = prepared.candidates;
      if (candidates.length < settings.perRound) throw new Error(`После банов и фильтров осталось ${candidates.length} элементов. Нужно хотя бы ${settings.perRound}.`);
      const uniqueCandidateCount = bwDistinctVariantCount(candidates);
      if (uniqueCandidateCount < settings.perRound) throw new Error(`После банов осталось ${uniqueCandidateCount} уникальных названий. Для раунда нужно хотя бы ${settings.perRound}.`);
      const buckets = prepared.buckets;
      if (!buckets.length) throw new Error(`Нет ни одной разрешённой группы «${bwGroupingLabel(settings.grouping)}» минимум с ${settings.perRound} разными названиями.`);
      const bucketByKey = new Map(buckets.map(bucket => [bucket.key, bucket]));
      const missingRequired = requiredKeys.filter(key => !bucketByKey.has(key));
      if (missingRequired.length) throw new Error('После банов одна из антибан-групп больше не может собрать полный раунд.');
      if (requiredKeys.length > settings.rounds) throw new Error('Антибанов больше, чем раундов. Увеличь количество раундов.');
      const rounds = [];
      let unused = new Set(candidates.map(opening => String(opening.id)));
      const plannedBuckets = requiredKeys.map(key => bucketByKey.get(key));
      const unusedGroupKeys = new Set(buckets.map(bucket => bucket.key).filter(key => !requiredKeys.includes(key)));
      for (let roundIndex = 0; roundIndex < settings.rounds; roundIndex += 1) {
        let selected = null;
        let selectedBucket = plannedBuckets[roundIndex] || null;
        const bucketOrder = selectedBucket ? [selectedBucket] : guessShuffle(buckets).sort((a, b) => Number(unusedGroupKeys.has(b.key)) - Number(unusedGroupKeys.has(a.key)));
        for (let cycle = 0; cycle < 2 && !selected; cycle += 1) {
          for (const bucket of bucketOrder) {
            const rows = bucket.rows.filter(opening => cycle === 1 || unused.has(String(opening.id)));
            if (bwDistinctVariantCount(rows) < settings.perRound) continue;
            selected = bwPickDistinctOpenings(rows, settings.perRound);
            if (!selected) continue;
            selectedBucket = bucket;
            break;
          }
        }
        if (!selected || !selectedBucket) throw new Error(`Не удалось собрать раунд ${roundIndex + 1} без повторяющихся версий одного OP/ED.`);
        selected.forEach(id => unused.delete(id));
        unusedGroupKeys.delete(selectedBucket.key);
        const remainingRows = candidates.filter(opening => unused.has(String(opening.id)));
        if (bwDistinctVariantCount(remainingRows) < settings.perRound) unused = new Set(candidates.map(opening => String(opening.id)));
        rounds.push({ index: roundIndex, groupKey: selectedBucket.key, groupLabel: selectedBucket.label, openingIds: selected });
      }
      return { rounds, candidateCount: candidates.length, bannedKeys, requiredKeys };
    }

    function bwSubmissionId(gameId, roundIndex, userKey) {
      return `${String(gameId)}__${Number(roundIndex)}__${normalizeNickname(userKey)}`;
    }

    function bwRoundSubmissions(room = bestWorstRoom, roundIndex = Number(room?.currentRound || 0)) {
      if (!room?.gameId) return [];
      return bestWorstSubmissions.filter(row => String(row.gameId) === String(room.gameId) && Number(row.roundIndex) === Number(roundIndex));
    }

    function bwOwnSubmission(room = bestWorstRoom) {
      const key = bwCurrentUserKey();
      return bwRoundSubmissions(room).find(row => normalizeNickname(row.guesserKey || row.guesserName) === key) || null;
    }

    function bwEnsureDraft(room, round, players) {
      const key = `${room?.gameId || ''}:${round?.index ?? ''}:${bwCurrentUserKey()}`;
      if (bestWorstDraftKey === key) return;
      bestWorstDraftKey = key;
      const saved = bwOwnSubmission(room);
      bestWorstDraft = {};
      players.forEach(player => {
        const row = saved?.answers?.[player.key] || {};
        bestWorstDraft[player.key] = { best: String(row.best || ''), worst: String(row.worst || '') };
      });
    }

    function bwOpeningName(id) {
      return getMixedOpeningTitle(openingsById.get(String(id)) || { title: 'Неизвестный OP/ED' }, normalizeBestWorstSettings(bestWorstRoom?.settings).typeFilter === 'both');
    }

    function bwRenderMedia(opening) {
      const source = getGuessPlaybackSource(opening);
      if (source?.kind === 'direct') return `<div class="ev-bw-media"><video controls preload="metadata" playsinline src="${escapeHtml(source.url)}"></video></div>`;
      if (source?.kind === 'youtube') return `<div class="ev-bw-media"><iframe loading="lazy" src="https://www.youtube.com/embed/${escapeHtml(source.videoId)}?rel=0" title="${escapeHtml(getOpeningTitle(opening))}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
      if (opening.image) return `<div class="ev-bw-media"><img class="oc-track-image"${coverPositionAttribute(opening)} src="${escapeHtml(opening.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" /></div>`;
      return '<div class="ev-bw-media">Видео недоступно</div>';
    }

    function bwAnswerOptions(round, selected, blocked = '') {
      return `<option value="">— не выбрано —</option>${(round.openingIds || []).map(id => `<option value="${escapeHtml(id)}" ${String(selected) === String(id) ? 'selected' : ''} ${String(blocked) === String(id) && String(selected) !== String(id) ? 'disabled' : ''}>${escapeHtml(bwOpeningName(id))}</option>`).join('')}`;
    }

    async function bwSaveLobby() {
      if (!isAdmin()) return;
      const name = String(myName || '').trim();
      const key = normalizeNickname(name);
      if (!key) { bestWorstStatus = 'Сначала введи никнейм.'; render(); return; }
      const settings = normalizeBestWorstSettings(bestWorstFilters);
      const existingPlayers = bestWorstRoom?.status === 'lobby' ? bwPlayers(bestWorstRoom).map(player => ({ ...player, ready: false })) : [];
      if (!existingPlayers.some(player => player.key === key)) existingPlayers.unshift({ key, name, ownerUid:currentActorUid(), ready: false });
      const gameId = bestWorstRoom?.status === 'lobby' ? bestWorstRoom.gameId : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      bestWorstStatus = 'Сохраняю лобби…';
      try {
        await setDoc(bwRoomDoc(), {
          ...(pendingEventRoomMetadata || {}),
          roomType: 'bestworst',
          title: pendingEventRoomMetadata?.title || bestWorstRoom?.title || `Лобби ${name}`,
          gameId,
          status: 'lobby',
          phase: 'lobby',
          hostKey: key,
          hostName: name,
          hostUid: currentActorUid(),
          memberUids: [currentActorUid()],
          settings,
          players: existingPlayers,
          rounds: [],
          currentRound: 0,
          candidateCount: 0,
          updatedAtLocal: new Date().toISOString(),
          updatedAt: serverTimestamp()
        });
        await registerEventRoom('bestworst', eventRoomId('bestworst'));
        pendingEventRoomMetadata = null;
        bestWorstStatus = 'Лобби сохранено. После изменения настроек готовность участников сброшена.';
      } catch (error) {
        console.error('best/worst lobby save failed', error);
        bestWorstStatus = 'Не удалось сохранить лобби.';
        render();
      }
    }

    async function bwJoinLobby() {
      if (!bestWorstRoom || bestWorstRoom.status !== 'lobby') return;
      if (bestWorstRoom.joinLocked) { bestWorstStatus = 'Ведущий закрыл вступление в это лобби.'; render(); return; }
      const name = String(myName || '').trim();
      const key = normalizeNickname(name);
      if (!key) { bestWorstStatus = 'Сначала введи никнейм.'; render(); return; }
      const players = bwPlayers(bestWorstRoom);
      if (!players.some(player => player.key === key)) players.push({ key, name, ownerUid:currentActorUid(), ready: false });
      await removeSelfFromSpectators('bestworst', bestWorstRoom);
      await setDoc(bwRoomDoc(), { players, memberUids:[...new Set([...(bestWorstRoom.memberUids || []), currentActorUid()])], updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
    }

    async function bwLeaveGame() {
      if (!bestWorstRoom) return;
      const room = bestWorstRoom;
      const key = bwCurrentUserKey();
      if (!key || !bwPlayers(room).some(player => player.key === key)) return;
      if (!confirm('Покинуть состав игроков? Кнопка «В главное меню ивента» позволяет выйти из просмотра, оставаясь в игре.')) return;
      const remaining = bwPlayers(room).filter(player => player.key !== key);
      try {
        if (room.status === 'playing') {
          const submissionRef = doc(db, BW_SUBMISSION_COLLECTION, bwSubmissionId(room.gameId, Number(room.currentRound || 0), key));
          await deleteDoc(submissionRef).catch(() => {});
        }
        if (remaining.length < 2) {
          await deleteDoc(bwRoomDoc());
          bestWorstStatus = 'Игроков стало меньше двух — игра завершена.';
        } else {
          const patch = { players: remaining, memberUids:remaining.map(player => String(player.ownerUid || '')).filter(Boolean), updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() };
          if (normalizeNickname(room.hostKey) === key || !remaining.some(player => player.key === normalizeNickname(room.hostKey))) {
            patch.hostKey = remaining[0].key;
            patch.hostName = remaining[0].name;
            patch.hostUid = String(remaining[0].ownerUid || '');
          }
          if (room.status === 'draft') {
            const keepPlayers = values => Object.fromEntries(Object.entries(values || {}).filter(([playerKey]) => remaining.some(player => player.key === playerKey)));
            patch.banChoices = keepPlayers(room.banChoices);
            patch.banSelections = keepPlayers(room.banSelections);
            patch.antiBanChoices = keepPlayers(room.antiBanChoices);
            patch.antiBanSelections = keepPlayers(room.antiBanSelections);
            const settings = normalizeBestWorstSettings(room.settings);
            if (room.phase === 'ban' && remaining.every(player => patch.banSelections[player.key])) {
              const bannedKeys = [...new Set(remaining.map(player => patch.banSelections[player.key]).filter(Boolean))];
              const { buckets } = bwDraftEligibleBuckets(settings, bannedKeys);
              patch.phase = 'antiban';
              patch.bannedGroupKeys = bannedKeys;
              patch.antiBanChoices = bwDraftChoiceMap(buckets, remaining);
              patch.antiBanSelections = {};
            } else if (room.phase === 'antiban' && remaining.every(player => patch.antiBanSelections[player.key])) {
              const bannedKeys = [...new Set(Object.values(patch.banSelections).filter(Boolean))];
              const requiredKeys = [...new Set(remaining.map(player => patch.antiBanSelections[player.key]).filter(Boolean))];
              await bwLaunchBestWorst(settings, remaining, bannedKeys, requiredKeys);
              bestWorstStatus = 'Ты вышел. Остальные продолжают игру.';
              return;
            }
          }
          await setDoc(bwRoomDoc(), patch, { merge: true });
          bestWorstStatus = 'Ты вышел из игры. Остальные продолжают.';
        }
        bestWorstDraftKey = '';
        bestWorstDraft = {};
        bestWorstStatusKey = '';
      } catch (error) {
        console.error('bestWorst leave failed', error);
        bestWorstStatus = error?.message || 'Не удалось выйти из игры.';
        render();
      }
    }
    async function bwToggleReady() {
      if (!bestWorstRoom || bestWorstRoom.status !== 'lobby') return;
      const name = String(myName || '').trim();
      const key = normalizeNickname(name);
      if (!key) { bestWorstStatus = 'Сначала введи никнейм.'; render(); return; }
      const players = bwPlayers(bestWorstRoom);
      const index = players.findIndex(player => player.key === key);
      if (index < 0) players.push({ key, name, ownerUid:currentActorUid(), ready: true });
      else players[index] = { ...players[index], name, ownerUid:players[index].ownerUid || currentActorUid(), ready: !players[index].ready };
      await setDoc(bwRoomDoc(), { players, memberUids:[...new Set([...(bestWorstRoom.memberUids || []), currentActorUid()])], updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
    }

    async function bwLaunchBestWorst(settings, players, bannedKeys = [], requiredKeys = []) {
      const built = bwBuildRounds(settings, players, { bannedKeys, requiredKeys });
      await setDoc(bwRoomDoc(), {
        status: 'playing',
        phase: 'answering',
        players,
        rounds: built.rounds,
        currentRound: 0,
        candidateCount: built.candidateCount,
        bannedGroupKeys: built.bannedKeys,
        antiBanGroupKeys: built.requiredKeys,
        startedAtLocal: new Date().toISOString(),
        updatedAtLocal: new Date().toISOString(),
        updatedAt: serverTimestamp()
      }, { merge: true });
      bestWorstDraftKey = '';
      bestWorstRenderedRoundKey = '';
      bestWorstStatus = '';
    }

    async function bwBeginBanDraft(settings, players) {
      if (settings.grouping === 'none') throw new Error('Для бана и антибана выбери группировку: франшиза, исполнитель, студия или другую.');
      if (players.length > settings.rounds) throw new Error(`При бане и антибане раундов должно быть не меньше, чем игроков: сейчас игроков ${players.length}, а раундов ${settings.rounds}.`);
      const { buckets } = bwDraftEligibleBuckets(settings);
      const banChoices = bwDraftChoiceMap(buckets, players);
      await setDoc(bwRoomDoc(), {
        status: 'draft',
        phase: 'ban',
        players,
        banChoices,
        banSelections: {},
        antiBanChoices: {},
        antiBanSelections: {},
        bannedGroupKeys: [],
        antiBanGroupKeys: [],
        rounds: [],
        currentRound: 0,
        updatedAtLocal: new Date().toISOString(),
        updatedAt: serverTimestamp()
      }, { merge: true });
      bestWorstStatus = '';
    }

    async function bwChooseDraftCard(kind, groupKey) {
      const room = bestWorstRoom;
      const userKey = bwCurrentUserKey();
      if (!room || room.status !== 'draft' || !userKey) return;
      const isBan = kind === 'ban';
      if ((isBan && room.phase !== 'ban') || (!isBan && room.phase !== 'antiban')) return;
      const choicesField = isBan ? 'banChoices' : 'antiBanChoices';
      const selectionsField = isBan ? 'banSelections' : 'antiBanSelections';
      const choices = Array.isArray(room[choicesField]?.[userKey]) ? room[choicesField][userKey] : [];
      if (!choices.some(choice => String(choice.key) === String(groupKey))) return;
      const players = bwReadyPlayers(room);
      if (!players.some(player => player.key === userKey)) return;
      const selections = { ...(room[selectionsField] || {}), [userKey]: String(groupKey) };
      try {
        if (!players.every(player => selections[player.key])) {
          await setDoc(bwRoomDoc(), { [selectionsField]: selections, updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
          return;
        }
        const settings = normalizeBestWorstSettings(room.settings);
        if (isBan) {
          const bannedKeys = [...new Set(players.map(player => selections[player.key]).filter(Boolean))];
          const { buckets } = bwDraftEligibleBuckets(settings, bannedKeys);
          const antiBanChoices = bwDraftChoiceMap(buckets, players);
          await setDoc(bwRoomDoc(), {
            phase: 'antiban',
            banSelections: selections,
            bannedGroupKeys: bannedKeys,
            antiBanChoices,
            antiBanSelections: {},
            updatedAtLocal: new Date().toISOString(),
            updatedAt: serverTimestamp()
          }, { merge: true });
        } else {
          const bannedKeys = [...new Set(Object.values(room.banSelections || {}).map(String).filter(Boolean))];
          const requiredKeys = [...new Set(players.map(player => selections[player.key]).filter(Boolean))];
          await bwLaunchBestWorst(settings, players, bannedKeys, requiredKeys);
        }
      } catch (error) {
        console.error('best/worst draft choice failed', error);
        bestWorstStatus = error?.message || 'Не удалось сохранить выбор.';
        render();
      }
    }

    async function bwStartGame() {
      if (!bwIsHost() || !bestWorstRoom || bestWorstRoom.status !== 'lobby') return;
      const players = bwReadyPlayers(bestWorstRoom);
      if (players.length < 2) { bestWorstStatus = 'Для запуска должны нажать «Готов» хотя бы два человека.'; render(); return; }
      const settings = normalizeBestWorstSettings(bestWorstRoom.settings);
      try {
        if (settings.banDraft) await bwBeginBanDraft(settings, players);
        else await bwLaunchBestWorst(settings, players);
      } catch (error) {
        console.error('best/worst start failed', error);
        bestWorstStatus = error?.message || 'Не удалось собрать раунды.';
        render();
      }
    }

    async function bwSubmitRound() {
      const room = bestWorstRoom;
      if (!room || room.status !== 'playing' || room.phase !== 'answering') return;
      const userKey = bwCurrentUserKey();
      const players = bwReadyPlayers(room);
      const me = players.find(player => player.key === userKey);
      if (!me) { bestWorstStatus = 'Ты не входишь в список готовых участников этой игры.'; bwPatchRoundUi(); return; }
      const settings = normalizeBestWorstSettings(room.settings);
      const ownChoice = bestWorstDraft[userKey] || {};
      if (bwModeUses(settings, 'best') && !ownChoice.best) { bestWorstStatus = 'Поставь себе флажок «Лучшее».'; bwPatchRoundUi(); return; }
      if (bwModeUses(settings, 'worst') && !ownChoice.worst) { bestWorstStatus = 'Поставь себе флажок «Худшее».'; bwPatchRoundUi(); return; }
      if (settings.mode === 'both' && ownChoice.best === ownChoice.worst) { bestWorstStatus = 'Один элемент не может быть одновременно твоим лучшим и худшим.'; bwPatchRoundUi(); return; }
      for (const player of players.filter(player => player.key !== userKey)) {
        const answer = bestWorstDraft[player.key] || {};
        if (bwModeUses(settings, 'best') && !answer.best) { bestWorstStatus = `Не выбрано лучшее для пользователя ${player.name}.`; bwPatchRoundUi(); return; }
        if (bwModeUses(settings, 'worst') && !answer.worst) { bestWorstStatus = `Не выбрано худшее для пользователя ${player.name}.`; bwPatchRoundUi(); return; }
        if (settings.mode === 'both' && answer.best === answer.worst) { bestWorstStatus = `У пользователя ${player.name} один элемент не может быть одновременно лучшим и худшим.`; bwPatchRoundUi(); return; }
      }
      const answers = {};
      players.forEach(player => {
        const row = bestWorstDraft[player.key] || {};
        answers[player.key] = { best: String(row.best || ''), worst: String(row.worst || '') };
      });
      try {
        const alreadySubmitted = new Set(bwRoundSubmissions(room).map(row => normalizeNickname(row.guesserKey || row.guesserName)));
        await setDoc(doc(db, BW_SUBMISSION_COLLECTION, bwSubmissionId(room.gameId, room.currentRound, userKey)), {
          gameId: room.gameId,
          roundIndex: Number(room.currentRound || 0),
          guesserKey: userKey,
          guesserName: String(myName || userKey),
          ownerUid: currentActorUid(),
          answers,
          submittedAtLocal: new Date().toISOString(),
          submittedAt: serverTimestamp()
        });
        alreadySubmitted.add(userKey);
        if (players.every(player => alreadySubmitted.has(player.key))) {
          await setDoc(bwRoomDoc(), { phase: 'results', updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
          bestWorstStatus = '';
        } else {
          bestWorstStatus = 'Ответ сохранён. Его можно изменить, пока не ответили остальные участники.';
          bwPatchRoundUi();
        }
      } catch (error) {
        console.error('best/worst submission failed', error);
        bestWorstStatus = 'Не удалось сохранить ответ.';
        bwPatchRoundUi();
      }
    }

    async function bwMaybeAutoReveal() {
      const room = bestWorstRoom;
      if (bestWorstRevealPending || !room || room.status !== 'playing' || room.phase !== 'answering') return;
      const players = bwReadyPlayers(room);
      if (players.length < 2) return;
      const submittedKeys = new Set(bwRoundSubmissions(room).map(row => normalizeNickname(row.guesserKey || row.guesserName)));
      if (!players.every(player => submittedKeys.has(player.key))) return;
      bestWorstRevealPending = true;
      try {
        await setDoc(bwRoomDoc(), {
          phase: 'results',
          updatedAtLocal: new Date().toISOString(),
          updatedAt: serverTimestamp()
        }, { merge: true });
      } catch (error) {
        console.error('best/worst auto reveal failed', error);
        bestWorstStatus = 'Все ответили, но не удалось открыть результаты.';
        scheduleRender();
      } finally {
        bestWorstRevealPending = false;
      }
    }

    async function bwNextRound() {
      if (!bwIsHost() || !bestWorstRoom || bestWorstRoom.phase !== 'results') return;
      const next = Number(bestWorstRoom.currentRound || 0) + 1;
      const total = Array.isArray(bestWorstRoom.rounds) ? bestWorstRoom.rounds.length : 0;
      if (next >= total) {
        await setDoc(bwRoomDoc(), { status: 'finished', phase: 'finished', updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
      } else {
        await setDoc(bwRoomDoc(), { currentRound: next, phase: 'answering', updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
      }
      bestWorstDraftKey = '';
      bestWorstRenderedRoundKey = '';
      bestWorstStatus = '';
    }

    async function bwResetGame() {
      if (!bwIsHost()) return;
      if (!confirm('Удалить текущее лобби/игру? Старые ответы останутся в архивной коллекции, но больше не будут отображаться.')) return;
      await deleteDoc(bwRoomDoc());
      bestWorstRoom = null;
      bestWorstDraftKey = '';
      bestWorstRenderedRoundKey = '';
      bestWorstStatus = 'Текущая игра удалена.';
      render();
    }

    function bwRoundTruth(room, roundIndex) {
      const round = room?.rounds?.[Number(roundIndex)] || {};
      const players = bwReadyPlayers(room);
      const submissions = bwRoundSubmissions(room, roundIndex);
      const byPlayer = new Map(submissions.map(row => [normalizeNickname(row.guesserKey || row.guesserName), row]));
      const truth = {};
      players.forEach(player => {
        const ownSubmission = byPlayer.get(player.key);
        const ownChoice = ownSubmission?.answers?.[player.key] || ownSubmission?.ownChoice || null;
        if (ownChoice && (ownChoice.best || ownChoice.worst)) {
          truth[player.key] = {
            name: player.name,
            bestIds: ownChoice.best ? [String(ownChoice.best)] : [],
            worstIds: ownChoice.worst ? [String(ownChoice.worst)] : []
          };
        } else if (round.truth?.[player.key]) {
          truth[player.key] = round.truth[player.key];
        }
      });
      return truth;
    }

    function bwSubmissionScore(room, roundIndex, submission, settings) {
      let score = 0;
      let max = 0;
      const details = {};
      const guesserKey = normalizeNickname(submission?.guesserKey || submission?.guesserName);
      Object.entries(bwRoundTruth(room, roundIndex)).forEach(([targetKey, truth]) => {
        if (normalizeNickname(targetKey) === guesserKey) return;
        const answer = submission?.answers?.[targetKey] || {};
        let targetScore = 0;
        let targetMax = 0;
        if (bwModeUses(settings, 'best')) { targetMax += 1; if ((truth.bestIds || []).includes(String(answer.best || ''))) targetScore += 1; }
        if (bwModeUses(settings, 'worst')) { targetMax += 1; if ((truth.worstIds || []).includes(String(answer.worst || ''))) targetScore += 1; }
        score += targetScore;
        max += targetMax;
        details[targetKey] = { score: targetScore, max: targetMax };
      });
      return { score, max, details };
    }

    function bwPossibleScore(room, roundIndex, playerKey) {
      const truth = bwRoundTruth(room, roundIndex);
      const targets = Object.keys(truth).filter(targetKey => normalizeNickname(targetKey) !== normalizeNickname(playerKey));
      return targets.length * (normalizeBestWorstSettings(room.settings).mode === 'both' ? 2 : 1);
    }

    function bwTieOrderValue(seed, playerKey) {
      const text = `${String(seed || '')}|${normalizeNickname(playerKey)}`;
      let hash = 2166136261;
      for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
      return hash >>> 0;
    }

    function bwSortScoreRows(rows, room, seedSuffix = '') {
      const seed = `${room?.gameId || 'game'}:${seedSuffix}`;
      return [...rows].sort((a, b) => {
        const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
        if (scoreDiff) return scoreDiff;
        const randomDiff = bwTieOrderValue(seed, a.key || a.name) - bwTieOrderValue(seed, b.key || b.name);
        if (randomDiff) return randomDiff;
        return compareNatural(a.name, b.name);
      });
    }

    function bwAssignPlaces(rows) {
      let place = 0;
      let previousScore = null;
      return rows.map((row, index) => {
        const score = Number(row.score || 0);
        if (previousScore === null || score !== previousScore) place = index + 1;
        previousScore = score;
        return { ...row, place };
      });
    }

    function bwScoreboard(room, upToRound = null, seedSuffix = '') {
      const players = bwReadyPlayers(room);
      const settings = normalizeBestWorstSettings(room.settings);
      const lastRound = upToRound == null ? (room.rounds?.length || 0) - 1 : Number(upToRound);
      const rows = players.map(player => ({ ...player, score: 0, max: 0 }));
      const byKey = new Map(rows.map(row => [row.key, row]));
      for (let index = 0; index <= lastRound; index += 1) {
        if (!room.rounds?.[index]) continue;
        rows.forEach(row => { row.max += bwPossibleScore(room, index, row.key); });
        bwRoundSubmissions(room, index).forEach(submission => {
          const key = normalizeNickname(submission.guesserKey || submission.guesserName);
          const row = byKey.get(key);
          if (!row) return;
          const result = bwSubmissionScore(room, index, submission, settings);
          row.score += result.score;
        });
      }
      const tieSeed = seedSuffix || `scoreboard-after-${lastRound}`;
      return bwSortScoreRows(rows, room, tieSeed);
    }

    function bwPlayersForRound(room) {
      const roundIndex = Math.max(0, Number(room?.currentRound || 0));
      return bwScoreboard(room, roundIndex - 1, `round-${roundIndex}-player-order`)
        .map(row => ({ key: row.key, name: row.name, ready: true }));
    }

    function bwRenderScoreboard(room, currentOnly = false) {
      const settings = normalizeBestWorstSettings(room.settings);
      const roundIndex = Number(room.currentRound || 0);
      let rows;
      if (currentOnly) {
        const unsorted = bwReadyPlayers(room).map(player => {
          const submission = bwRoundSubmissions(room).find(row => normalizeNickname(row.guesserKey || row.guesserName) === player.key);
          const result = submission ? bwSubmissionScore(room, roundIndex, submission, settings) : { score: 0, max: bwPossibleScore(room, roundIndex, player.key) };
          return { ...player, ...result };
        });
        rows = bwSortScoreRows(unsorted, room, `round-${roundIndex}-result-order`);
      } else rows = bwScoreboard(room, roundIndex, `cumulative-after-${roundIndex}`);
      const rankedRows = bwAssignPlaces(rows);
      return `<div class="ev-bw-score-table">${rankedRows.map(row => `<div class="ev-bw-score-row"><div class="ev-bw-score-rank">${row.place}</div><div class="ev-bw-score-name">${escapeHtml(row.name)}</div><div class="ev-bw-score-value">${row.score}/${row.max}</div></div>`).join('')}</div>`;
    }

    function bwRenderLobby() {
      const room = bestWorstRoom;
      const settings = bwCurrentSettings();
      const players = bwPlayers(room);
      const ready = bwReadyPlayers(room);
      const meKey = bwCurrentUserKey();
      const me = players.find(player => player.key === meKey);
      const typeCandidates = openings.filter(row => settings.typeFilter === 'both' || row.type === settings.typeFilter);
      const years = [...new Set(typeCandidates.map(row => Number(row.year)).filter(Number.isFinite))].sort((a, b) => b - a);
      const users = guessUserOptions();
      const selectedUsers = new Set((settings.users || []).map(normalizeNickname).filter(Boolean));
      const candidates = getBestWorstCandidates(settings);
      const hostDisabled = bwIsHost() ? '' : 'disabled';
      const sourceDisabled = settings.source !== 'ratings';
      const banDraftIssue = settings.banDraft && settings.grouping === 'none' ? 'Для бана и антибана выбери группировку.' : (settings.banDraft && ready.length > settings.rounds ? `Раундов должно быть не меньше, чем готовых игроков: ${ready.length}.` : '');
      const canStart = bwIsHost() && ready.length >= 2 && !banDraftIssue;
      appEl.innerHTML = `
        <div class="ev-bw-shell">
          <section class="ev-panel-head">
            <div><div class="ev-section-label">Сетевой ивент</div><h2>Угадай лучшее / худшее</h2><div class="ev-hint">Каждый готовый участник ставит флажки только себе и угадывает флажки остальных игроков. Себя угадывать не нужно. Запуск доступен минимум с двух готовых игроков.</div></div>
            ${bwIsHost() && room ? '<button type="button" class="ev-btn-danger" id="ev-bw-reset">Удалить текущую игру</button>' : ''}
          </section>
          <div class="ev-bw-lobby-grid">
            <section class="ev-guess-filter-card">
              <div class="ev-guess-card-head"><div><h3>Лобби</h3><div class="ev-hint">${room ? `Создатель: ${escapeHtml(room.hostName || 'админ')}` : 'Лобби ещё не создано.'}</div></div></div>
              <div class="ev-bw-player-list">
                ${players.length ? players.map(player => `<div class="ev-bw-player ${player.ready ? 'ready' : ''}"><div class="ev-bw-player-name">${escapeHtml(player.name)}${player.key === meKey ? ' · вы' : ''}</div><div class="ev-bw-player-state">${player.ready ? '✓ ГОТОВ' : 'НЕ ГОТОВ'}</div></div>`).join('') : '<div class="ev-guess-empty">Участников пока нет.</div>'}
              </div>
              <div class="ev-bw-summary-strip"><span class="ev-bw-pill">Участников: <strong>${players.length}</strong></span><span class="ev-bw-pill">Готовы: <strong>${ready.length}</strong></span><span class="ev-bw-pill">Минимум: <strong>2</strong></span></div>
              <div class="ev-actions" style="margin-top:12px;justify-content:flex-start;">
                ${room && !me ? `<button type="button" class="ev-btn-secondary" id="ev-bw-join" ${room.joinLocked ? 'disabled' : ''}>${room.joinLocked ? 'Вступление закрыто' : 'Присоединиться'}</button>` : ''}
                ${room && me ? `<button type="button" class="${me.ready ? 'ev-btn-ghost' : 'ev-btn-secondary'}" id="ev-bw-ready">${me.ready ? 'Отменить готовность' : 'Готов'}</button><button type="button" class="ev-btn-ghost" id="ev-bw-leave">Выйти из лобби</button>` : ''}
                ${room ? `<button type="button" class="ev-btn-main" id="ev-bw-start" ${canStart ? '' : 'disabled'}>Запустить игру</button>` : ''}
              </div>
              <div class="ev-status-line ${ready.length >= 2 && !banDraftIssue ? 'ok' : 'warn'}">${banDraftIssue || (ready.length >= 2 ? 'Минимум готовых набран.' : 'Ждём хотя бы двух готовых участников.')}</div>
            </section>

            <section class="ev-guess-filter-card">
              <div class="ev-guess-card-head"><div><h3>Параметры и фильтры</h3><div class="ev-hint">Можно выбрать только опенинги, только эндинги или оба типа сразу. Поля названия, четырёх вариантов, франшизы, длины фрагмента и прослушиваний здесь отсутствуют.</div></div><button type="button" class="ev-btn-ghost" id="ev-bw-defaults" ${hostDisabled}>Сбросить</button></div>
              <div class="ev-guess-grid">
                <label class="ev-guess-field wide"><span class="ev-guess-label">Что угадывать</span><select id="ev-bw-mode" ${hostDisabled}><option value="best" ${settings.mode === 'best' ? 'selected' : ''}>Только лучшее</option><option value="worst" ${settings.mode === 'worst' ? 'selected' : ''}>Только худшее</option><option value="both" ${settings.mode === 'both' ? 'selected' : ''}>Лучшее и худшее</option></select></label>
                <label class="ev-guess-field wide"><span class="ev-guess-label">Тип</span><select id="ev-bw-type" ${hostDisabled}><option value="both" ${settings.typeFilter === 'both' ? 'selected' : ''}>Опенинги и эндинги</option><option value="OP" ${settings.typeFilter === 'OP' ? 'selected' : ''}>Только опенинги</option><option value="ED" ${settings.typeFilter === 'ED' ? 'selected' : ''}>Только эндинги</option></select></label>
                <label class="ev-guess-field"><span class="ev-guess-label">Элементов за раунд</span><input id="ev-bw-per-round" type="number" min="2" max="20" step="1" value="${settings.perRound}" ${hostDisabled} /></label>
                <label class="ev-guess-field"><span class="ev-guess-label">Количество раундов</span><input id="ev-bw-rounds" type="number" min="1" max="20" step="1" value="${settings.rounds}" ${hostDisabled} /></label>
                <label class="ev-guess-field wide"><span class="ev-guess-label">Группировка</span><select id="ev-bw-grouping" ${hostDisabled}><option value="none" ${settings.grouping === 'none' ? 'selected' : ''}>Без группировки</option><option value="year" ${settings.grouping === 'year' ? 'selected' : ''}>По году</option><option value="yearSeason" ${settings.grouping === 'yearSeason' ? 'selected' : ''}>По году и сезону</option><option value="performer" ${settings.grouping === 'performer' ? 'selected' : ''}>По исполнителю</option><option value="director" ${settings.grouping === 'director' ? 'selected' : ''}>По режиссёру</option><option value="studio" ${settings.grouping === 'studio' ? 'selected' : ''}>По студии</option><option value="franchise" ${settings.grouping === 'franchise' ? 'selected' : ''}>По франшизе</option></select></label>
                <label class="ev-guess-field wide"><span class="ev-guess-label">Предыгровой выбор</span><span class="ev-guess-user ${settings.banDraft ? 'active' : ''}"><input id="ev-bw-ban-draft" type="checkbox" ${settings.banDraft ? 'checked' : ''} ${hostDisabled}/><span>Включить бан и антибан</span></span><span class="ev-guess-note">Каждый игрок выбирает один бан из трёх карточек, затем один обязательный антибан из трёх новых.</span></label>
                <div class="ev-guess-field wide"><span class="ev-guess-label">Начало диапазона</span><div class="ev-season-range-pair"><select id="ev-bw-from-year" ${hostDisabled}>${seasonRangeYearOptions(years, settings.fromYear, 'С самого раннего года')}</select><select id="ev-bw-from-season" ${hostDisabled}>${seasonRangeSeasonOptions(settings.fromSeason)}</select></div></div>
                <div class="ev-guess-field wide"><span class="ev-guess-label">Конец диапазона</span><div class="ev-season-range-pair"><select id="ev-bw-to-year" ${hostDisabled}>${seasonRangeYearOptions(years, settings.toYear, 'По самый поздний год')}</select><select id="ev-bw-to-season" ${hostDisabled}>${seasonRangeSeasonOptions(settings.toSeason)}</select></div><span class="ev-guess-note">Обе границы включаются в выборку.</span></div>
                <label class="ev-guess-field wide"><span class="ev-guess-label">Китайские, фильмы и укороченные</span><select id="ev-bw-content" ${hostDisabled}><option value="all" ${settings.content === 'all' ? 'selected' : ''}>Все</option><option value="default" ${settings.content === 'default' ? 'selected' : ''}>Без китайских, фильмов и укороченных</option><option value="chinese" ${settings.content === 'chinese' ? 'selected' : ''}>С китайскими</option><option value="movie" ${settings.content === 'movie' ? 'selected' : ''}>С фильмами</option><option value="shortened" ${settings.content === 'shortened' ? 'selected' : ''}>С укороченными</option><option value="chinese-movie" ${settings.content === 'chinese-movie' ? 'selected' : ''}>С китайскими и фильмами</option><option value="chinese-shortened" ${settings.content === 'chinese-shortened' ? 'selected' : ''}>С китайскими и укороченными</option><option value="movie-shortened" ${settings.content === 'movie-shortened' ? 'selected' : ''}>С фильмами и укороченными</option></select></label>
                <div class="ev-guess-field full ev-exclusion-field"><span class="ev-guess-label">Кого НЕ будет в игре</span><select id="ev-bw-excluded" class="ev-exclusion-native" multiple hidden ${hostDisabled}>${gameExcludedEntityOptions(settings.excludedEntities)}</select><span class="ev-guess-note">Можно исключить сразу несколько студий, режиссёров, исполнителей и франшиз. Все связанные с ними OP/ED не попадут в игру.</span></div>
                <label class="ev-guess-field wide"><span class="ev-guess-label">Откуда брать OP/ED</span><select id="ev-bw-source" ${hostDisabled}><option value="all" ${settings.source === 'all' ? 'selected' : ''}>Из всей базы</option><option value="ratings" ${settings.source === 'ratings' ? 'selected' : ''}>По оценкам пользователей</option></select></label>
                <div class="ev-guess-field wide" style="${sourceDisabled ? 'opacity:.58;' : ''}"><span class="ev-guess-label">Пользователи для фильтра оценок</span><div class="ev-guess-users" id="ev-bw-users">${users.length ? users.map(user => { const active = selectedUsers.has(user.key); return `<label class="ev-guess-user ${active ? 'active' : ''}"><input type="checkbox" value="${escapeHtml(user.key)}" ${active ? 'checked' : ''} ${sourceDisabled || !bwIsHost() ? 'disabled' : ''}/><span>${escapeHtml(user.avatar ? `${user.avatar} ` : '')}${escapeHtml(user.nickname)}</span></label>`; }).join('') : '<span class="ev-guess-note">Пользователи ещё не загрузились.</span>'}</div><span class="ev-guess-note">Это только фильтр выборки OP/ED по оценкам выбранных пользователей. Сами правильные ответы игроки задают своими флажками в раунде.</span></div>
                <div class="ev-guess-field full" style="${sourceDisabled ? 'opacity:.58;' : ''}"><span class="ev-guess-label">Фильтры по оценкам</span><div class="ev-guess-segmented"><button type="button" data-bw-score-logic="and" class="${settings.scoreLogic !== 'or' ? 'active' : ''}" ${sourceDisabled || !isAdmin() ? 'disabled' : ''}>И — выполнить все</button><button type="button" data-bw-score-logic="or" class="${settings.scoreLogic === 'or' ? 'active' : ''}" ${sourceDisabled || !isAdmin() ? 'disabled' : ''}>ИЛИ — достаточно одного</button></div>${[['overall','Общая оценка',settings.scoreOverallCmp,settings.scoreOverallValue],['song','Оценка песни',settings.scoreSongCmp,settings.scoreSongValue],['visual','Оценка визуала',settings.scoreVisualCmp,settings.scoreVisualValue]].map(([key,label,cmp,value]) => `<div class="ev-guess-rating-row"><div class="ev-guess-rating-name">${escapeHtml(label)}</div><select id="ev-bw-score-${key}-cmp" ${sourceDisabled || !isAdmin() ? 'disabled' : ''}><option value="gte" ${cmp === 'gte' ? 'selected' : ''}>Больше или равно</option><option value="gt" ${cmp === 'gt' ? 'selected' : ''}>Больше</option><option value="eq" ${cmp === 'eq' ? 'selected' : ''}>Равно</option><option value="lte" ${cmp === 'lte' ? 'selected' : ''}>Меньше или равно</option><option value="lt" ${cmp === 'lt' ? 'selected' : ''}>Меньше</option></select><input id="ev-bw-score-${key}-value" type="number" min="0.5" max="10" step="0.5" value="${escapeHtml(value ?? '')}" placeholder="не учитывать" ${sourceDisabled || !isAdmin() ? 'disabled' : ''}/></div>`).join('')}</div>
              </div>
              <div class="ev-guess-create-row"><div class="ev-guess-preview">Сейчас под фильтры подходит: <strong>${candidates.length}</strong> элементов · ${escapeHtml(bwTypeLabel(settings.typeFilter))} · с рабочим источником.</div>${bwIsHost() ? `<button type="button" class="ev-btn-main" id="ev-bw-save-lobby">${room ? 'Применить настройки' : 'Создать лобби'}</button>` : ''}</div>
            </section>
          </div>
          ${bestWorstStatus ? `<div class="ev-status-line ${/не удалось|нужно|сначала|не выбрано|не может/i.test(bestWorstStatus) ? 'bad' : 'ok'}">${escapeHtml(bestWorstStatus)}</div>` : ''}
        </div>`;
      bindBestWorstLobbyControls();
    }

    function bindBestWorstLobbyControls() {
      const bind = (selector, key, parser = value => value) => {
        const el = $(selector);
        el?.addEventListener('change', () => {
          bestWorstFilters[key] = parser(el.value);
          if (['fromYear', 'fromSeason', 'toYear', 'toSeason'].includes(key)) Object.assign(bestWorstFilters, normalizeSeasonRange(bestWorstFilters));
          render();
        });
      };
      bind('#ev-bw-mode', 'mode');
      bind('#ev-bw-type', 'typeFilter');
      bind('#ev-bw-per-round', 'perRound', value => bwClamp(value, 2, 20, 6));
      bind('#ev-bw-rounds', 'rounds', value => bwClamp(value, 1, 20, 5));
      bind('#ev-bw-grouping', 'grouping');
      $('#ev-bw-ban-draft')?.addEventListener('change', event => { bestWorstFilters.banDraft = Boolean(event.target.checked); render(); });
      bind('#ev-bw-from-year', 'fromYear', value => String(value || ''));
      bind('#ev-bw-from-season', 'fromSeason');
      bind('#ev-bw-to-year', 'toYear', value => String(value || ''));
      bind('#ev-bw-to-season', 'toSeason');
      bind('#ev-bw-content', 'content');
      bindGameExclusionSelect('#ev-bw-excluded', values => { bestWorstFilters.excludedEntities = values; render(); });
      bind('#ev-bw-source', 'source');
      bind('#ev-bw-score-overall-cmp', 'scoreOverallCmp');
      bind('#ev-bw-score-song-cmp', 'scoreSongCmp');
      bind('#ev-bw-score-visual-cmp', 'scoreVisualCmp');
      const parseScore = value => { const raw = String(value || '').trim(); const number = Number(raw); return raw && Number.isFinite(number) ? Math.max(.5, Math.min(10, number)) : ''; };
      bind('#ev-bw-score-overall-value', 'scoreOverallValue', parseScore);
      bind('#ev-bw-score-song-value', 'scoreSongValue', parseScore);
      bind('#ev-bw-score-visual-value', 'scoreVisualValue', parseScore);
      document.querySelectorAll('[data-bw-score-logic]').forEach(button => button.addEventListener('click', () => { bestWorstFilters.scoreLogic = button.dataset.bwScoreLogic === 'or' ? 'or' : 'and'; render(); }));
      document.querySelectorAll('#ev-bw-users input[type="checkbox"]').forEach(input => input.addEventListener('change', () => { const users = new Set((bestWorstFilters.users || []).map(normalizeNickname)); const key = normalizeNickname(input.value); input.checked ? users.add(key) : users.delete(key); bestWorstFilters.users = [...users]; render(); }));
      $('#ev-bw-defaults')?.addEventListener('click', () => { Object.assign(bestWorstFilters, normalizeBestWorstSettings({ mode:'both', typeFilter:'OP', perRound:6, rounds:5, grouping:'none', source:'ratings', content:'all' })); render(); });
      $('#ev-bw-save-lobby')?.addEventListener('click', bwSaveLobby);
      $('#ev-bw-join')?.addEventListener('click', bwJoinLobby);
      $('#ev-bw-ready')?.addEventListener('click', bwToggleReady);
      $('#ev-bw-leave')?.addEventListener('click', bwLeaveGame);
      $('#ev-bw-start')?.addEventListener('click', bwStartGame);
      $('#ev-bw-reset')?.addEventListener('click', bwResetGame);
    }

    function bwDraftSelectionLabel(room, field, playerKey) {
      const selectedKey = String(room?.[field]?.[playerKey] || '');
      if (!selectedKey) return '';
      const choiceField = field === 'banSelections' ? 'banChoices' : 'antiBanChoices';
      const choice = (room?.[choiceField]?.[playerKey] || []).find(item => String(item.key) === selectedKey);
      return String(choice?.label || selectedKey);
    }

    function bwRenderDraft() {
      const room = bestWorstRoom;
      const players = bwReadyPlayers(room);
      const meKey = bwCurrentUserKey();
      const me = players.find(player => player.key === meKey);
      const isBan = room?.phase === 'ban';
      const choicesField = isBan ? 'banChoices' : 'antiBanChoices';
      const selectionsField = isBan ? 'banSelections' : 'antiBanSelections';
      const selections = room?.[selectionsField] || {};
      const choices = me ? (Array.isArray(room?.[choicesField]?.[meKey]) ? room[choicesField][meKey] : []) : [];
      const selectedKey = String(selections[meKey] || '');
      const done = players.filter(player => selections[player.key]).length;
      const title = isBan ? 'Выбери бан' : 'Выбери антибан';
      const hint = isBan
        ? 'Выбранная группа и все относящиеся к ней карточки гарантированно не попадут в игру.'
        : 'Выбранная группа гарантированно получит хотя бы один отдельный раунд. Забанированные группы здесь уже исключены.';
      appEl.innerHTML = `
        <div class="ev-bw-shell">
          <section class="ev-panel-head"><div><div class="ev-section-label">Предыгровой этап · ${isBan ? 'Бан' : 'Антибан'}</div><h2>${title}</h2><div class="ev-hint">${hint}</div></div><div class="ev-actions">${me ? '<button type="button" class="ev-btn-ghost" id="ev-bw-leave">Выйти</button>' : ''}${isAdmin() ? '<button type="button" class="ev-btn-danger" id="ev-bw-reset">Удалить игру</button>' : ''}</div></section>
          <section class="ev-guess-filter-card">
            <div class="ev-guess-card-head"><div><h3>${me ? 'Твои три варианта' : 'Ты наблюдаешь за выбором'}</h3><div class="ev-hint">Выбрали: ${done} из ${players.length}. После выбора всех игроков этап переключится автоматически.</div></div></div>
            ${me ? `<div class="ev-bw-opening-grid">${choices.map(choice => { const active = selectedKey === String(choice.key); return `<button type="button" class="ev-bw-opening ${active ? (isBan ? 'active-worst' : 'active-best') : ''}" data-bw-draft-kind="${isBan ? 'ban' : 'antiban'}" data-bw-draft-key="${escapeHtml(choice.key)}" ${selectedKey ? 'disabled' : ''}><div class="ev-bw-opening-body"><div class="ev-section-label">${isBan ? 'Отправить в бан' : 'Гарантировать раунд'}</div><div class="ev-bw-opening-title">${escapeHtml(choice.label)}</div></div></button>`; }).join('')}</div>` : '<div class="ev-guess-empty">В текущую игру можно только смотреть.</div>'}
            ${selectedKey ? `<div class="ev-status-line ok">Выбор сохранён: <strong>${escapeHtml(bwDraftSelectionLabel(room, selectionsField, meKey))}</strong>. Ждём остальных.</div>` : ''}
          </section>
          <section class="ev-guess-filter-card"><h3 style="margin-top:0">Участники</h3><div class="ev-bw-player-list">${players.map(player => `<div class="ev-bw-player ${selections[player.key] ? 'ready' : ''}"><div class="ev-bw-player-name">${escapeHtml(player.name)}</div><div class="ev-bw-player-state">${selections[player.key] ? '✓ ВЫБРАЛ' : 'ВЫБИРАЕТ'}</div></div>`).join('')}</div></section>
          ${bestWorstStatus ? `<div class="ev-status-line warn">${escapeHtml(bestWorstStatus)}</div>` : ''}
        </div>`;
      document.querySelectorAll('[data-bw-draft-key]').forEach(button => button.addEventListener('click', () => bwChooseDraftCard(button.dataset.bwDraftKind, button.dataset.bwDraftKey)));
      $('#ev-bw-leave')?.addEventListener('click', bwLeaveGame);
      $('#ev-bw-reset')?.addEventListener('click', bwResetGame);
    }
    function bwRenderRound() {
      const room = bestWorstRoom;
      const players = bwPlayersForRound(room);
      const settings = normalizeBestWorstSettings(room.settings);
      const roundIndex = Number(room.currentRound || 0);
      const round = room.rounds?.[roundIndex];
      if (!round) { appEl.innerHTML = '<div class="ev-empty">Раунд не найден.</div>'; return; }
      bwEnsureDraft(room, round, players);
      const submissions = bwRoundSubmissions(room);
      const submittedKeys = new Set(submissions.map(row => normalizeNickname(row.guesserKey || row.guesserName)));
      const meKey = bwCurrentUserKey();
      const me = players.find(player => player.key === meKey);
      const ownSubmitted = submittedKeys.has(meKey);
      const canAnswer = Boolean(me) && room.phase === 'answering';
      const ownAnswer = bestWorstDraft[meKey] || {};
      const guessTargets = players.filter(player => player.key !== meKey);
      const phaseResults = room.phase === 'results';
      const next = phaseResults && isAdmin()
        ? `<button type="button" class="ev-btn-main" id="ev-bw-next">${roundIndex + 1 >= room.rounds.length ? 'Показать итог' : 'Следующий раунд'}</button>`
        : '';
      const concreteGroup = bwConcreteGroupLabel(settings, round);
      appEl.innerHTML = `
        <div class="ev-bw-shell${phaseResults ? ' ev-bw-results-mode' : ''}" data-bw-round-root="1">
          <section class="ev-panel-head"><div><h2>${phaseResults ? 'Результаты раунда' : 'Угадай лучшее / худшее'} ${roundIndex + 1} из ${room.rounds.length}</h2><div class="ev-hint">${escapeHtml(bwModeLabel(settings.mode))} · ${escapeHtml(bwTypeLabel(settings.typeFilter))} · ${settings.perRound} элементов${concreteGroup ? ` · ${escapeHtml(concreteGroup.kind)}: <strong>${escapeHtml(concreteGroup.value)}</strong>` : ''}</div></div><div class="ev-actions">${next}${me ? '<button type="button" class="ev-btn-ghost" id="ev-bw-leave">Выйти из игры</button>' : ''}${isAdmin() ? '<button type="button" class="ev-btn-danger" id="ev-bw-reset">Удалить игру</button>' : ''}</div></section>
          <section class="ev-guess-filter-card">
            <div class="ev-bw-round-head">
              ${phaseResults ? '' : '<h3>Выбери свои флажки</h3>'}
              <div class="ev-bw-pill" id="ev-bw-submitted-count">Ответили: <strong>${submittedKeys.size}/${players.length}</strong></div>
            </div>
            ${concreteGroup ? `<div class="ev-bw-group-banner"><span class="ev-bw-group-kind">${escapeHtml(concreteGroup.kind)}</span><span class="ev-bw-group-value">${escapeHtml(concreteGroup.value)}</span></div>` : ''}
            ${!phaseResults ? `<div class="ev-bw-active-target"><div><div class="ev-guess-label">Флажки принадлежат</div><div class="ev-bw-answer-name" style="margin-top:7px;">${me ? `${escapeHtml(me.name)} · это ты` : 'Ты не участвуешь в этом раунде'}</div></div><div class="ev-hint">Поставить флажки за другого игрока нельзя. Один элемент не может одновременно быть твоим лучшим и худшим.</div></div>` : ''}
            ${phaseResults ? bwRenderRoundResults(room, players, settings) : ''}
            <div class="ev-bw-opening-grid">${round.openingIds.map((id, index) => { const opening = openingsById.get(String(id)); if (!opening) return ''; const isBest = String(ownAnswer.best || '') === String(id); const isWorst = String(ownAnswer.worst || '') === String(id); const season = SEASON_LABEL[opening.season] || opening.season || '—'; return `<article class="ev-bw-opening ${isBest ? 'active-best' : ''} ${isWorst ? 'active-worst' : ''}" data-bw-opening-card="1" data-opening-id="${escapeHtml(id)}">${bwRenderMedia(opening)}<div class="ev-bw-opening-body">${phaseResults && (isBest || isWorst) ? `<div class="ev-bw-own-pick ${isBest ? 'best' : 'worst'}">${isBest ? 'Твоё лучшее' : 'Твоё худшее'}</div>` : ''}<div class="ev-bw-opening-title">${index + 1}. ${escapeHtml(getMixedOpeningTitle(opening, settings.typeFilter === 'both'))}</div><div class="ev-bw-opening-meta">${escapeHtml(opening.type || '—')} · ${escapeHtml(opening.year ?? '—')} · ${escapeHtml(season)} · ${escapeHtml((opening.studios || []).join(', ') || 'студия не указана')}</div>${!phaseResults ? `<div class="ev-bw-flags">${bwModeUses(settings,'best') ? `<button type="button" class="ev-bw-flag best ${isBest ? 'active' : ''}" data-bw-flag="best" data-opening-id="${escapeHtml(id)}" ${canAnswer ? '' : 'disabled'}>★ Моё лучшее</button>` : ''}${bwModeUses(settings,'worst') ? `<button type="button" class="ev-bw-flag worst ${isWorst ? 'active' : ''}" data-bw-flag="worst" data-opening-id="${escapeHtml(id)}" ${canAnswer ? '' : 'disabled'}>▼ Моё худшее</button>` : ''}</div>` : ''}</div></article>`; }).join('')}</div>
            ${phaseResults ? '' : `<div class="ev-bw-answer-card"><div class="ev-guess-card-head"><div><h3>Твои догадки о других игроках</h3><div class="ev-hint">В списке нет тебя самого: угадывать собственные флажки не нужно.</div></div></div><div class="ev-bw-answer-list">${guessTargets.length ? guessTargets.map(player => { const answer = bestWorstDraft[player.key] || {}; return `<div class="ev-bw-answer-row"><div class="ev-bw-answer-name">${escapeHtml(player.name)}</div>${bwModeUses(settings,'best') ? `<label><span class="ev-guess-label">Его/её лучшее</span><select data-bw-answer="best" data-target-key="${escapeHtml(player.key)}" ${canAnswer ? '' : 'disabled'}>${bwAnswerOptions(round, answer.best, settings.mode === 'both' ? answer.worst : '')}</select></label>` : ''}${bwModeUses(settings,'worst') ? `<label><span class="ev-guess-label">Его/её худшее</span><select data-bw-answer="worst" data-target-key="${escapeHtml(player.key)}" ${canAnswer ? '' : 'disabled'}>${bwAnswerOptions(round, answer.worst, settings.mode === 'both' ? answer.best : '')}</select></label>` : ''}</div>`; }).join('') : '<div class="ev-guess-empty">Других игроков для угадывания нет.</div>'}</div><div class="ev-actions" style="margin-top:12px;justify-content:flex-start;"><button type="button" class="ev-btn-main" id="ev-bw-submit" ${canAnswer ? '' : 'disabled'}>${ownSubmitted ? 'Обновить ответ' : 'Готово'}</button></div><div class="ev-bw-progress-list">${players.map(player => `<span class="ev-bw-progress-user ${submittedKeys.has(player.key) ? 'done' : ''}" data-bw-progress-key="${escapeHtml(player.key)}" data-bw-progress-name="${escapeHtml(player.name)}">${submittedKeys.has(player.key) ? '✓' : '…'} ${escapeHtml(player.name)}</span>`).join('')}</div></div>`}
          </section>
          <div id="ev-bw-status" class="ev-status-line ${/не удалось|нужно|сначала|не выбрано|не может|поставь/i.test(bestWorstStatus) ? 'bad' : 'ok'}" ${bestWorstStatus ? '' : 'hidden'}>${escapeHtml(bestWorstStatus)}</div>
        </div>`;
      bindBestWorstRoundControls();
    }

    function bwRenderRoundResults(room, players, settings) {
      const roundIndex = Number(room.currentRound || 0);
      const truth = bwRoundTruth(room, roundIndex);
      const viewerKey = bwCurrentUserKey();
      const submissions = bwRoundSubmissions(room, roundIndex);
      const keyFor = submission => normalizeNickname(submission.guesserKey || submission.guesserName);
      const own = submissions.find(row => keyFor(row) === viewerKey);
      const kinds = ['best', 'worst'].filter(kind => bwModeUses(settings, kind));
      const targetRows = Object.entries(truth).flatMap(([key, choice]) => kinds.map(kind => ({
        key,
        label: kind === 'best' ? 'Лучшее' : 'Худшее',
        kind,
        name: choice.name || players.find(player => player.key === key)?.name || key,
        actualIds: kind === 'best' ? choice.bestIds || [] : choice.worstIds || []
      })));
      const titleFor = id => id ? bwOpeningName(id) : '—';
      const targetLabel = row => `${row.name} · ${row.label.toLocaleLowerCase('ru')}`;
      const actualFor = row => row.actualIds.map(titleFor).join(' / ') || '—';
      const answeredRows = targetRows.filter(row => row.key !== viewerKey);
      const verdict = (answer, row) => {
        if (!answer) return '<span class="ev-bw-recap-no-answer">Без ответа</span>';
        return row.actualIds.includes(answer)
          ? '<span class="ev-bw-verdict correct">✓ Угадано</span>'
          : '<span class="ev-bw-verdict wrong">× Мимо</span>';
      };
      const personalRows = answeredRows.map(row => {
        const answer = String(own?.answers?.[row.key]?.[row.kind] || '');
        return `<tr><th scope="row">${escapeHtml(targetLabel(row))}</th>
          <td data-label="Твой ответ">${escapeHtml(titleFor(answer))}</td>
          <td data-label="Правильный ответ">${escapeHtml(actualFor(row))}</td>
          <td data-label="Результат">${verdict(answer, row)}</td></tr>`;
      }).join('');
      const choices = targetRows.filter(row => row.key === viewerKey);
      const personalChoices = choices.length
        ? `<div class="ev-bw-recap-picks">${choices.map(row => `<span><strong>${row.label}:</strong> ${escapeHtml(actualFor(row))}</span>`).join('')}</div>`
        : '';

      const otherResults = submissions.filter(submission => keyFor(submission) !== viewerKey).map(submission => {
        const key = keyFor(submission);
        const rows = targetRows.filter(row => row.key !== key).map(row => {
          const answer = String(submission.answers?.[row.key]?.[row.kind] || '');
          if (!answer) return '';
          return `<li>${escapeHtml(targetLabel(row))} · ${escapeHtml(titleFor(answer))} ${verdict(answer, row)}${row.actualIds.includes(answer) ? '' : `<span class="ev-bw-recap-no-answer">Правильно: ${escapeHtml(actualFor(row))}</span>`}</li>`;
        }).filter(Boolean).join('');
        if (!rows) return '';
        return `<div><h4>${escapeHtml(submission.guesserName || key)}</h4><ul>${rows}</ul></div>`;
      }).filter(Boolean).join('');

      const score = own ? bwSubmissionScore(room, roundIndex, own, settings) : null;
      const scoreText = score?.max ? `Угадано ${score.score} из ${score.max}` : 'В этом раунде у тебя нет результата';
      return `<section class="ev-bw-answer-card ev-bw-round-recap" aria-label="Итоги раунда">
        <h3>${scoreText}</h3>
        ${personalChoices}
        ${personalRows ? `<table class="ev-bw-recap-table"><thead><tr><th scope="col">Игрок и выбор</th><th scope="col">Твой ответ</th><th scope="col">Правильный ответ</th><th scope="col">Результат</th></tr></thead><tbody>${personalRows}</tbody></table>` : ''}
        ${otherResults ? `<details class="ev-bw-recap-others"><summary>Ответы остальных игроков</summary>${otherResults}</details>` : ''}
        <details class="ev-bw-recap-others"><summary>Очки всех игроков</summary>${bwRenderScoreboard(room, true)}</details>
      </section>`;
    }

    function bindBestWorstRoundControls() {
      $('#ev-bw-reset')?.addEventListener('click', bwResetGame);
      $('#ev-bw-leave')?.addEventListener('click', bwLeaveGame);
      document.querySelectorAll('[data-bw-flag]').forEach(button => button.addEventListener('click', () => {
        const targetKey = bwCurrentUserKey();
        if (!targetKey) return;
        const kind = button.dataset.bwFlag;
        const id = String(button.dataset.openingId || '');
        const row = bestWorstDraft[targetKey] || { best:'', worst:'' };
        row[kind] = row[kind] === id ? '' : id;
        if (kind === 'best' && row.best && row.best === row.worst) row.worst = '';
        if (kind === 'worst' && row.worst && row.worst === row.best) row.best = '';
        bestWorstDraft[targetKey] = row;
        bestWorstStatus = '';
        bwPatchRoundUi();
      }));
      document.querySelectorAll('[data-bw-answer]').forEach(select => select.addEventListener('change', () => {
        const targetKey = normalizeNickname(select.dataset.targetKey);
        if (!targetKey || targetKey === bwCurrentUserKey()) return;
        const kind = select.dataset.bwAnswer;
        const row = bestWorstDraft[targetKey] || { best:'', worst:'' };
        row[kind] = String(select.value || '');
        if (kind === 'best' && row.best && row.best === row.worst) row.worst = '';
        if (kind === 'worst' && row.worst && row.worst === row.best) row.best = '';
        bestWorstDraft[targetKey] = row;
        bestWorstStatus = '';
        bwPatchRoundUi();
      }));
      $('#ev-bw-submit')?.addEventListener('click', bwSubmitRound);
      $('#ev-bw-next')?.addEventListener('click', bwNextRound);
    }

    function bwRenderFinishedRoundSummaries(room) {
      const settings = normalizeBestWorstSettings(room.settings);
      const players = bwReadyPlayers(room);
      const rounds = Array.isArray(room.rounds) ? room.rounds : [];
      const items = rounds.map((round, roundIndex) => {
        const group = bwConcreteGroupLabel(settings, round);
        const roundTitle = group
          ? `Раунд ${roundIndex + 1} · ${group.kind}: ${group.value}`
          : `Раунд ${roundIndex + 1} · Без группировки`;
        const submissions = bwRoundSubmissions(room, roundIndex);
        const byPlayer = new Map(submissions.map(row => [normalizeNickname(row.guesserKey || row.guesserName), row]));
        const scores = players.map(player => {
          const submission = byPlayer.get(player.key);
          const result = submission
            ? bwSubmissionScore(room, roundIndex, submission, settings)
            : { score: 0, max: bwPossibleScore(room, roundIndex, player.key) };
          return `<span class="ev-bw-round-summary-score">${escapeHtml(player.name)} — <strong>${result.score}/${result.max}</strong></span>`;
        }).join('');
        return `<div class="ev-bw-round-summary"><div class="ev-bw-round-summary-title">${escapeHtml(roundTitle)}</div><div class="ev-bw-round-summary-scores">${scores}</div></div>`;
      }).join('');
      return `<details class="ev-guess-collapse"><summary>Результаты по раундам (${rounds.length})</summary><div class="ev-guess-collapse-content"><div class="ev-bw-round-summary-list">${items || '<div class="ev-guess-empty">Раундов нет.</div>'}</div></div></details>`;
    }

    function bwRenderFinished() {
      const room = bestWorstRoom;
      const rows = bwAssignPlaces(bwScoreboard(room, null, 'final-order'));
      const podiumRows = rows.filter(row => row.place <= 3).sort((a, b) => {
        const visualOrder = { 2: 0, 1: 1, 3: 2 };
        return (visualOrder[a.place] ?? 9) - (visualOrder[b.place] ?? 9);
      });
      const lastPlace = rows.length ? rows[rows.length - 1].place : 0;
      const lastRows = lastPlace > 1 ? rows.filter(row => row.place === lastPlace) : [];
      const podiumHtml = podiumRows.map(row => {
        const cls = row.place === 1 ? 'first' : row.place === 2 ? 'second' : 'third';
        return `<div class="ev-bw-podium-place ${cls}"><div class="ev-bw-podium-name">${escapeHtml(row.name)}</div><div class="ev-bw-podium-block"><div class="ev-bw-podium-rank">${row.place}</div><div class="ev-bw-podium-score">${row.score}/${row.max}</div></div></div>`;
      }).join('');
      const lastHtml = lastRows.length
        ? `<div class="ev-bw-last"><strong>Последнее место (${lastPlace}):</strong> ${lastRows.map(row => `${escapeHtml(row.name)} · ${row.score}/${row.max}`).join(' · ')}</div>`
        : rows.length > 1
          ? '<div class="ev-bw-last"><strong>Полная ничья:</strong> все участники разделили 1 место.</div>'
          : '';
      appEl.innerHTML = `<div class="ev-bw-shell"><section class="ev-panel-head"><div><div class="ev-section-label">Игра завершена</div><h2>Итоговый пьедестал</h2><div class="ev-hint">${room.rounds?.length || 0} раундов · ${escapeHtml(bwModeLabel(room.settings?.mode))} · ${escapeHtml(bwTypeLabel(normalizeBestWorstSettings(room.settings).typeFilter))} · при равенстве баллов участники делят одно место.</div></div>${isAdmin() ? '<button type="button" class="ev-btn-danger" id="ev-bw-reset">Новая игра</button>' : ''}</section><section class="ev-guess-results-card"><div class="ev-bw-podium">${podiumHtml}</div>${lastHtml}<h3 style="margin:20px 0 0;font-family:'Archivo Black',sans-serif;">Полная таблица</h3>${bwRenderScoreboard(room)}${bwRenderFinishedRoundSummaries(room)}</section></div>`;
      $('#ev-bw-reset')?.addEventListener('click', bwResetGame);
    }

    function renderBestWorstEvent() {
      if (!bestWorstRoom || bestWorstRoom.status === 'lobby') {
        bestWorstRenderedRoundKey = '';
        bwRenderLobby();
        return;
      }
      if (bestWorstRoom.status === 'draft') {
        bestWorstRenderedRoundKey = '';
        bwRenderDraft();
        return;
      }
      if (bestWorstRoom.status === 'finished') {
        bestWorstRenderedRoundKey = '';
        bwRenderFinished();
        return;
      }
      const nextKey = bwRoundRenderKey(bestWorstRoom);
      if (nextKey && nextKey === bestWorstRenderedRoundKey && appEl.querySelector('[data-bw-round-root]')) {
        const players = bwReadyPlayers(bestWorstRoom);
        const round = bestWorstRoom.rounds?.[Number(bestWorstRoom.currentRound || 0)];
        if (round) bwEnsureDraft(bestWorstRoom, round, players);
        bwPatchRoundUi();
        return;
      }
      bestWorstRenderedRoundKey = nextKey;
      bwRenderRound();
    }


    function predictionUserKey() {
      return normalizeNickname(myName);
    }

    function predictionDocKey(year = predictionYear, season = predictionSeason, userKey = predictionUserKey()) {
      return `${Number(year)}_${String(season || '')}__${userKey || 'без_ника'}`;
    }

    function predictionSeasonIndex(season) {
      return SEASONS.indexOf(String(season || ''));
    }

    function predictionSeasonChoices() {
      const openingYears = openings.map(row => Number(row.year)).filter(Number.isFinite);
      const currentYear = new Date().getFullYear();
      const maxOpeningYear = openingYears.length ? Math.max(...openingYears) : PREDICTION_START_YEAR;
      const maxYear = Math.max(PREDICTION_START_YEAR + 2, currentYear + 2, maxOpeningYear);
      const out = [];
      for (let year = PREDICTION_START_YEAR; year <= maxYear; year += 1) {
        SEASONS.forEach(season => {
          if (year === PREDICTION_START_YEAR && predictionSeasonIndex(season) < predictionSeasonIndex(PREDICTION_START_SEASON)) return;
          out.push({ year, season, key: predictionDocKey(year, season) });
        });
      }
      return out;
    }

    function normalizePredictionRows(rows, kind) {
      const source = Array.isArray(rows) ? rows : [];
      return Array.from({ length: 10 }, (_, index) => {
        const row = source[index] && typeof source[index] === 'object' ? source[index] : {};
        if (kind === 'opening') {
          return {
            openingId: String(row.openingId || ''),
            text: String(row.text || row.title || '').slice(0, 300),
            hit: Boolean(row.hit)
          };
        }
        return { text: String(row.text || '').slice(0, 500), hit: Boolean(row.hit) };
      });
    }

    function normalizePredictionDoc(raw = {}) {
      return {
        year: Number(raw.year) || predictionYear,
        season: SEASONS.includes(raw.season) ? raw.season : predictionSeason,
        textPredictions: normalizePredictionRows(raw.textPredictions, 'text'),
        openingPredictions: normalizePredictionRows(raw.openingPredictions, 'opening'),
        ownerKey: String(raw.ownerKey || ''),
        ownerName: String(raw.ownerName || raw.updatedBy || ''),
        updatedBy: String(raw.updatedBy || raw.ownerName || ''),
        updatedAt: raw.updatedAt || null
      };
    }

    function ensurePredictionDraft(force = false) {
      const key = predictionDocKey();
      if (!force && predictionDraft && predictionDraftKey === key) return predictionDraft;
      const legacyKey = `${Number(predictionYear)}_${String(predictionSeason || '')}`;
      const legacy = predictionDocs.get(legacyKey);
      const legacyBelongsToCurrentUser = legacy && normalizeNickname(legacy.updatedBy || legacy.ownerName || '') === predictionUserKey();
      const source = predictionDocs.get(key) || (legacyBelongsToCurrentUser ? legacy : null) || { year: predictionYear, season: predictionSeason };
      predictionDraft = normalizePredictionDoc(source);
      predictionDraft.year = predictionYear;
      predictionDraft.season = predictionSeason;
      predictionDraftKey = key;
      predictionDraftDirty = false;
      predictionStatus = '';
      return predictionDraft;
    }

    function predictionCandidates() {
      return openings
        .filter(opening => opening.type === 'OP' && Number(opening.year) === Number(predictionYear) && opening.season === predictionSeason)
        .sort((a, b) => compareNatural(getOpeningTitle(a), getOpeningTitle(b)));
    }

    function predictionSummary(draft = ensurePredictionDraft()) {
      const textFilled = draft.textPredictions.filter(row => String(row.text || '').trim()).length;
      const textHit = draft.textPredictions.filter(row => String(row.text || '').trim() && row.hit).length;
      const openingFilled = draft.openingPredictions.filter(row => String(row.text || '').trim()).length;
      const openingHit = draft.openingPredictions.filter(row => String(row.text || '').trim() && row.hit).length;
      return { textFilled, textHit, openingFilled, openingHit };
    }

    function patchPredictionSummary() {
      const summary = predictionSummary();
      const textEl = $('#ev-predict-text-summary');
      const openingEl = $('#ev-predict-opening-summary');
      if (textEl) textEl.textContent = `${summary.textHit}/${summary.textFilled}`;
      if (openingEl) openingEl.textContent = `${summary.openingHit}/${summary.openingFilled}`;
      const statusEl = $('#ev-predict-status');
      if (statusEl) {
        statusEl.textContent = predictionStatus || (predictionDraftDirty ? 'Есть несохранённые изменения.' : '');
        statusEl.classList.toggle('ok', Boolean(predictionStatus) && !/не удалось|ошибка/i.test(predictionStatus));
        statusEl.classList.toggle('bad', /не удалось|ошибка/i.test(predictionStatus || ''));
        statusEl.hidden = !statusEl.textContent;
      }
    }

    function choosePredictionSeason(year, season) {
      if (predictionDraftDirty && !confirm('Есть несохранённые изменения. Перейти к другому сезону без сохранения?')) return;
      predictionYear = Number(year) || PREDICTION_START_YEAR;
      predictionSeason = SEASONS.includes(season) ? season : PREDICTION_START_SEASON;
      predictionDraft = null;
      predictionDraftKey = '';
      predictionDraftDirty = false;
      predictionStatus = '';
      render();
    }

    async function savePredictionSeason() {
      const ownerKey = predictionUserKey();
      if (!ownerKey) {
        predictionStatus = 'Сначала введи никнейм.';
        patchPredictionSummary();
        return;
      }
      const draft = ensurePredictionDraft();
      const candidates = predictionCandidates();
      const byId = new Map(candidates.map(opening => [String(opening.id), opening]));
      const byTitle = new Map();
      candidates.forEach(opening => {
        getOpeningSearchTitles(opening).forEach(label => {
          const title = normalizeGuessAnswer(label);
          if (title && !byTitle.has(title)) byTitle.set(title, opening);
        });
      });
      const payload = {
        year: predictionYear,
        season: predictionSeason,
        textPredictions: normalizePredictionRows(draft.textPredictions, 'text').map(row => ({ text: row.text.trim(), hit: Boolean(row.text.trim()) && row.hit })),
        openingPredictions: normalizePredictionRows(draft.openingPredictions, 'opening').map(row => {
          const text = row.text.trim();
          const match = byId.get(row.openingId) || byTitle.get(normalizeGuessAnswer(text));
          const canonicalText = match ? getOpeningTitle(match) : text;
          return { openingId: match ? String(match.id) : String(row.openingId || ''), text: canonicalText, hit: Boolean(canonicalText) && row.hit };
        }),
        ownerKey,
        ownerName: String(myName || '').trim(),
        updatedBy: String(myName || '').trim(),
        updatedAt: serverTimestamp()
      };
      predictionStatus = 'Сохраняю…';
      patchPredictionSummary();
      try {
        await setDoc(doc(db, PREDICTION_COLLECTION, predictionDocKey()), payload, { merge: true });
        predictionDocs.set(predictionDocKey(), { ...payload, updatedAt: new Date() });
        predictionDraft = normalizePredictionDoc({ ...payload, updatedAt: new Date() });
        predictionDraftKey = predictionDocKey();
        predictionDraftDirty = false;
        predictionStatus = 'Сохранено ✓';
      } catch (error) {
        console.error('eventPredictions save failed', error);
        predictionStatus = 'Не удалось сохранить.';
      }
      patchPredictionSummary();
    }

    function bindPredictionOpeningPicker(input, row, candidates) {
      const index = Number(input.dataset.predictOpeningIndex);
      const list = input.parentElement.querySelector('[role="listbox"]');
      let matches = [];
      let activeIndex = -1;

      function closeList() {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
      }

      function showList(query = '') {
        const needle = normalizeGuessAnswer(query);
        matches = candidates.filter(option => option.search.includes(needle));
        activeIndex = -1;
        input.removeAttribute('aria-activedescendant');
        list.innerHTML = matches.map(({ opening }, optionIndex) => `
          <div class="ev-predict-option" role="option" aria-selected="false"
               id="${list.id}-${optionIndex}" data-option-index="${optionIndex}">
            <strong>${escapeHtml(getOpeningTitle(opening))}</strong>
            <span>Исполнитель: ${escapeHtml(opening.performers.join(', ') || '—')}</span>
            <span>Режиссёр: ${escapeHtml(opening.directors.join(', ') || '—')}</span>
          </div>`).join('') || '<div class="ev-predict-option-empty" role="option" aria-disabled="true">Опенинги не найдены</div>';
        list.scrollTop = 0;
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
      }

      function selectOpening(opening) {
        row.text = getOpeningTitle(opening);
        row.openingId = String(opening.id);
        input.value = row.text;
        closeList();
        predictionDraftDirty = true;
        predictionStatus = '';
        patchPredictionSummary();
      }

      input.addEventListener('focus', () => showList());
      input.addEventListener('click', () => { if (list.hidden) showList(); });
      input.addEventListener('blur', closeList);
      input.addEventListener('input', () => {
        row.text = input.value;
        row.openingId = '';
        if (!row.text.trim()) {
          row.hit = false;
          const hitInput = appEl.querySelector(`[data-predict-opening-hit="${index}"]`);
          if (hitInput) hitInput.checked = false;
        }
        showList(input.value);
        predictionDraftDirty = true;
        predictionStatus = '';
        patchPredictionSummary();
      });
      input.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape' && !list.hidden) {
          event.preventDefault();
          closeList();
        } else if (event.key === 'Enter' && !list.hidden && activeIndex >= 0) {
          event.preventDefault();
          selectOpening(matches[activeIndex].opening);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (list.hidden) showList();
          if (!matches.length) return;
          const step = event.key === 'ArrowDown' ? 1 : -1;
          list.children[activeIndex]?.setAttribute('aria-selected', 'false');
          activeIndex = activeIndex < 0 && step < 0
            ? matches.length - 1
            : Math.max(0, Math.min(matches.length - 1, activeIndex + step));
          const activeOption = list.children[activeIndex];
          activeOption.setAttribute('aria-selected', 'true');
          input.setAttribute('aria-activedescendant', activeOption.id);
          activeOption.scrollIntoView({ block: 'nearest' });
        }
      });
      list.addEventListener('mousedown', event => {
        if (event.target.closest('[data-option-index]')) event.preventDefault();
      });
      list.addEventListener('click', event => {
        const option = event.target.closest('[data-option-index]');
        if (option) selectOpening(matches[Number(option.dataset.optionIndex)].opening);
      });
    }

    function renderPredictionsEvent() {
      const draft = ensurePredictionDraft();
      const choices = predictionSeasonChoices();
      const grouped = new Map();
      choices.forEach(item => {
        if (!grouped.has(item.year)) grouped.set(item.year, []);
        grouped.get(item.year).push(item);
      });
      const candidates = predictionCandidates();
      const summary = predictionSummary(draft);
      const current = predictionDocs.get(predictionDocKey());
      const ownerName = String(myName || current?.ownerName || draft.ownerName || '').trim();
      const updatedBy = String(current?.updatedBy || draft.updatedBy || '').trim();
      const pickerCandidates = candidates.map(opening => ({
        opening,
        search: normalizeGuessAnswer([...getOpeningSearchTitles(opening), ...opening.performers, ...opening.directors].join(' '))
      }));
      appEl.innerHTML = `
        <div class="ev-predict-shell">
          <section class="ev-panel-head">
            <div>
              <div class="ev-section-label">Четвёртый ивент</div>
              <h2>Предикты${ownerName ? ` · ${escapeHtml(ownerName)}` : ''}</h2>
              <div class="ev-hint">У каждого никнейма отдельный набор сезонных прогнозов начиная с Осени 2026. Сейчас открыты предикты пользователя <strong>${escapeHtml(ownerName || 'ник не указан')}</strong>.</div>
            </div>
          </section>
          <div class="ev-predict-layout">
            <aside class="ev-predict-season-panel">
              <div class="ev-mini-title" style="margin-bottom:12px;">Сезоны</div>
              ${[...grouped.entries()].map(([year, rows]) => `<div class="ev-predict-year"><div class="ev-predict-year-title">${year}</div><div class="ev-predict-season-buttons">${rows.map(row => `<button type="button" class="ev-predict-season-btn ${row.year === predictionYear && row.season === predictionSeason ? 'active' : ''}" data-predict-year="${row.year}" data-predict-season="${row.season}">${escapeHtml(SEASON_LABEL[row.season])}</button>`).join('')}</div></div>`).join('')}
            </aside>
            <div class="ev-predict-content">
              <section class="ev-predict-card">
                <div class="ev-predict-card-head"><div><h3>Обычные предикты</h3><div class="ev-hint">До 10 текстовых прогнозов на ${escapeHtml(SEASON_LABEL[predictionSeason])} ${predictionYear}.</div></div><div class="ev-score-pill">10 слотов</div></div>
                <div class="ev-predict-list">
                  ${draft.textPredictions.map((row, index) => `<div class="ev-predict-row"><div class="ev-predict-index">${index + 1}</div><input type="text" maxlength="500" value="${escapeHtml(row.text)}" placeholder="Например: у трёх сериалов будет один исполнитель" data-predict-text-index="${index}"><label class="ev-predict-check"><input type="checkbox" data-predict-text-hit="${index}" ${row.hit ? 'checked' : ''}> Сбылось</label></div>`).join('')}
                </div>
              </section>
              <section class="ev-predict-card">
                <div class="ev-predict-card-head"><div><h3>Какие опенинги попадут в десятку</h3><div class="ev-hint">Без конкретных мест. Можно выбрать OP из базы выбранного сезона или вписать будущий опенинг вручную. Сейчас в базе найдено: ${candidates.length}.</div></div><div class="ev-score-pill">Топ-10</div></div>
                <div class="ev-predict-list">
                  ${draft.openingPredictions.map((row, index) => `
                    <div class="ev-predict-row">
                      <div class="ev-predict-index">${index + 1}</div>
                      <div class="ev-predict-picker">
                        <input type="text" maxlength="300" autocomplete="off" role="combobox"
                               aria-label="Опенинг ${index + 1}" aria-autocomplete="list" aria-expanded="false"
                               aria-controls="ev-predict-options-${index}" value="${escapeHtml(row.text)}"
                               placeholder="Название опенинга" data-predict-opening-index="${index}">
                        <div id="ev-predict-options-${index}" class="ev-predict-options" role="listbox" aria-label="Опенинги сезона" hidden></div>
                      </div>
                      <label class="ev-predict-check"><input type="checkbox" data-predict-opening-hit="${index}" ${row.hit ? 'checked' : ''}> Сбылось</label>
                    </div>`).join('')}
                </div>
              </section>
              <section class="ev-predict-summary">
                <div class="ev-predict-summary-card"><div class="ev-predict-summary-label">Сбывшиеся текстовые предикты</div><div class="ev-predict-summary-value" id="ev-predict-text-summary">${summary.textHit}/${summary.textFilled}</div></div>
                <div class="ev-predict-summary-card"><div class="ev-predict-summary-label">Угаданные опенинги</div><div class="ev-predict-summary-value" id="ev-predict-opening-summary">${summary.openingHit}/${summary.openingFilled}</div></div>
              </section>
              <section class="ev-predict-card ev-predict-footer">
                <div><div class="ev-predict-updated">${updatedBy ? `Твои предикты сохранены: ${escapeHtml(updatedBy)}` : 'У тебя ещё нет сохранённых предиктов на этот сезон.'}</div><div id="ev-predict-status" class="ev-status-line" ${predictionStatus || predictionDraftDirty ? '' : 'hidden'}>${escapeHtml(predictionStatus || (predictionDraftDirty ? 'Есть несохранённые изменения.' : ''))}</div></div>
                <button type="button" class="ev-btn-main" id="ev-predict-save" ${predictionUserKey() ? '' : 'disabled'}>Сохранить мои предикты</button>
              </section>
            </div>
          </div>
        </div>`;

      document.querySelectorAll('[data-predict-year][data-predict-season]').forEach(button => button.addEventListener('click', () => choosePredictionSeason(button.dataset.predictYear, button.dataset.predictSeason)));
      document.querySelectorAll('[data-predict-text-index]').forEach(input => input.addEventListener('input', () => {
        const index = Number(input.dataset.predictTextIndex);
        draft.textPredictions[index].text = input.value;
        if (!input.value.trim()) {
          draft.textPredictions[index].hit = false;
          const hitInput = document.querySelector(`[data-predict-text-hit="${index}"]`);
          if (hitInput) hitInput.checked = false;
        }
        predictionDraftDirty = true;
        predictionStatus = '';
        patchPredictionSummary();
      }));
      document.querySelectorAll('[data-predict-text-hit]').forEach(input => input.addEventListener('change', () => {
        const index = Number(input.dataset.predictTextHit);
        draft.textPredictions[index].hit = input.checked;
        predictionDraftDirty = true;
        predictionStatus = '';
        patchPredictionSummary();
      }));
      appEl.querySelectorAll('[data-predict-opening-index]').forEach(input => {
        bindPredictionOpeningPicker(input, draft.openingPredictions[Number(input.dataset.predictOpeningIndex)], pickerCandidates);
      });
      document.querySelectorAll('[data-predict-opening-hit]').forEach(input => input.addEventListener('change', () => {
        const index = Number(input.dataset.predictOpeningHit);
        draft.openingPredictions[index].hit = input.checked;
        predictionDraftDirty = true;
        predictionStatus = '';
        patchPredictionSummary();
      }));
      $('#ev-predict-save')?.addEventListener('click', savePredictionSeason);
    }


    function cnTeamLabel(team) { return team === 'red' ? 'Красные' : 'Синие'; }
    function cnRoleLabel(role) { return role === 'spymaster' ? 'капитан' : 'игрок'; }
    function cnPlayerKey() { return normalizeNickname(myName); }
    function cnPlayers(room = codenamesRoom) { return Array.isArray(room?.players) ? room.players.filter(p => p?.key && p?.name) : []; }
    function cnMyPlayer(room = codenamesRoom) { const key = cnPlayerKey(); return cnPlayers(room).find(p => p.key === key) || null; }
    function cnIsSpymaster(room = codenamesRoom) { return cnMyPlayer(room)?.role === 'spymaster'; }
    function cnIsHost(room = codenamesRoom) { return room ? eventRoomIsHost('codenames', room) : isAdmin(); }
    function cnSettings(room = codenamesRoom) {
      const raw = room?.settings || {};
      return { typeFilter: ['OP','ED','all'].includes(raw.typeFilter) ? raw.typeFilter : 'all', ...normalizeSeasonRange(raw) };
    }
    function cnRoomDoc() {
      const id = eventRoomId('codenames');
      if (!id) throw new Error('Сначала выбери лобби.');
      return doc(db, CODENAMES_COLLECTION, id);
    }
    async function cnPatch(patch) {
      try {
        await setDoc(cnRoomDoc(), { ...patch, updatedAtLocal: new Date().toISOString(), updatedAt: serverTimestamp() }, { merge: true });
        codenamesStatus = '';
        return true;
      } catch (error) {
        console.error('eventCodenames save failed', error);
        codenamesStatus = 'Не удалось сохранить игру.';
        render();
        return false;
      }
    }
    function cnFilteredOpenings(settings = cnSettings()) {
      const rows = openings.filter(opening => {
        if (settings.typeFilter !== 'all' && opening.type !== settings.typeFilter) return false;
        if (!openingInSeasonRange(opening, settings)) return false;
        return Boolean(safeUrl(opening.image));
      });
      const unique = [];
      const seen = new Set();
      for (const opening of guessShuffle(rows)) {
        const key = sameSongKey(opening);
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(opening);
      }
      return unique;
    }
    function cnCreateBoard(settings) {
      const candidates = cnFilteredOpenings(settings);
      if (candidates.length < 25) throw new Error(`После фильтра осталось ${candidates.length} уникальных OP/ED с изображениями. Для поля нужно 25.`);
      const selected = guessShuffle(candidates).slice(0,25);
      const startingTeam = Math.random() < .5 ? 'red' : 'blue';
      const otherTeam = startingTeam === 'red' ? 'blue' : 'red';
      const identities = guessShuffle([
        ...Array(9).fill(startingTeam),
        ...Array(8).fill(otherTeam),
        ...Array(7).fill('neutral'),
        'assassin'
      ]);
      const board = selected.map((opening, index) => ({
        id: String(opening.id), title: getOpeningTitle(opening), type: opening.type || 'OP', image: safeUrl(opening.image), link: opening.link || '',
        identity: identities[index], revealed: false
      }));
      return { board, startingTeam };
    }
    function cnRemaining(room, team) {
      return (Array.isArray(room?.board) ? room.board : []).filter(card => card.identity === team && !card.revealed).length;
    }
    function cnWinnerFromBoard(board) {
      if (!Array.isArray(board)) return '';
      if (!board.some(card => card.identity === 'red' && !card.revealed)) return 'red';
      if (!board.some(card => card.identity === 'blue' && !card.revealed)) return 'blue';
      return '';
    }
    async function cnEnsureLobby() {
      if (codenamesRoom) return;
      if (!eventRoomId('codenames')) setEventRoom('codenames', newEventRoomId('cn'));
      const hostName = String(myName || 'Codenames').trim();
      const hostKey = normalizeNickname(hostName);
      const saved = await cnPatch({ ...(pendingEventRoomMetadata || {}), gameType:'codenames', title:pendingEventRoomMetadata?.title || `Лобби ${hostName}`, hostKey, hostName, hostUid:currentActorUid(), memberUids:[currentActorUid()], status:'lobby', players:[], spectators:[], settings:{ typeFilter:'all', fromYear:'', fromSeason:'winter', toYear:'', toSeason:'fall' }, board:[], clue:null, guessesLeft:0, turn:'red', winner:'', log:[], gameId:`${Date.now()}-${Math.random().toString(36).slice(2,8)}` });
      if (!saved) return;
      await registerEventRoom('codenames', eventRoomId('codenames'));
      pendingEventRoomMetadata = null;
    }
    async function cnJoin(team, role) {
      const key = cnPlayerKey();
      if (!key) { codenamesStatus = 'Сначала введи никнейм.'; render(); return; }
      await cnEnsureLobby();
      const room = codenamesRoom || { players:[] };
      if (room.joinLocked || room.status !== 'lobby') { codenamesStatus = 'Вступление в эту комнату закрыто.'; render(); return; }
      let players = cnPlayers(room).filter(p => p.key !== key);
      if (role === 'spymaster') players = players.map(p => p.team === team && p.role === 'spymaster' ? { ...p, role:'operative' } : p);
      players.push({ key, name: myName.trim(), ownerUid:currentActorUid(), team, role });
      await removeSelfFromSpectators('codenames', room);
      await cnPatch({ players, memberUids:[...new Set([...(room.memberUids || []), currentActorUid()])] });
    }
    async function cnLeave() {
      const key = cnPlayerKey();
      if (!key || !codenamesRoom) return;
      const currentPlayers = cnPlayers();
      const leaving = currentPlayers.find(player => player.key === key);
      if (!leaving) return;
      if (!confirm('Покинуть команду? Чтобы просто вернуться к списку комнат, используй кнопку «В главное меню ивента».')) return;
      let players = currentPlayers.filter(player => player.key !== key);
      const playing = codenamesRoom.status === 'playing';
      const hasRed = players.some(player => player.team === 'red');
      const hasBlue = players.some(player => player.team === 'blue');
      if (players.length < 2 || (playing && (!hasRed || !hasBlue))) {
        await deleteDoc(cnRoomDoc());
        codenamesStatus = 'Игроков стало меньше необходимого минимума — игра завершена.';
        return;
      }
      if (playing && leaving.role === 'spymaster' && !players.some(player => player.team === leaving.team && player.role === 'spymaster')) {
        const replacement = players.find(player => player.team === leaving.team);
        if (replacement) players = players.map(player => player.key === replacement.key ? { ...player, role:'spymaster' } : player);
      }
      const log = [...(Array.isArray(codenamesRoom.log) ? codenamesRoom.log : []), `${leaving.name} вышел из игры.`].slice(-80);
      await cnPatch({ players, memberUids:players.map(player => String(player.ownerUid || '')).filter(Boolean), log });
      codenamesStatus = 'Ты вышел. Игра остальных продолжается.';
    }
    async function cnKickPlayer(key) {
      if (!cnIsHost() || !codenamesRoom || codenamesRoom.status !== 'lobby') return;
      const player = cnPlayers().find(p => p.key === key);
      if (!player) return;
      if (!confirm(`Убрать игрока «${player.name}» из лобби?`)) return;
      const players = cnPlayers().filter(p => p.key !== key);
      await cnPatch({ players, memberUids:players.map(player => String(player.ownerUid || '')).filter(Boolean) });
    }
    async function cnDeleteGame() {
      if (!cnIsHost() || !codenamesRoom) return;
      if (!confirm('Полностью удалить текущую игру Codenames и освободить все места?')) return;
      try {
        await deleteDoc(cnRoomDoc());
        codenamesStatus = '';
      } catch (error) {
        console.error('eventCodenames delete failed', error);
        codenamesStatus = 'Не удалось удалить игру.';
        render();
      }
    }
    async function cnSetSettings(patch = {}) {
      if (!cnIsHost()) return;
      await cnEnsureLobby();
      const next = { ...cnSettings(), ...patch };
      Object.assign(next, normalizeSeasonRange(next));
      next.typeFilter = ['OP','ED','all'].includes(next.typeFilter) ? next.typeFilter : 'all';
      await cnPatch({ settings: next });
    }
    async function cnStartGame() {
      if (!cnIsHost()) return;
      const players = cnPlayers();
      if (!players.some(p => p.team === 'red') || !players.some(p => p.team === 'blue')) { codenamesStatus = 'Нужен хотя бы один игрок в каждой команде.'; render(); return; }
      if (!players.some(p => p.team === 'red' && p.role === 'spymaster') || !players.some(p => p.team === 'blue' && p.role === 'spymaster')) { codenamesStatus = 'В каждой команде должен быть капитан.'; render(); return; }
      try {
        const settings = cnSettings();
        const { board, startingTeam } = cnCreateBoard(settings);
        await cnPatch({ status:'playing', board, startingTeam, turn:startingTeam, clue:null, guessesLeft:0, winner:'', log:[`Игра началась. Первыми ходят ${cnTeamLabel(startingTeam).toLowerCase()}.`], gameId:`${Date.now()}-${Math.random().toString(36).slice(2,8)}` });
      } catch (error) { codenamesStatus = error?.message || 'Не удалось собрать поле.'; render(); }
    }
    async function cnSubmitClue() {
      const room = codenamesRoom;
      const me = cnMyPlayer(room);
      if (!room || room.status !== 'playing' || room.winner || !me || me.role !== 'spymaster' || me.team !== room.turn || Number(room.guessesLeft || 0) > 0) return;
      const word = String($('#ev-cn-clue-word')?.value || '').trim();
      const count = Math.max(1, Math.min(9, Number($('#ev-cn-clue-count')?.value || 1)));
      if (!word || word.split(/\s+/).length !== 1) { codenamesStatus = 'Подсказка должна состоять из одного слова.'; render(); return; }
      const log = [...(Array.isArray(room.log) ? room.log : []), `${me.name}: «${word} — ${count}»`].slice(-80);
      await cnPatch({ clue:{ word, count, giverKey:me.key, giverName:me.name }, guessesLeft:count + 1, log });
    }
    async function cnEndTurn() {
      const room = codenamesRoom;
      const me = cnMyPlayer(room);
      if (!room || room.status !== 'playing' || room.winner || !me || me.team !== room.turn || me.role === 'spymaster' || Number(room.guessesLeft || 0) <= 0) return;
      const next = room.turn === 'red' ? 'blue' : 'red';
      const log = [...(Array.isArray(room.log) ? room.log : []), `${me.name} завершил(а) ход.`].slice(-80);
      await cnPatch({ turn:next, clue:null, guessesLeft:0, log });
    }
    async function cnRevealCard(index) {
      const room = codenamesRoom;
      const me = cnMyPlayer(room);
      const board = Array.isArray(room?.board) ? room.board.map(card => ({ ...card })) : [];
      const card = board[index];
      if (!room || room.status !== 'playing' || room.winner || !me || me.team !== room.turn || me.role === 'spymaster' || Number(room.guessesLeft || 0) <= 0 || !card || card.revealed) return;
      card.revealed = true;
      let turn = room.turn;
      let clue = room.clue || null;
      let guessesLeft = Math.max(0, Number(room.guessesLeft || 0) - 1);
      let winner = '';
      const other = room.turn === 'red' ? 'blue' : 'red';
      let message = `${me.name} открыл(а) «${card.title}» — `;
      if (card.identity === 'assassin') { winner = other; message += 'УБИЙЦА.'; }
      else if (card.identity === room.turn) { message += 'своя карточка.'; if (guessesLeft <= 0) { turn = other; clue = null; } }
      else if (card.identity === other) { message += 'карточка соперников.'; turn = other; clue = null; guessesLeft = 0; }
      else { message += 'нейтральная карточка.'; turn = other; clue = null; guessesLeft = 0; }
      if (!winner) winner = cnWinnerFromBoard(board);
      if (winner) message += ` Победили ${cnTeamLabel(winner).toLowerCase()}.`;
      const log = [...(Array.isArray(room.log) ? room.log : []), message].slice(-80);
      await cnPatch({ board, turn, clue, guessesLeft, winner, status:winner ? 'finished' : 'playing', log });
    }
    async function cnResetGame() {
      if (!cnIsHost()) return;
      const players = cnPlayers();
      await cnPatch({ status:'lobby', players, board:[], clue:null, guessesLeft:0, winner:'', log:[], turn:'red', gameId:`${Date.now()}-${Math.random().toString(36).slice(2,8)}` });
    }
    function cnTeamBadge(team) {
      return `<span class="ev-cn-team-badge ${team === 'red' ? 'red' : 'blue'}">${team === 'red' ? 'КРАСНЫЕ' : 'СИНИЕ'}</span>`;
    }
    function cnRenderPlayers(team) {
      const rows = cnPlayers().filter(p => p.team === team);
      return rows.length ? rows.map(p => `<div class="ev-cn-player"><span class="ev-cn-player-main">${cnTeamBadge(p.team)}<span>${escapeHtml(p.name)}${p.key === cnPlayerKey() ? ' · ты' : ''}</span><span class="ev-cn-role">${cnRoleLabel(p.role)}</span></span>${cnIsHost() ? `<button type="button" class="ev-cn-player-remove" data-cn-kick="${escapeHtml(p.key)}">Убрать</button>` : ''}</div>`).join('') : '<div class="ev-hint">Пока никого.</div>';
    }
    function cnRenderRoster(room = codenamesRoom) {
      const rows = cnPlayers(room);
      return rows.length ? `<div class="ev-cn-roster">${rows.map(p => `<span class="ev-cn-roster-player">${cnTeamBadge(p.team)}<span class="ev-cn-roster-name">${escapeHtml(p.name)}${p.key === cnPlayerKey() ? ' · ты' : ''}</span><span class="ev-cn-role">${cnRoleLabel(p.role)}</span></span>`).join('')}</div>` : '';
    }
    function cnCardClass(card, seeMap) {
      if (card.revealed) return `revealed ${card.identity}${seeMap ? ' spy-revealed' : ''}`;
      return seeMap ? `spy-${card.identity}` : '';
    }
    function cnIdentityLabel(identity) {
      return identity === 'red' ? 'КРАСНЫЕ' : identity === 'blue' ? 'СИНИЕ' : identity === 'assassin' ? '☠ УБИЙЦА' : 'НЕЙТРАЛЬНАЯ';
    }
    function renderCodenamesEvent() {
      const room = codenamesRoom;
      const isAdmin = () => cnIsHost(room);
      if (!room) {
        appEl.innerHTML = `<div class="ev-cn-shell"><section class="ev-panel-head"><div><div class="ev-section-label">Пятый ивент</div><h2>Codenames по OP/ED</h2><div class="ev-hint">Две команды, капитаны, подсказка одним словом и поле из 25 OP/ED.</div></div>${isAdmin() ? '<button class="ev-btn-main" id="ev-cn-create">Создать лобби</button>' : ''}</section><div class="ev-empty">Лобби ещё не создано.</div></div>`;
        $('#ev-cn-create')?.addEventListener('click', cnEnsureLobby);
        return;
      }
      const settings = cnSettings(room);
      const me = cnMyPlayer(room);
      if (room.status === 'lobby') {
        const years = [...new Set(openings.map(opening => Number(opening.year)).filter(Number.isFinite))].sort((a, b) => a - b);
        appEl.innerHTML = `<div class="ev-cn-shell">
          <section class="ev-panel-head"><div><div class="ev-section-label">Codenames</div><h2>Лобби</h2><div class="ev-hint">Капитан видит цвета карточек и даёт подсказку. Игроки команды открывают карточки. Убийца мгновенно завершает игру.</div></div><div class="ev-actions">${me ? '<button class="ev-btn-ghost" id="ev-cn-leave">Выйти из команды</button>' : ''}${isAdmin() ? '<button class="ev-btn-danger" id="ev-cn-delete">Удалить игру</button><button class="ev-btn-main" id="ev-cn-start">Начать игру</button>' : ''}</div></section>
          <section class="ev-cn-lobby"><div class="ev-guess-grid"><label class="ev-guess-field"><span class="ev-guess-label">Карточки</span><select id="ev-cn-type" ${isAdmin() ? '' : 'disabled'}><option value="all" ${settings.typeFilter==='all'?'selected':''}>Опенинги и эндинги</option><option value="OP" ${settings.typeFilter==='OP'?'selected':''}>Только опенинги</option><option value="ED" ${settings.typeFilter==='ED'?'selected':''}>Только эндинги</option></select><span class="ev-guess-note">Повторы одного названия исключены.</span></label><div class="ev-guess-field wide"><span class="ev-guess-label">Начало диапазона</span><div class="ev-season-range-pair"><select id="ev-cn-from-year" ${isAdmin() ? '' : 'disabled'}>${seasonRangeYearOptions(years, settings.fromYear, 'С самого раннего года')}</select><select id="ev-cn-from-season" ${isAdmin() ? '' : 'disabled'}>${seasonRangeSeasonOptions(settings.fromSeason)}</select></div></div><div class="ev-guess-field wide"><span class="ev-guess-label">Конец диапазона</span><div class="ev-season-range-pair"><select id="ev-cn-to-year" ${isAdmin() ? '' : 'disabled'}>${seasonRangeYearOptions(years, settings.toYear, 'По самый поздний год')}</select><select id="ev-cn-to-season" ${isAdmin() ? '' : 'disabled'}>${seasonRangeSeasonOptions(settings.toSeason)}</select></div><span class="ev-guess-note">Обе границы включаются в поле.</span></div></div>
          <div class="ev-cn-team-grid"><div class="ev-cn-team red"><h3>Красные</h3><div class="ev-cn-player-list">${cnRenderPlayers('red')}</div><div class="ev-cn-join-row"><button class="ev-btn-danger" data-cn-join="red" data-cn-role="operative">Играть за красных</button><button class="ev-btn-ghost" data-cn-join="red" data-cn-role="spymaster">Стать капитаном</button></div></div><div class="ev-cn-team blue"><h3>Синие</h3><div class="ev-cn-player-list">${cnRenderPlayers('blue')}</div><div class="ev-cn-join-row"><button class="ev-btn-secondary" data-cn-join="blue" data-cn-role="operative">Играть за синих</button><button class="ev-btn-ghost" data-cn-join="blue" data-cn-role="spymaster">Стать капитаном</button></div></div></div>
          ${codenamesStatus ? `<div class="ev-status-line bad">${escapeHtml(codenamesStatus)}</div>` : ''}</section></div>`;
        $('#ev-cn-type')?.addEventListener('change', e => cnSetSettings({ typeFilter: e.target.value }));
        $('#ev-cn-from-year')?.addEventListener('change', e => cnSetSettings({ fromYear: e.target.value }));
        $('#ev-cn-from-season')?.addEventListener('change', e => cnSetSettings({ fromSeason: e.target.value }));
        $('#ev-cn-to-year')?.addEventListener('change', e => cnSetSettings({ toYear: e.target.value }));
        $('#ev-cn-to-season')?.addEventListener('change', e => cnSetSettings({ toSeason: e.target.value }));
        $('#ev-cn-start')?.addEventListener('click', cnStartGame);
        $('#ev-cn-leave')?.addEventListener('click', cnLeave);
        $('#ev-cn-delete')?.addEventListener('click', cnDeleteGame);
        document.querySelectorAll('[data-cn-kick]').forEach(btn => btn.addEventListener('click', () => cnKickPlayer(btn.dataset.cnKick)));
        document.querySelectorAll('[data-cn-join]').forEach(btn => btn.addEventListener('click', () => cnJoin(btn.dataset.cnJoin, btn.dataset.cnRole)));
        return;
      }
      const board = Array.isArray(room.board) ? room.board : [];
      const seeMap = Boolean(room.winner || (me && me.role === 'spymaster'));
      const redRemaining = cnRemaining(room,'red');
      const blueRemaining = cnRemaining(room,'blue');
      const canClue = Boolean(me && me.role === 'spymaster' && me.team === room.turn && !room.winner && Number(room.guessesLeft || 0) <= 0);
      const canGuess = Boolean(me && me.role !== 'spymaster' && me.team === room.turn && !room.winner && Number(room.guessesLeft || 0) > 0);
      const clue = room.clue || null;
      const winningTeam = room.winner || '';
      appEl.innerHTML = `<div class="ev-cn-shell">
        <section class="ev-panel-head"><div><div class="ev-section-label">Codenames</div><h2>${winningTeam ? 'Игра завершена' : 'Игра идёт'}</h2><div class="ev-hint">${winningTeam ? 'Игра завершена: цвета всех карточек раскрыты для всех.' : seeMap ? 'Ты капитан: цвета скрытых карточек видны только капитанам.' : me ? `Ты играешь за команду «${cnTeamLabel(me.team)}».` : 'Ты наблюдаешь за игрой.'}</div></div><div class="ev-actions">${me ? '<button class="ev-btn-ghost" id="ev-cn-leave">Выйти из игры</button>' : ''}${isAdmin() ? '<button class="ev-btn-danger" id="ev-cn-delete">Удалить игру</button><button class="ev-btn-ghost" id="ev-cn-reset">Вернуться в лобби</button>' : ''}</div></section>
        <section class="ev-cn-panel"><div class="ev-cn-scorebar"><div class="ev-cn-score red"><span>Красные</span><strong>${redRemaining}</strong><span>осталось</span></div><div class="ev-cn-turn">Ход: <strong style="color:${room.turn==='red'?'var(--red)':'var(--cyan)'}">${cnTeamLabel(room.turn)}</strong><br>${room.startingTeam===room.turn?'стартовая команда':''}</div><div class="ev-cn-score blue"><span>Синие</span><strong>${blueRemaining}</strong><span>осталось</span></div></div>
        ${cnRenderRoster(room)}
        ${winningTeam ? `<div class="ev-cn-winner"><span>Победители</span><strong style="color:${winningTeam==='red'?'var(--red)':'var(--cyan)'}">${cnTeamLabel(winningTeam)}</strong></div>` : `<div class="ev-cn-clue"><div><div class="ev-guess-label">Текущая подсказка</div><div class="ev-cn-clue-main">${clue ? `${escapeHtml(clue.word)} · ${escapeHtml(clue.count)}` : 'Ждём капитана'}</div><div class="ev-hint">${clue ? `Осталось попыток: ${Number(room.guessesLeft||0)} (включая одну дополнительную)` : `Подсказку даёт капитан команды «${cnTeamLabel(room.turn)}».`}</div></div>${canClue ? `<div class="ev-cn-clue-form"><label><span class="ev-guess-label">Одно слово</span><input id="ev-cn-clue-word" maxlength="40" placeholder="Например: космос"></label><label><span class="ev-guess-label">Число</span><input id="ev-cn-clue-count" type="number" min="1" max="9" value="1"></label><button class="ev-btn-main" id="ev-cn-clue-send">Дать подсказку</button></div>` : ''}${canGuess ? '<button class="ev-btn-ghost" id="ev-cn-end-turn">Закончить ход</button>' : ''}</div>`}
        ${me?.role === 'spymaster' && !winningTeam ? '<div class="ev-cn-focus-wrap"><button type="button" class="ev-cn-focus-btn" id="ev-cn-focus-own">Зажми: только свои оставшиеся</button></div>' : ''}
        <div class="ev-cn-board" id="ev-cn-board">${board.map((card,index) => { const cardTitle = getMixedOpeningTitle(card, settings.typeFilter === 'all'); return `<button type="button" class="ev-cn-card ${cnCardClass(card,seeMap)} ${me?.role === 'spymaster' && card.identity === me.team && !card.revealed ? 'cn-own-unrevealed' : ''}" data-cn-card="${index}" ${(canGuess && !card.revealed) ? '' : 'disabled'}>${(seeMap || card.revealed) ? `<span class="ev-cn-card-badge">${cnIdentityLabel(card.identity)}</span>` : ''}<div class="ev-cn-card-image">${safeUrl(card.image) ? `<img class="oc-track-image" src="${escapeHtml(safeUrl(card.image))}" alt="${escapeHtml(cardTitle)}" loading="lazy" referrerpolicy="no-referrer">` : '<span>Нет изображения</span>'}</div><div class="ev-cn-card-body"><div class="ev-cn-card-title">${escapeHtml(cardTitle)}</div><div class="ev-cn-card-meta">${escapeHtml(card.type || 'OP')}</div></div></button>`; }).join('')}</div>
        <div class="ev-cn-log">${(Array.isArray(room.log)?room.log:[]).slice().reverse().map(row => `<div class="ev-cn-log-row">${escapeHtml(row)}</div>`).join('') || '<div class="ev-hint">История ходов пока пуста.</div>'}</div>
        ${codenamesStatus ? `<div class="ev-status-line bad">${escapeHtml(codenamesStatus)}</div>` : ''}</section></div>`;
      $('#ev-cn-reset')?.addEventListener('click', cnResetGame);
      $('#ev-cn-leave')?.addEventListener('click', cnLeave);
      $('#ev-cn-delete')?.addEventListener('click', cnDeleteGame);
      $('#ev-cn-clue-send')?.addEventListener('click', cnSubmitClue);
      $('#ev-cn-end-turn')?.addEventListener('click', cnEndTurn);
      $('#ev-cn-clue-word')?.addEventListener('keydown', e => { if (e.key === 'Enter') cnSubmitClue(); });
      const focusOwnBtn = $('#ev-cn-focus-own');
      const focusOwnBoard = $('#ev-cn-board');
      const setCaptainFocus = active => {
        focusOwnBoard?.classList.toggle('cn-focus-own', Boolean(active));
        focusOwnBtn?.classList.toggle('active', Boolean(active));
      };
      if (focusOwnBtn && focusOwnBoard) {
        focusOwnBtn.addEventListener('pointerdown', event => { event.preventDefault(); focusOwnBtn.setPointerCapture?.(event.pointerId); setCaptainFocus(true); });
        ['pointerup','pointercancel','lostpointercapture','pointerleave'].forEach(type => focusOwnBtn.addEventListener(type, () => setCaptainFocus(false)));
        focusOwnBtn.addEventListener('keydown', event => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); setCaptainFocus(true); } });
        focusOwnBtn.addEventListener('keyup', event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); setCaptainFocus(false); } });
        window.addEventListener('blur', () => setCaptainFocus(false), { once:true });
      }
      document.querySelectorAll('[data-cn-card]').forEach(btn => btn.addEventListener('click', () => cnRevealCard(Number(btn.dataset.cnCard))));
    }


    function gameShuffle(values) {
      const out = [...values];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    }

    function openingImageMarkup(opening, alt = '') {
      const primary = safeUrl(opening?.image);
      const fallback = safeUrl(opening?.fallbackImage);
      if (!primary && !fallback) return '<div class="ev-who-secret">♪</div>';
      const src = primary || fallback;
      return `<img class="oc-track-image"${coverPositionAttribute(opening)} src="${escapeHtml(src)}" data-fallback="${escapeHtml(fallback && fallback !== src ? fallback : '')}" alt="${escapeHtml(alt || getOpeningTitle(opening))}">`;
    }

    document.addEventListener('error', event => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement)) return;
      const fallback = String(image.dataset.fallback || '');
      if (fallback && image.dataset.fallbackTried !== '1') {
        image.dataset.fallbackTried = '1';
        image.src = fallback;
      } else {
        image.style.display = 'none';
      }
    }, true);

    function blindTierStorageKey() {
      const uid = personalEventUid();
      return uid ? `${BLIND_TIER_KEY}:${uid}` : BLIND_TIER_KEY;
    }

    function loadBlindTierState() {
      const key = blindTierStorageKey();
      if (blindTierState?.storageKey === key) return blindTierState;
      blindTierState = null;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || 'null');
        if (parsed && Array.isArray(parsed.queue) && Array.isArray(parsed.slots)) blindTierState = { ...parsed, storageKey: key };
      } catch (_) {}
      return blindTierState;
    }

    function saveBlindTierState() {
      const key = blindTierStorageKey();
      const uid = personalEventUid();
      try {
        if (blindTierState) {
          blindTierState.storageKey = key;
          localStorage.setItem(key, JSON.stringify(blindTierState));
          if (blindTierState.index < blindTierState.queue.length) saveGameActivity(uid, 'blindtier', '', true);
          else clearGameActivity(uid, 'blindtier');
        } else {
          localStorage.removeItem(key);
          clearGameActivity(uid, 'blindtier');
        }
      } catch (_) {}
    }

    function blindTierCandidates(settings = blindTierFilters) {
      const previous = { ...guessFilters, users:[...(guessFilters.users || [])] };
      try {
        Object.assign(guessFilters, settings, {
          users:[...(settings.users || [])],
          answerTarget:'song',
          answerMode:'manual'
        });
        const ratingContext = guessFilters.source === 'ratings' ? buildGuessRatingContext() : null;
        return openings.filter(opening =>
          guessOpeningMatches(opening, ratingContext) && Boolean(getGuessPlaybackSource(opening))
        );
      } finally {
        Object.keys(guessFilters).forEach(key => { if (!(key in previous)) delete guessFilters[key]; });
        Object.assign(guessFilters, previous);
      }
    }

    function startBlindTier() {
      const count = Math.max(3, Math.min(20, Number(blindTierFilters.count || 10)));
      blindTierFilters.count = count;
      const settings = { ...blindTierFilters, users:[...(blindTierFilters.users || [])], excludedEntities:[...(blindTierFilters.excludedEntities || [])], count };
      const candidates = gameShuffle(blindTierCandidates(settings));
      if (candidates.length < count) {
        appEl.querySelector('#ev-blind-status').textContent = `Под фильтры попало только ${candidates.length}. Нужно минимум ${count}.`;
        return;
      }
      blindTierState = { settings, queue: candidates.slice(0, count).map(item => item.id), slots: Array(count).fill(''), index: 0 };
      saveBlindTierState();
      renderBlindTier();
    }

    function resetBlindTier() {
      blindTierState = null;
      blindTierPreviewOpen = false;
      saveBlindTierState();
      renderBlindTier();
    }

    function placeBlindTier(slot) {
      const state = loadBlindTierState();
      if (!state || state.slots[slot] || state.index >= state.queue.length) return;
      state.slots[slot] = state.queue[state.index];
      state.index += 1;
      blindTierPreviewOpen = false;
      saveBlindTierState();
      renderBlindTier();
    }

    function blindTierPreviewMarkup(opening) {
      const source = getGuessPlaybackSource(opening);
      if (!source) return '<div class="ev-error">Для этого трека нет рабочего видео.</div>';
      if (source.kind === 'direct') {
        return `<div class="ev-game-panel"><video controls preload="metadata" style="width:100%;max-height:65vh;border-radius:10px;background:#000"><source src="${escapeHtml(source.url)}" type="${escapeHtml(source.mime || '')}"></video></div>`;
      }
      if (source.kind === 'youtube') {
        return `<div class="ev-game-panel"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(source.videoId)}?rel=0" title="Просмотр OP/ED" allow="accelerometer; autoplay; encrypted-media; picture-in-picture" allowfullscreen style="width:100%;aspect-ratio:16/9;border:0;border-radius:10px;background:#000"></iframe></div>`;
      }
      return '<div class="ev-error">Этот формат нельзя показать во встроенном окне.</div>';
    }

    const blindTierMarkup = new WeakMap();
    function renderBlindTier() {
      const state = loadBlindTierState();
      if (!state || !state.queue.length) {
        const years = [...new Set(openings.map(item => item.year).filter(Number.isFinite))].sort((a,b)=>a-b);
        const selectedUsers = new Set((blindTierFilters.users || []).map(normalizeNickname).filter(Boolean));
        const users = guessUserOptions();
        const candidatesCount = blindTierCandidates(blindTierFilters).length;
        const scoreRows = [
          ['overall','Общая оценка',blindTierFilters.scoreOverallCmp,blindTierFilters.scoreOverallValue],
          ['song','Оценка песни',blindTierFilters.scoreSongCmp,blindTierFilters.scoreSongValue],
          ['visual','Оценка визуала',blindTierFilters.scoreVisualCmp,blindTierFilters.scoreVisualValue]
        ].map(([key,label,cmp,value]) => `<div class="ev-guess-rating-row"><div class="ev-guess-rating-name">${label}</div><select data-blind-field="score${key.charAt(0).toUpperCase()+key.slice(1)}Cmp"><option value="gte" ${cmp==='gte'?'selected':''}>Больше или равно</option><option value="gt" ${cmp==='gt'?'selected':''}>Больше</option><option value="eq" ${cmp==='eq'?'selected':''}>Равно</option><option value="lte" ${cmp==='lte'?'selected':''}>Меньше или равно</option><option value="lt" ${cmp==='lt'?'selected':''}>Меньше</option></select><input data-blind-field="score${key.charAt(0).toUpperCase()+key.slice(1)}Value" type="number" min="0.5" max="10" step="0.5" value="${escapeHtml(value)}" placeholder="не учитывать"></div>`).join('');
        appEl.innerHTML = `<section class="ev-mini-game"><div class="ev-game-panel"><div class="ev-section-label">Игра</div><h2>Слепой тир-лист</h2><p class="ev-hint">Песни появляются по одной. Перед выбором позиции трек можно посмотреть или прослушать.</p><div class="ev-guess-grid">
          <label class="ev-guess-field full"><span class="ev-guess-label">Поиск</span><input data-blind-field="search" value="${escapeHtml(blindTierFilters.search)}" placeholder="Название, студия, исполнитель…"></label>
          <label class="ev-guess-field"><span class="ev-guess-label">Количество</span><input data-blind-field="count" type="number" min="3" max="20" value="${escapeHtml(blindTierFilters.count)}"></label>
          <label class="ev-guess-field"><span class="ev-guess-label">Источник</span><select data-blind-field="source"><option value="all" ${blindTierFilters.source==='all'?'selected':''}>Вся база</option><option value="ratings" ${blindTierFilters.source==='ratings'?'selected':''}>Оценки пользователей</option></select></label>
          <label class="ev-guess-field"><span class="ev-guess-label">Тип</span><select data-blind-field="type"><option value="" ${!blindTierFilters.type?'selected':''}>OP и ED</option><option value="OP" ${blindTierFilters.type==='OP'?'selected':''}>Только OP</option><option value="ED" ${blindTierFilters.type==='ED'?'selected':''}>Только ED</option></select></label>
          <div class="ev-guess-field wide"><span class="ev-guess-label">Начало диапазона</span><div class="ev-season-range-pair"><select data-blind-field="fromYear">${seasonRangeYearOptions(years,blindTierFilters.fromYear,'С самого раннего')}</select><select data-blind-field="fromSeason">${seasonRangeSeasonOptions(blindTierFilters.fromSeason)}</select></div></div>
          <div class="ev-guess-field wide"><span class="ev-guess-label">Конец диапазона</span><div class="ev-season-range-pair"><select data-blind-field="toYear">${seasonRangeYearOptions(years,blindTierFilters.toYear,'По самый поздний')}</select><select data-blind-field="toSeason">${seasonRangeSeasonOptions(blindTierFilters.toSeason)}</select></div></div>
          <div class="ev-guess-field full ev-exclusion-field"><span class="ev-guess-label">Кого НЕ будет в игре</span><select id="ev-blind-excluded" class="ev-exclusion-native" multiple hidden>${gameExcludedEntityOptions(blindTierFilters.excludedEntities)}</select><span class="ev-guess-note">Можно исключить несколько студий, режиссёров, исполнителей и франшиз одновременно.</span></div>
          <label class="ev-guess-field"><span class="ev-guess-label">Контент</span><select data-blind-field="content"><option value="all" ${blindTierFilters.content==='all'?'selected':''}>Всё</option><option value="default" ${blindTierFilters.content==='default'?'selected':''}>Без китайских, фильмов и укороченных</option><option value="chinese" ${blindTierFilters.content==='chinese'?'selected':''}>С китайскими</option><option value="movie" ${blindTierFilters.content==='movie'?'selected':''}>С фильмами</option><option value="shortened" ${blindTierFilters.content==='shortened'?'selected':''}>С укороченными</option></select></label>
          <div class="ev-guess-field full"><span class="ev-guess-label">Пользователи</span><div class="ev-guess-users">${users.map(user=>`<label><input type="checkbox" data-blind-user="${escapeHtml(user.key)}" ${selectedUsers.has(user.key)?'checked':''}> ${escapeHtml(user.avatar||'')} ${escapeHtml(user.nickname)}</label>`).join('')||'<span class="ev-hint">Оценок пользователей пока нет.</span>'}</div></div>
          <div class="ev-guess-field full"><span class="ev-guess-label">Условия оценок</span><div class="ev-guess-segmented"><button type="button" data-blind-score-logic="and" class="${blindTierFilters.scoreLogic!=='or'?'active':''}">И — выполнить все</button><button type="button" data-blind-score-logic="or" class="${blindTierFilters.scoreLogic==='or'?'active':''}">ИЛИ — достаточно одного</button></div>${scoreRows}</div>
        </div><div class="ev-actions"><button class="ev-btn-main" id="ev-blind-start" type="button">Начать</button><div class="ev-hint">Под фильтры подходит: <strong id="ev-blind-count-preview">${candidatesCount}</strong></div></div><div class="ev-error" id="ev-blind-status"></div></div></section>`;
        const updateBlindFilters = () => {
          appEl.querySelectorAll('[data-blind-field]').forEach(input => {
            const key=input.dataset.blindField;
            blindTierFilters[key] = key==='count' ? Math.max(3,Math.min(20,Number(input.value||10))) : input.value;
          });
          blindTierFilters.users=[...appEl.querySelectorAll('[data-blind-user]:checked')].map(input=>input.dataset.blindUser);
          blindTierFilters.excludedEntities=[...appEl.querySelectorAll('#ev-blind-excluded option:checked')].map(option=>option.value);
          saveEventUiPreferences();
          syncEventData();
          const start = $('#ev-blind-start');
          if (start) start.disabled = blindTierFilters.source === 'ratings' && !eventDataSubscriptions.get('ratings')?.ready;
          const preview=$('#ev-blind-count-preview'); if(preview) preview.textContent=String(blindTierCandidates(blindTierFilters).length);
        };
        appEl.querySelectorAll('[data-blind-field],[data-blind-user]').forEach(input=>{input.addEventListener('change',updateBlindFilters);input.addEventListener('input',updateBlindFilters);});
        bindGameExclusionSelect('#ev-blind-excluded', values=>{blindTierFilters.excludedEntities=values;updateBlindFilters();}, appEl);
        appEl.querySelectorAll('[data-blind-score-logic]').forEach(button=>button.addEventListener('click',()=>{blindTierFilters.scoreLogic=button.dataset.blindScoreLogic==='or'?'or':'and';saveEventUiPreferences();renderBlindTier();}));
        $('#ev-blind-start')?.addEventListener('click',()=>{updateBlindFilters();startBlindTier();});
        return;
      }
      const finished = state.index >= state.queue.length;
      const current = finished ? null : openingsById.get(String(state.queue[state.index]));
      const mixedTypes = !state.settings?.type;
      // Keep the live board. Compare the original markup, since the image
      // fallback and cropping handlers may have changed the live DOM.
      let board = appEl.querySelector(':scope > .ev-blind-redesign');
      if (!board) {
        appEl.innerHTML = '<section class="ev-mini-game ev-blind-redesign"><div class="ev-game-panel"></div><div class="ev-blind-slots"></div></section>';
        board = appEl.firstElementChild;
      }
      const grid = board.querySelector('.ev-blind-slots');
      const panel = board.firstElementChild;
      const previous = panel.querySelector('.ev-blind-frame img');
      const template = document.createElement('template');
      state.slots.forEach((id, index) => {
        const opening = id ? openingsById.get(String(id)) : null;
        const rank = index + 1;
        const title = opening ? getMixedOpeningTitle(opening, mixedTypes) : '';
        const markup = `<button type="button" class="ev-blind-slot ${opening ? 'filled' : 'free'}" data-blind-slot="${index}" ${opening || finished ? 'disabled' : ''} aria-label="${escapeHtml(title ? `Место ${rank}: ${title}` : `Выбрать место ${rank}`)}">
          ${opening ? openingImageMarkup(opening) : ''}
          <div class="ev-blind-slot-caption"><span class="ev-blind-rank">${rank}</span><span class="ev-blind-slot-title">${title ? escapeHtml(title) : 'свободно'}</span></div>
        </button>`;
        const old = grid.children[index];
        if (old && blindTierMarkup.get(old) === markup) return;
        // A template is inert. Reuse the current cover before a fresh src can load.
        template.innerHTML = markup;
        const button = template.content.firstElementChild;
        const image = button.querySelector('img');
        if (image && previous && blindTierMarkup.get(previous) === openingImageMarkup(opening)) {
          image.remove();
          document.adoptNode(button);
          button.prepend(previous);
          if (previous.naturalWidth) button.classList.add('is-loaded');
        }
        blindTierMarkup.set(button, markup);
        if (!button.disabled) button.addEventListener('click', () => placeBlindTier(index));
        if (old) old.replaceWith(button);
        else grid.append(button);
      });
      while (grid.children.length > state.slots.length) grid.lastElementChild.remove();
      const reset = '<button class="ev-btn-ghost" id="ev-blind-reset" type="button">Новая игра</button>';
      const panelMarkup = `
          ${finished ? `<div class="ev-actions"><h2>Тир-лист готов</h2>${reset}</div>` : `
            <div class="ev-blind-current">
              <div class="ev-blind-frame">${openingImageMarkup(current)}</div>
              <div class="ev-blind-current-info">
                <div class="ev-section-label">Песня ${state.index + 1} из ${state.queue.length}</div>
                <h2>${escapeHtml(getMixedOpeningTitle(current, mixedTypes))}</h2>
                <div class="ev-tag">${escapeHtml(current?.year || 'год неизвестен')}</div>
                <p class="ev-hint">Выбери свободное место в тир-листе.</p>
                <div class="ev-actions">
                  <button class="ev-btn-main" id="ev-blind-preview-toggle" type="button" aria-expanded="${blindTierPreviewOpen}">${blindTierPreviewOpen ? 'Скрыть просмотр' : 'Посмотреть / послушать'}</button>
                  ${reset}
                </div>
              </div>
            </div>
            ${blindTierPreviewOpen ? blindTierPreviewMarkup(current) : ''}
          `}
      `;
      if (blindTierMarkup.get(panel) === panelMarkup) return;
      template.innerHTML = panelMarkup;
      const content = template.content;
      const next = content.querySelector('.ev-blind-frame img');
      if (next) {
        const cover = openingImageMarkup(current);
        if (previous && panel.contains(previous) && blindTierMarkup.get(previous) === cover) {
          const frame = next.parentElement;
          next.remove();
          document.adoptNode(content);
          frame.append(previous);
          if (previous.naturalWidth) frame.classList.add('is-loaded');
        } else blindTierMarkup.set(next, cover);
      }
      panel.replaceChildren(content);
      blindTierMarkup.set(panel, panelMarkup);
      $('#ev-blind-reset')?.addEventListener('click', resetBlindTier);
      $('#ev-blind-preview-toggle')?.addEventListener('click', () => { blindTierPreviewOpen = !blindTierPreviewOpen; renderBlindTier(); });
    }

    function whoPlayerKey(name = myName) {
      return normalizeGuessAnswer(String(name || '')).replace(/[^a-z0-9а-яё_-]+/gi, '-').slice(0, 60);
    }

    function whoPlayers(room = whoAmIRoom) {
      return Array.isArray(room?.players) ? room.players.filter(player => player?.key && player?.name) : [];
    }

    function whoIsHost(room = whoAmIRoom) {
      if (!room) return false;
      if (room.hostUid) return room.hostUid === currentActorUid() || isAdmin();
      return room.hostKey === whoPlayerKey();
    }

    async function whoCreateRoom() {
      const name = String(myName || nameInput?.value || '').trim();
      if (!name) { whoAmIStatus = 'Сначала укажи никнейм.'; renderWhoAmI(); return; }
      const player = { key: whoPlayerKey(name), name, ownerUid:currentActorUid() };
      if (!eventRoomId('whoami')) setEventRoom('whoami', newEventRoomId('who'));
      await setDoc(whoRoomDoc(), {
        ...(pendingEventRoomMetadata || {}),
        gameType:'whoami', title:pendingEventRoomMetadata?.title || `Лобби ${name}`,
        status:'lobby', hostKey:player.key, hostName:name, hostUid:currentActorUid(), memberUids:[currentActorUid()], players:[player],
        settings:{ type:'', fromYear:null, toYear:null }, assignments:{}, questions:[], guessedKeys:[],
        turnIndex:0, createdAt:serverTimestamp(), updatedAt:serverTimestamp()
      });
      await registerEventRoom('whoami', eventRoomId('whoami'));
      pendingEventRoomMetadata = null;
      whoAmIStatus = 'Комната создана.';
    }

    async function whoJoinRoom() {
      if (!whoAmIRoom) return whoCreateRoom();
      if (whoAmIRoom.joinLocked || whoAmIRoom.status !== 'lobby') { whoAmIStatus = 'Вступление в эту комнату закрыто.'; renderWhoAmI(); return; }
      const name = String(myName || nameInput?.value || '').trim();
      if (!name) { whoAmIStatus = 'Сначала укажи никнейм.'; renderWhoAmI(); return; }
      const key = whoPlayerKey(name);
      const players = whoPlayers();
      if (!players.some(player => player.key === key)) players.push({ key, name, ownerUid:currentActorUid() });
      await removeSelfFromSpectators('whoami', whoAmIRoom);
      await setDoc(whoRoomDoc(), { players, memberUids:[...new Set([...(whoAmIRoom.memberUids || []), currentActorUid()])], updatedAt:serverTimestamp() }, { merge:true });
    }

    async function whoLeaveRoom() {
      if (!whoAmIRoom) return;
      const key = whoPlayerKey();
      const oldPlayers = whoPlayers();
      if (!oldPlayers.some(player => player.key === key)) return;
      if (!confirm('Покинуть состав игроков? Для выхода к списку комнат без выхода из игры используй «В главное меню ивента».')) return;
      const players = oldPlayers.filter(player => player.key !== key);
      if (players.length < 2) {
        await deleteDoc(whoRoomDoc());
        whoAmIStatus = 'Игроков стало меньше двух — игра завершена.';
        return;
      }
      const activeKeys = new Set(players.map(player => player.key));
      const pickerOrder = (Array.isArray(whoAmIRoom.pickerOrder) ? whoAmIRoom.pickerOrder : []).filter(playerKey => activeKeys.has(playerKey));
      const assignments = Object.fromEntries(Object.entries(whoAmIRoom.assignments || {}).filter(([playerKey]) => activeKeys.has(playerKey)));
      const guessedKeys = (Array.isArray(whoAmIRoom.guessedKeys) ? whoAmIRoom.guessedKeys : []).filter(playerKey => activeKeys.has(playerKey));
      const questions = (Array.isArray(whoAmIRoom.questions) ? whoAmIRoom.questions : []).filter(question => activeKeys.has(question.playerKey));
      const pickTargets = {};
      pickerOrder.forEach((pickerKey, index) => {
        const oldTarget = whoAmIRoom.pickTargets?.[pickerKey];
        pickTargets[pickerKey] = activeKeys.has(oldTarget) && oldTarget !== pickerKey ? oldTarget : pickerOrder[(index + 1) % pickerOrder.length];
      });
      const oldHostKey = normalizeNickname(whoAmIRoom.hostKey);
      const nextHost = activeKeys.has(oldHostKey) ? players.find(player => player.key === oldHostKey) : players[0];
      await setDoc(whoRoomDoc(), {
        players, memberUids:players.map(player => String(player.ownerUid || '')).filter(Boolean), pickerOrder, pickTargets, assignments, guessedKeys, questions,
        hostKey: nextHost.key, hostName: nextHost.name, hostUid: String(nextHost.ownerUid || ''),
        pickerIndex: Math.min(Number(whoAmIRoom.pickerIndex || 0), Math.max(0, pickerOrder.length - 1)),
        turnIndex: Number(whoAmIRoom.turnIndex || 0) % players.length,
        updatedAt: serverTimestamp()
      }, { merge:true });
      whoAmIStatus = 'Ты вышел. Игра остальных продолжается.';
    }

    function whoEligibleOpenings(settings) {
      return dedupeSameSongRows(gameShuffle(openings.filter(opening => {
        if (settings.type && opening.type !== settings.type) return false;
        if (settings.fromYear && (!opening.year || opening.year < settings.fromYear)) return false;
        if (settings.toYear && (!opening.year || opening.year > settings.toYear)) return false;
        return true;
      })));
    }

    async function whoStartGame() {
      if (!whoIsHost()) return;
      const players = whoPlayers();
      if (players.length < 2) { whoAmIStatus = 'Нужно минимум два игрока.'; renderWhoAmI(); return; }
      const settings = {
        type:String(whoAmISettingsDraft.type || ''),
        fromYear:Number(whoAmISettingsDraft.fromYear || 0) || null,
        toYear:Number(whoAmISettingsDraft.toYear || 0) || null
      };
      const candidates = whoEligibleOpenings(settings);
      if (candidates.length < players.length) { whoAmIStatus = 'Под фильтры попало недостаточно разных песен.'; renderWhoAmI(); return; }
      const pickerOrder = gameShuffle(players.map(player => player.key));
      let targetOrder = [];
      for (let attempt = 0; attempt < 100; attempt++) {
        targetOrder = gameShuffle(players.map(player => player.key));
        if (targetOrder.every((targetKey,index) => targetKey !== pickerOrder[index])) break;
      }
      if (targetOrder.some((targetKey,index) => targetKey === pickerOrder[index])) {
        targetOrder = pickerOrder.map((_,index) => pickerOrder[(index + 1) % pickerOrder.length]);
      }
      const pickTargets = {};
      pickerOrder.forEach((pickerKey,index) => { pickTargets[pickerKey] = targetOrder[index]; });
      await setDoc(whoRoomDoc(), {
        status:'picking', settings, assignments:{}, pickTargets, pickerOrder, pickerIndex:0,
        questions:[], guessedKeys:[], turnIndex:0, updatedAt:serverTimestamp()
      }, { merge:true });
      whoAmIStatus = '';
    }

    function whoCurrentPicker(room = whoAmIRoom) {
      const order = Array.isArray(room?.pickerOrder) ? room.pickerOrder : [];
      const key = String(order[Number(room?.pickerIndex || 0)] || '');
      return whoPlayers(room).find(player => player.key === key) || null;
    }

    function whoAvailablePickOpenings(room = whoAmIRoom) {
      const candidates = whoEligibleOpenings(room?.settings || {});
      const usedKeys = new Set(Object.values(room?.assignments || {}).map(id => sameSongKey(openingsById.get(String(id)))));
      return candidates.filter(opening => !usedKeys.has(sameSongKey(opening)));
    }

    async function whoSubmitPick() {
      const room = whoAmIRoom;
      const picker = whoCurrentPicker(room);
      if (!room || room.status !== 'picking' || picker?.key !== whoPlayerKey()) return;
      const answer = normalizeGuessAnswer(whoAmIPickDraft);
      const opening = whoAvailablePickOpenings(room).find(row =>
        getOpeningSearchTitles(row).some(title => normalizeGuessAnswer(title) === answer)
        || normalizeGuessAnswer(getMixedOpeningTitle(row, !room.settings?.type)) === answer
        || normalizeGuessAnswer(row.sameSongTitle) === answer
      );
      if (!opening) {
        whoAmIStatus = 'Выбери доступный OP/ED из списка.';
        renderWhoAmI();
        return;
      }
      const targetKey = String(room.pickTargets?.[picker.key] || '');
      if (!targetKey || targetKey === picker.key) throw new Error('Некорректное распределение игроков');
      const assignments = { ...(room.assignments || {}), [targetKey]:opening.id };
      const nextIndex = Number(room.pickerIndex || 0) + 1;
      const complete = nextIndex >= (room.pickerOrder || []).length;
      await setDoc(whoRoomDoc(), {
        assignments, pickerIndex:nextIndex, status:complete ? 'playing' : 'picking',
        turnIndex:0, updatedAt:serverTimestamp()
      }, { merge:true });
      whoAmIPickDraft = '';
      whoAmIStatus = complete ? 'Все карточки выбраны. Игра начинается!' : '';
    }

    function whoCurrentPlayer(room = whoAmIRoom) {
      const players = whoPlayers(room);
      const guessed = new Set(Array.isArray(room?.guessedKeys) ? room.guessedKeys : []);
      if (!players.length || guessed.size >= players.length) return null;
      for (let offset = 0; offset < players.length; offset++) {
        const player = players[(Number(room?.turnIndex || 0) + offset) % players.length];
        if (!guessed.has(player.key)) return player;
      }
      return null;
    }

    async function whoAskQuestion() {
      const room = whoAmIRoom;
      const current = whoCurrentPlayer(room);
      const text = String(whoAmIQuestionDraft || '').trim();
      if (!room || !current || current.key !== whoPlayerKey() || !text) return;
      const questions = Array.isArray(room.questions) ? [...room.questions] : [];
      questions.push({ id:Date.now().toString(36), playerKey:current.key, playerName:current.name, text, answer:'', answeredBy:'' });
      await setDoc(whoRoomDoc(), { questions, updatedAt:serverTimestamp() }, { merge:true });
      whoAmIQuestionDraft = '';
    }

    async function whoAnswerQuestion(answer) {
      const room = whoAmIRoom;
      const questions = Array.isArray(room?.questions) ? [...room.questions] : [];
      const index = questions.map(item => item.answer).lastIndexOf('');
      if (index < 0 || questions[index].playerKey === whoPlayerKey()) return;
      questions[index] = { ...questions[index], answer, answeredBy:String(myName || '') };
      await setDoc(whoRoomDoc(), { questions, updatedAt:serverTimestamp() }, { merge:true });
    }

    async function whoGuess() {
      const room = whoAmIRoom;
      const current = whoCurrentPlayer(room);
      if (!room || !current || current.key !== whoPlayerKey()) return;
      const text = String(whoAmIGuessDraft || '').trim();
      const assignedId = String(room.assignments?.[current.key] || '');
      const assigned = openingsById.get(assignedId);
      const guessedOpening = openings.find(opening => getOpeningSearchTitles(opening).some(title => normalizeGuessAnswer(title) === normalizeGuessAnswer(text)));
      const mixedGuessedOpening = guessedOpening || openings.find(opening => normalizeGuessAnswer(getMixedOpeningTitle(opening, !room.settings?.type)) === normalizeGuessAnswer(text));
      if (!assigned || !mixedGuessedOpening || sameSongKey(mixedGuessedOpening) !== sameSongKey(assigned)) {
        whoAmIStatus = 'Нет, это не тот трек. Можно задавать следующий вопрос.';
        renderWhoAmI();
        return;
      }
      const players = whoPlayers(room);
      const guessedKeys = [...new Set([...(room.guessedKeys || []), current.key])];
      const currentIndex = players.findIndex(player => player.key === current.key);
      await setDoc(whoRoomDoc(), {
        guessedKeys, turnIndex:(currentIndex + 1) % Math.max(1, players.length), updatedAt:serverTimestamp()
      }, { merge:true });
      whoAmIGuessDraft = '';
      whoAmIStatus = 'Угадано!';
    }

    async function whoNextTurn() {
      if (!whoIsHost() || !whoAmIRoom) return;
      const players = whoPlayers();
      await setDoc(whoRoomDoc(), {
        turnIndex:(Number(whoAmIRoom.turnIndex || 0) + 1) % Math.max(1, players.length), updatedAt:serverTimestamp()
      }, { merge:true });
    }

    async function whoResetRoom() {
      if (!whoIsHost() || !whoAmIRoom) return;
      await setDoc(whoRoomDoc(), {
        status:'lobby', assignments:{}, pickTargets:{}, pickerOrder:[], pickerIndex:0, questions:[], guessedKeys:[], turnIndex:0, updatedAt:serverTimestamp()
      }, { merge:true });
    }

    function renderWhoAmI() {
      queueMicrotask(() => {
        if (activeMode === 'whoami' && eventRoomId('whoami') && !appEl.querySelector('.ev-room-menu-button')) addEventRoomMenuButton('whoami');
      });
      const room = whoAmIRoom;
      const ownKey = whoPlayerKey();
      if (!room) {
        appEl.innerHTML = `<section class="ev-mini-game"><div class="ev-game-panel"><div class="ev-section-label">Комнатная игра</div><h2>Кто я?</h2><p class="ev-hint">Каждый видит карточки остальных, но не знает собственный OP/ED. Задавайте вопросы с ответами «да», «нет» или «неизвестно».</p><button class="ev-btn-main" id="ev-who-create" type="button">Создать комнату</button><div class="ev-error">${escapeHtml(whoAmIStatus)}</div></div></section>`;
        $('#ev-who-create')?.addEventListener('click', () => whoCreateRoom().catch(error => { whoAmIStatus=error.message;renderWhoAmI(); }));
        return;
      }
      const players = whoPlayers(room);
      const joined = players.some(player => player.key === ownKey);
      const guessed = new Set(Array.isArray(room.guessedKeys) ? room.guessedKeys : []);
      if (room.status === 'lobby') {
        appEl.innerHTML = `<section class="ev-mini-game"><div class="ev-game-panel"><div class="ev-actions"><div><div class="ev-section-label">Лобби «Кто я?»</div><h2>Игроки: ${players.length}</h2></div>${joined ? '<button class="ev-btn-ghost" id="ev-who-leave" type="button">Выйти из лобби</button>' : ''}</div><div class="ev-who-players">${players.map(player => `<span class="ev-who-player">${escapeHtml(player.name)}${player.key===room.hostKey?' ★':''}</span>`).join('')}</div>${!joined ? `<button class="ev-btn-main" id="ev-who-join" type="button" ${room.joinLocked ? 'disabled' : ''}>${room.joinLocked ? 'Вступление закрыто' : 'Войти в комнату'}</button>` : ''}${whoIsHost() ? `<div class="ev-game-config" style="margin-top:14px"><label>Тип<select id="ev-who-type"><option value="" ${!whoAmISettingsDraft.type?'selected':''}>OP и ED</option><option value="OP" ${whoAmISettingsDraft.type==='OP'?'selected':''}>Только OP</option><option value="ED" ${whoAmISettingsDraft.type==='ED'?'selected':''}>Только ED</option></select></label><label>Год от<input id="ev-who-from" type="number" value="${escapeHtml(whoAmISettingsDraft.fromYear)}"></label><label>Год до<input id="ev-who-to" type="number" value="${escapeHtml(whoAmISettingsDraft.toYear)}"></label><button class="ev-btn-main" id="ev-who-start" type="button">Начать</button></div>` : '<p class="ev-hint">Ждём, пока ведущий начнёт игру.</p>'}<div class="ev-error">${escapeHtml(whoAmIStatus)}</div></div></section>`;
        $('#ev-who-join')?.addEventListener('click', () => whoJoinRoom().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
        $('#ev-who-leave')?.addEventListener('click', () => whoLeaveRoom().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
        ['type','fromYear','toYear'].forEach(key => {
          const id = key === 'type' ? '#ev-who-type' : (key === 'fromYear' ? '#ev-who-from' : '#ev-who-to');
          const input = $(id);
          input?.addEventListener('input', () => { whoAmISettingsDraft[key] = input.value; saveEventUiPreferences(); });
          input?.addEventListener('change', () => { whoAmISettingsDraft[key] = input.value; saveEventUiPreferences(); });
        });
        $('#ev-who-start')?.addEventListener('click', () => whoStartGame().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
        return;
      }
      if (room.status === 'picking') {
        const picker = whoCurrentPicker(room);
        const targetKey = String(room.pickTargets?.[picker?.key] || '');
        const target = players.find(player => player.key === targetKey);
        const available = whoAvailablePickOpenings(room);
        const total = Array.isArray(room.pickerOrder) ? room.pickerOrder.length : players.length;
        const done = Math.min(Number(room.pickerIndex || 0), total);
        const myPick = picker?.key === ownKey;
        appEl.innerHTML = `<section class="ev-mini-game"><div class="ev-game-panel"><div class="ev-actions"><div><div class="ev-section-label">Выбор карточек</div><h2>${done + 1} из ${total} · выбирает ${escapeHtml(picker?.name || '')}</h2></div><div class="ev-actions">${joined ? '<button class="ev-btn-ghost" id="ev-who-leave" type="button">Выйти из игры</button>' : ''}${whoIsHost() ? '<button class="ev-btn-ghost" id="ev-who-reset" type="button">Вернуть в лобби</button>' : ''}</div></div><div class="ev-who-players">${players.map(player => `<span class="ev-who-player ${player.key===picker?.key?'turn':''}">${escapeHtml(player.name)}</span>`).join('')}</div>${myPick ? `<div class="ev-game-config" style="margin-top:14px"><label style="grid-column:1/-1">Выбери OP/ED для игрока <b>${escapeHtml(target?.name || '')}</b><input class="ev-who-input" id="ev-who-pick-input" list="ev-who-pick-titles" value="${escapeHtml(whoAmIPickDraft)}" placeholder="Начни вводить название"></label><datalist id="ev-who-pick-titles">${available.flatMap(opening => [getMixedOpeningTitle(opening, !room.settings?.type), opening.sameSongTitle].filter(Boolean).map(title => `<option value="${escapeHtml(title)}"></option>`)).join('')}</datalist><button class="ev-btn-main" id="ev-who-pick-submit" type="button">Назначить тайно</button></div><p class="ev-hint">Игрок ${escapeHtml(target?.name || '')} не увидит выбранную ему карточку. Доступно: ${available.length} разных песен.</p>` : `<p class="ev-hint">Сейчас ${escapeHtml(picker?.name || '')} тайно выбирает карточку для другого случайно назначенного игрока.</p>`}<div class="ev-error">${escapeHtml(whoAmIStatus)}</div></div></section>`;
        $('#ev-who-pick-input')?.addEventListener('input', event => { whoAmIPickDraft = event.target.value; });
        $('#ev-who-pick-submit')?.addEventListener('click', () => whoSubmitPick().catch(error => { whoAmIStatus=error.message;renderWhoAmI(); }));
        $('#ev-who-reset')?.addEventListener('click', () => whoResetRoom().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
        $('#ev-who-leave')?.addEventListener('click', () => whoLeaveRoom().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
        return;
      }
      const current = whoCurrentPlayer(room);
      const finished = guessed.size >= players.length;
      const pending = [...(room.questions || [])].reverse().find(question => !question.answer);
      const cards = players.map(player => {
        const opening = openingsById.get(String(room.assignments?.[player.key] || ''));
        const own = player.key === ownKey && !finished && !guessed.has(player.key);
        return `<div class="ev-who-card"><div class="ev-blind-rank">${escapeHtml(player.name)}</div>${own ? '<div class="ev-who-secret">?</div><div class="ev-blind-slot-title">Твоя карточка скрыта</div>' : `${openingImageMarkup(opening)}<div class="ev-blind-slot-title">${escapeHtml(getMixedOpeningTitle(opening, !room.settings?.type))}</div>`}</div>`;
      }).join('');
      const questions = (room.questions || []).map(question => `<div class="ev-who-question"><b>${escapeHtml(question.playerName)}:</b> ${escapeHtml(question.text)} <span class="ev-who-answer">${escapeHtml(question.answer || '…')}</span>${question.answeredBy ? ` <span class="ev-hint">— ${escapeHtml(question.answeredBy)}</span>` : ''}</div>`).join('');
      const myTurn = current?.key === ownKey;
      appEl.innerHTML = `<section class="ev-mini-game"><div class="ev-game-panel"><div class="ev-actions"><div><div class="ev-section-label">Кто я?</div><h2>${finished ? 'Все угадали!' : `Ход: ${escapeHtml(current?.name || '')}`}</h2></div><div class="ev-actions">${joined ? '<button class="ev-btn-ghost" id="ev-who-leave" type="button">Выйти из игры</button>' : ''}${whoIsHost() ? '<button class="ev-btn-ghost" id="ev-who-next" type="button">Передать ход</button><button class="ev-btn-ghost" id="ev-who-reset" type="button">Вернуть в лобби</button>' : ''}</div></div><div class="ev-who-players">${players.map(player => `<span class="ev-who-player ${current?.key===player.key?'turn':''} ${guessed.has(player.key)?'done':''}">${guessed.has(player.key)?'✓ ':''}${escapeHtml(player.name)}</span>`).join('')}</div></div><div class="ev-who-cards">${cards}</div><div class="ev-game-panel"><h3>Вопросы</h3><div class="ev-who-history">${questions || '<div class="ev-hint">Вопросов пока нет.</div>'}</div>${pending && pending.playerKey !== ownKey ? '<div class="ev-actions"><button class="ev-btn-main" data-who-answer="Да">Да</button><button class="ev-btn-ghost" data-who-answer="Нет">Нет</button><button class="ev-btn-ghost" data-who-answer="Неизвестно">Неизвестно</button></div>' : ''}${myTurn && !finished ? `<div class="ev-game-config" style="margin-top:12px"><label style="grid-column:1/-1">Задать вопрос<input class="ev-who-input" id="ev-who-question-input" value="${escapeHtml(whoAmIQuestionDraft)}" placeholder="Например: это OP?"></label><button class="ev-btn-main" id="ev-who-ask" type="button">Спросить</button><label style="grid-column:1/-1">Попытка угадать<input class="ev-who-input" id="ev-who-guess-input" list="ev-who-titles" value="${escapeHtml(whoAmIGuessDraft)}" placeholder="Название OP/ED"></label><datalist id="ev-who-titles">${openings.map(opening => `<option value="${escapeHtml(getMixedOpeningTitle(opening, !room.settings?.type))}"></option>`).join('')}</datalist><button class="ev-btn-main" id="ev-who-guess" type="button">Угадать</button></div>` : ''}<div class="ev-error">${escapeHtml(whoAmIStatus)}</div></div></section>`;
      $('#ev-who-question-input')?.addEventListener('input', event => { whoAmIQuestionDraft = event.target.value; });
      $('#ev-who-guess-input')?.addEventListener('input', event => { whoAmIGuessDraft = event.target.value; });
      $('#ev-who-ask')?.addEventListener('click', () => whoAskQuestion().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
      $('#ev-who-guess')?.addEventListener('click', () => whoGuess().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
      $('#ev-who-next')?.addEventListener('click', () => whoNextTurn().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
      $('#ev-who-reset')?.addEventListener('click', () => whoResetRoom().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
      $('#ev-who-leave')?.addEventListener('click', () => whoLeaveRoom().catch(error => {whoAmIStatus=error.message;renderWhoAmI();}));
      appEl.querySelectorAll('[data-who-answer]').forEach(button => button.addEventListener('click', () => whoAnswerQuestion(button.dataset.whoAnswer).catch(error => {whoAmIStatus=error.message;renderWhoAmI();})));
    }

    function eventRoomStatus(room) {
      if (room?.status === 'lobby') return 'Сбор игроков';
      if (room?.status === 'finished') return 'Завершено';
      if (room?.status === 'picking' || room?.status === 'draft') return 'Подготовка';
      return 'Игра идёт';
    }

    function renderEventRoomBrowser(mode, title, description, rooms, canCreate) {
      const statusOrder = { lobby:0, draft:1, picking:1, playing:1, finished:2 };
      const visibleRooms = rooms
        .filter(room => !room.isPrivate || unlockedEventRooms.has(room.id))
        .filter(room => room.status !== 'finished' || Date.now() - Date.parse(room.updatedAtLocal || 0) < 12 * 60 * 60 * 1000)
        .sort((a,b) => (statusOrder[a.status] ?? 1) - (statusOrder[b.status] ?? 1) || Date.parse(b.updatedAtLocal || 0) - Date.parse(a.updatedAtLocal || 0));
      const cards = visibleRooms.map(room => {
        const players = Array.isArray(room.players) ? room.players.length : 0;
        const spectators = eventRoomSpectators(room).length;
        const fallback = `${title} · ${String(room.id || '').slice(-6)}`;
        return `<article class="ev-room-card"><span class="ev-room-status">${room.isPrivate ? '🔒 ' : ''}${escapeHtml(eventRoomStatus(room))}</span><div><h3>${escapeHtml(room.title || fallback)}</h3><div class="ev-room-meta"><span>Ведущий: ${escapeHtml(room.hostName || 'не указан')}</span><span>Игроков: ${players}</span><span>Зрителей: ${spectators}</span></div></div><button class="ev-btn-main" type="button" data-event-room="${escapeHtml(room.id)}">Открыть / наблюдать</button></article>`;
      }).join('');
      appEl.innerHTML = `<section class="ev-room-browser"><div class="ev-panel-head"><div><div class="ev-section-label">Главное меню ивента</div><h2>${escapeHtml(title)}</h2><div class="ev-hint">${escapeHtml(description)} Можно открыть любую комнату как наблюдатель, а затем присоединиться до начала партии.</div></div>${canCreate ? '<button class="ev-btn-main" id="ev-room-create" type="button">Создать новое лобби</button>' : ''}</div><div class="ev-actions"><input id="ev-room-code" type="password" autocomplete="off" placeholder="Код закрытой комнаты"><button class="ev-btn-ghost" id="ev-room-code-open" type="button">Открыть по коду</button></div><div class="ev-error" id="ev-room-code-error"></div><div class="ev-room-grid">${cards || '<div class="ev-empty">Открытых активных лобби пока нет.</div>'}</div></section>`;
      appEl.querySelectorAll('[data-event-room]').forEach(button => button.addEventListener('click', () => {
        const room = rooms.find(row => row.id === button.dataset.eventRoom);
        void openEventRoom(mode, room);
      }));
      $('#ev-room-code-open')?.addEventListener('click', async () => {
        const code = String($('#ev-room-code')?.value || '').trim();
        const errorEl = $('#ev-room-code-error');
        if (!code) { errorEl.textContent = 'Введи код комнаты.'; return; }
        let room = null;
        for (const candidate of rooms.filter(row => row.isPrivate)) {
          const hash = await eventRoomCodeHash(code, candidate.accessCodeSalt || '');
          if (candidate.accessCodeHash === hash) { room = candidate; break; }
        }
        if (!room) { errorEl.textContent = 'Комната с таким кодом не найдена.'; return; }
        unlockedEventRooms.add(room.id);
        saveUnlockedEventRooms();
        await openEventRoom(mode, room);
      });
      $('#ev-room-create')?.addEventListener('click', async () => {
        const defaultTitle = `Лобби ${String(myName || title).trim()}`;
        const roomTitle = String(prompt('Название нового лобби:', defaultTitle) || '').trim();
        if (!roomTitle) return;
        const isPrivate = confirm('Сделать комнату закрытой? Она будет открываться только по коду.');
        let accessCode = '';
        if (isPrivate) {
          accessCode = String(prompt('Придумай код комнаты (минимум 8 символов):', '') || '').trim();
          if (accessCode.length < 8) { alert('Комната не создана: код должен содержать минимум 8 символов.'); return; }
        }
        const roomId = newEventRoomId(mode === 'bestworst' ? 'bw' : mode === 'codenames' ? 'cn' : 'who');
        if (isPrivate) {
          unlockedEventRooms.add(roomId);
          saveUnlockedEventRooms();
        }
        const accessCodeSalt = isPrivate ? crypto.randomUUID() : '';
        pendingEventRoomMetadata = {
          title:roomTitle,
          isPrivate,
          accessCodeSalt,
          accessCodeHash:isPrivate ? await eventRoomCodeHash(accessCode, accessCodeSalt) : '',
          joinLocked:false,
          spectators:[],
          createdAtLocal:new Date().toISOString()
        };
        if (mode === 'bestworst') {
          setEventRoom(mode, roomId);
          bestWorstRoom = null;
          await bwSaveLobby();
        } else if (mode === 'codenames') {
          setEventRoom(mode, roomId);
          codenamesRoom = null;
          await cnEnsureLobby();
        } else {
          setEventRoom(mode, roomId);
          whoAmIRoom = null;
          await whoCreateRoom();
        }
        if (isPrivate) {
          const link = `${location.origin}${location.pathname}#event-room=${encodeURIComponent(mode)}:${encodeURIComponent(roomId)}:${encodeURIComponent(accessCode)}`;
          navigator.clipboard?.writeText(link).then(() => alert('Закрытая комната создана. Ссылка-приглашение скопирована.')).catch(() => alert(`Комната создана. Код: ${accessCode}`));
        }
      });
    }

    function addEventRoomMenuButton(mode) {
      if (!eventRoomId(mode) || !appEl.firstElementChild || appEl.querySelector('.ev-room-menu-button')) return;
      const room = currentEventRoom(mode);
      const spectators = eventRoomSpectators(room);
      const players = eventRoomPlayers(room);
      const ownKey = eventRoomPlayerKey(mode);
      const host = Boolean(room && (normalizeNickname(room.hostKey) === ownKey || (!room.hostKey && isAdmin())));
      const wrap = document.createElement('div');
      wrap.className = 'ev-room-menu-button';
      wrap.innerHTML = `<div class="ev-actions"><button class="ev-btn-ghost" id="ev-room-menu-back" type="button">← В главное меню ивента</button><span class="ev-room-status">${room?.isPrivate ? '🔒 Закрытая' : 'Открытая'} · зрителей: ${spectators.length}</span>${room?.status === 'lobby' && host ? `<button class="ev-btn-ghost" id="ev-room-lock" type="button">${room.joinLocked ? 'Открыть вступление' : 'Закрыть вступление'}</button><select id="ev-room-host"><option value="">Передать ведущего…</option>${players.filter(player => player.key !== ownKey).map(player => `<option value="${escapeHtml(player.key)}">${escapeHtml(player.name)}</option>`).join('')}</select><select id="ev-room-kick"><option value="">Удалить игрока…</option>${players.filter(player => player.key !== ownKey).map(player => `<option value="${escapeHtml(player.key)}">${escapeHtml(player.name)}</option>`).join('')}</select>` : ''}${host ? '<button class="ev-btn-danger" id="ev-room-delete" type="button">Удалить комнату</button>' : ''}</div>${spectators.length ? `<div class="ev-hint">Наблюдают: ${spectators.map(person => escapeHtml(person.name)).join(', ')}</div>` : ''}`;
      wrap.querySelector('#ev-room-menu-back')?.addEventListener('click', () => void closeEventRoom(mode));
      wrap.querySelector('#ev-room-lock')?.addEventListener('click', () => setDoc(eventRoomRef(mode), { joinLocked:!room.joinLocked, updatedAtLocal:new Date().toISOString(), updatedAt:serverTimestamp() }, { merge:true }));
      wrap.querySelector('#ev-room-host')?.addEventListener('change', event => {
        const player = players.find(row => row.key === event.target.value);
        if (player && confirm(`Передать права ведущего пользователю «${player.name}»?`)) void setDoc(eventRoomRef(mode), { hostKey:player.key, hostName:player.name, hostUid:String(player.ownerUid || ''), updatedAtLocal:new Date().toISOString(), updatedAt:serverTimestamp() }, { merge:true });
      });
      wrap.querySelector('#ev-room-kick')?.addEventListener('change', event => {
        const player = players.find(row => row.key === event.target.value);
        if (player && confirm(`Удалить игрока «${player.name}» из лобби?`)) {
          const nextPlayers = players.filter(row => row.key !== player.key);
          void setDoc(eventRoomRef(mode), { players:nextPlayers, memberUids:nextPlayers.map(row => String(row.ownerUid || '')).filter(Boolean), updatedAtLocal:new Date().toISOString(), updatedAt:serverTimestamp() }, { merge:true });
        }
      });
      wrap.querySelector('#ev-room-delete')?.addEventListener('click', async () => {
        if (!confirm(`Полностью удалить комнату «${room?.title || 'без названия'}»?`)) return;
        await deleteDoc(eventRoomRef(mode));
        await unregisterEventRoom(mode, room?.id);
        setEventRoom(mode, '');
        render();
      });
      appEl.prepend(wrap);
    }

    function saveEventUiPreferences() {
      try {
        localStorage.setItem(EVENT_UI_PREFS_KEY, JSON.stringify({
          activeMode,
          activeStage,
          activeSeason,
          activeEndingPeriod,
          predictionYear,
          predictionSeason,
          guessFilters: guessGameState?.weekly?.original || guessFilters,
          bestWorstFilters,
          blindSettings: blindTierState?.settings || savedEventUiPreferences.blindSettings || null,
          blindTierFilters,
          whoAmISettings: whoAmISettingsDraft
        }));
      } catch (_) {}
    }

    const ENDING_PERIOD_META = {
      h1: { label: 'I полугодие', seasons: ['winter', 'spring'] },
      h2: { label: 'II полугодие', seasons: ['summer', 'fall'] }
    };

    function endingPeriodKey(period = activeEndingPeriod) {
      return `ending_${CURRENT_EVENT_YEAR}_${period}`;
    }

    function endingPeriodPool(period = activeEndingPeriod) {
      const seasons = ENDING_PERIOD_META[period]?.seasons || ENDING_PERIOD_META.h1.seasons;
      return openings
        .filter(row => row.type === 'ED' && Number(row.year) === CURRENT_EVENT_YEAR && seasons.includes(row.season))
        .sort((a, b) => compareNatural(getOpeningTitle(a), getOpeningTitle(b)));
    }

    function endingPeriodState(period = activeEndingPeriod) {
      const key = endingPeriodKey(period);
      const source = seasonDocs.get(key) || {};
      const allIds = endingPeriodPool(period).map(row => String(row.id));
      const hasSavedSelection = Array.isArray(source.selectedOpeningIds);
      const slots = Array.isArray(source.allowedNicknames) ? source.allowedNicknames.slice() : [];
      // Older ED rosters saved the three OP defaults as their first three slots.
      if (!source.endingParticipantSlotsCustomized && FIXED_PARTICIPANTS.every((name, idx) =>
        normalizeNickname(slots[idx]) === normalizeNickname(name))) {
        slots[ENDING_FIXED_PARTICIPANTS.length] = '';
      }
      return {
        ...source,
        key,
        eventKind: 'ending-year',
        type: 'ED',
        year: CURRENT_EVENT_YEAR,
        period,
        selectedOpeningIds: (hasSavedSelection ? source.selectedOpeningIds : []).map(String).filter(id => allIds.includes(id)),
        allowedNicknames: cleanParticipantSlots(slots, ENDING_FIXED_PARTICIPANTS),
        semifinalOpeningIds: Array.isArray(source.semifinalOpeningIds) ? source.semifinalOpeningIds.map(String) : []
      };
    }

    function endingBasketState(period = activeEndingPeriod) {
      const key = endingPeriodKey(period);
      const raw = eventBasket[key] || {};
      return {
        key,
        eventKind: 'ending-year',
        type: 'ED',
        year: CURRENT_EVENT_YEAR,
        period,
        target: [10, 15, 20].includes(Number(raw.target)) ? Number(raw.target) : 15,
        buckets: normalizeBasketBuckets(raw.buckets)
      };
    }

    function saveEndingBasketState(period, patch = {}) {
      const current = endingBasketState(period);
      eventBasket[current.key] = {
        ...eventBasket[current.key],
        ...current,
        ...patch,
        buckets: normalizeBasketBuckets(patch.buckets || current.buckets),
        updatedAtLocal: new Date().toISOString()
      };
      saveEventBasket();
    }

    function moveEndingBasketItem(period, openingId, bucket) {
      if (!['unassigned', 'guaranteed', 'variable'].includes(bucket)) return;
      const state = endingBasketState(period);
      const buckets = normalizeBasketBuckets(state.buckets);
      Object.keys(buckets).forEach(key => { buckets[key] = buckets[key].filter(id => id !== String(openingId)); });
      buckets[bucket].push(String(openingId));
      saveEndingBasketState(period, { buckets });
    }

    function endingRatingsFor(state, openingId = '') {
      return eventRatings.filter(row =>
        row.eventKind === 'ending-year' &&
        String(row.periodKey || row.seasonKey || '') === state.key &&
        (!openingId || String(row.openingId || '') === String(openingId))
      );
    }

    function endingManualPeriod(state) {
      return state.year === 2026 && state.period === 'h1';
    }

    function endingActor(state) {
      if (isAdmin()) return null;
      const slot = Math.max(0, Math.min(14, guestSlot - 1));
      const nickname = String(state.allowedNicknames[slot] || myName || '').trim();
      if (!nickname) return null;
      return { nickname, nicknameKey: normalizeNickname(nickname), slot: slot + 1 };
    }

    function endingScoreFor(state, openingId, nicknameKey = '') {
      const rows = endingRatingsFor(state, openingId);
      if (nicknameKey) return rows.find(row => normalizeNickname(row.nicknameKey || row.nickname) === normalizeNickname(nicknameKey)) || null;
      return rows.find(row => row.manualTotal === true) || null;
    }

    function endingTotalFor(state, openingId) {
      if (endingManualPeriod(state)) return Number(endingScoreFor(state, openingId)?.score || 0);
      return endingRatingsFor(state, openingId).reduce((sum, row) => sum + (Number.isFinite(Number(row.score)) ? Number(row.score) : 0), 0);
    }

    function endingRankedRows(state) {
      return state.selectedOpeningIds.map(id => ({
        id,
        opening: openingsById.get(String(id)),
        total: endingTotalFor(state, id),
        votes: endingRatingsFor(state, id).filter(row => Number.isFinite(Number(row.score))).length
      })).filter(row => row.opening).sort((a, b) => b.total - a.total || compareNatural(getOpeningTitle(a.opening), getOpeningTitle(b.opening)));
    }

    function endingPeriodSwitchMarkup(state) {
      return `<section class="ev-stage-layout ev-ending-layout">
        <aside class="ev-years">
          <div class="ev-year-title">${CURRENT_EVENT_YEAR}</div>
          <div class="ev-season-buttons">
            ${Object.entries(ENDING_PERIOD_META).map(([key, meta]) => {
              const row = endingPeriodState(key);
              const basket = activeStage === 'basket' ? endingBasketState(key) : null;
              const progress = endingManualPeriod(row)
                ? { done: row.selectedOpeningIds.filter(id => endingScoreFor(row, id)).length, total: row.selectedOpeningIds.length }
                : ratingProgress(row);
              const detail = basket
                ? `${basketAllIds(basket).length} в корзине<br>${basket.buckets.guaranteed.length}/${basket.target} гарант · полугодие ${row.selectedOpeningIds.length}`
                : `${row.closed ? 'закрыто' : 'открыто'}<br>${row.selectedOpeningIds.length} ED · ${progress.done}/${progress.total || '—'}`;
              return `<button type="button" class="ev-season-btn ${key === state.period ? 'active' : ''} ${row.closed && !basket ? 'closed' : ''}" data-ending-period="${key}">
                <span>${meta.label}</span><span class="ev-season-meta">${detail}</span>
              </button>`;
            }).join('')}
          </div>
        </aside>
        <section class="ev-content" id="ev-ending-content"></section>
      </section>`;
    }

    function endingTrackLabel(opening, index) {
      const season = SEASON_LABEL[opening.season] || opening.season || '—';
      return `<span class="oc-profile-rank">${index + 1}</span><span class="ev-winner-name"><strong>${escapeHtml(getOpeningTitle(opening))}</strong><small>${escapeHtml(season)} ${opening.year} · ${escapeHtml((opening.performers || []).join(', ') || 'исполнитель не указан')}</small></span>`;
    }

    function renderEndingBasket(state) {
      if (!isAdmin()) return '<div class="ev-empty">Корзина доступна только админу.</div>';
      const basket = endingBasketState(state.period);
      const unassigned = basket.buckets.unassigned.length;
      const guaranteed = basket.buckets.guaranteed.length;
      const canConfirm = unassigned === 0 && guaranteed === basket.target;
      return `<div class="ev-content-head"><div><div class="ev-content-title">${ENDING_PERIOD_META[state.period].label} ${state.year}</div>
        <div class="ev-content-sub">Корзина полугодия · ${basketAllIds(basket).length} ED</div>
        <div class="ev-status-line ${canConfirm ? 'ok' : 'warn'}">${canConfirm ? 'Можно подтверждать набор.' : `Нужно: нераспределённых 0, гарантированных ${basket.target}. Сейчас ${unassigned} и ${guaranteed}.`}</div></div></div>
        <div class="ev-target-row"><span class="ev-hint">Количество гарантированных:</span>${[10,15,20].map(value => `<button class="ev-target-btn ${basket.target === value ? 'active' : ''}" data-ending-basket-target="${value}">${value}</button>`).join('')}</div>
        <div class="ev-basket-grid">${renderBasketColumn(basket, 'unassigned', 'Нераспределённая')}${renderBasketColumn(basket, 'guaranteed', 'Гарантированная')}${renderBasketColumn(basket, 'variable', 'Вариативная')}</div>
        <div class="ev-basket-confirm-row"><div class="ev-basket-status">После подтверждения гарантированные ED попадут в первый этап.</div><button class="ev-btn-main" id="ev-ending-confirm-basket" ${canConfirm ? '' : 'disabled'}>Подтвердить полугодие</button></div>`;
    }

    function renderEndingParticipants(state) {
      return endingManualPeriod(state) ? '' : renderParticipants(state);
    }

    function renderEndingManualScores(state) {
      return `<div class="ev-status-line warn">Специальный режим I полугодия 2026: вводятся готовые итоговые баллы без пользователей и комментариев.</div>
        <div class="ev-list ev-ending-score-list">${state.selectedOpeningIds.map((id, index) => {
          const opening = openingsById.get(String(id));
          if (!opening) return '';
          const saved = endingScoreFor(state, id);
          return `<article class="oc-season-op ev-ending-manual-row">${renderEventTrackIdentity(opening, index)}
            <label class="ev-ending-score-field"><span>Итоговые баллы</span><input type="number" min="0" step="0.01" data-ending-manual-score="${escapeHtml(id)}" value="${saved ? escapeHtml(saved.score) : ''}" ${isAdmin() ? '' : 'disabled'}></label>
            ${isAdmin() ? `<button type="button" class="ev-btn-secondary" data-ending-save-manual="${escapeHtml(id)}">Сохранить</button>` : ''}
          </article>`;
        }).join('')}</div>`;
    }

    function renderEndingParticipantScores(state) {
      const actor = endingActor(state);
      return `${!isAdmin() ? `<div class="ev-actions"><button class="ev-btn-secondary" id="ev-ending-rate-all" ${!actor || !state.selectedOpeningIds.length ? 'disabled' : ''}>Оценить все</button></div>` : ''}
        <div class="ev-mini-title" style="margin:4px 0 10px;">Эндинги полугодия</div>
        <div class="ev-list">
          ${state.selectedOpeningIds.length ? state.selectedOpeningIds.map((id, index) => renderOpeningRow(state, id, index)).join('') : '<div class="ev-empty">В этом полугодии пока нет ED для оценки.</div>'}
        </div>`;
    }

    function renderEndingRankTable(state, selectable = false) {
      const selected = new Set(state.semifinalOpeningIds);
      const rows = endingRankedRows(state);
      return `<section class="ev-winner-panel"><div class="ev-mini-title">Результаты полугодия</div><div class="ev-winner-list">${rows.map((row, index) =>
        `<label class="ev-winner-row ${selected.has(row.id) ? 'chosen' : ''}">
          ${endingTrackLabel(row.opening, index)}<span class="ev-winner-score">${row.total} б.${endingManualPeriod(state) ? '' : ` · ${row.votes}/15`}</span>
          ${selectable ? `<span class="ev-winner-btn"><input type="checkbox" aria-label="Выбрать ${escapeHtml(getOpeningTitle(row.opening))} в финал" data-ending-semifinal-id="${escapeHtml(row.id)}" ${selected.has(row.id) ? 'checked' : ''} ${isAdmin() ? '' : 'disabled'}></span>` : ''}</label>`
      ).join('') || '<div class="ev-empty">Результатов пока нет.</div>'}</div></section>`;
    }

    function renderEndingFirst(state) {
      const manual = endingManualPeriod(state);
      return `<div class="ev-content-head"><div><div class="ev-content-title">${ENDING_PERIOD_META[state.period].label} ${state.year}</div>
        <div class="ev-content-sub">Первый этап · ${state.closed ? 'полугодие закрыто' : 'полугодие открыто'} · ${state.selectedOpeningIds.length} ED</div>
        <div class="ev-status-line ${manual ? 'warn' : state.closed ? 'bad' : 'warn'}">${manual ? 'Готовые итоговые баллы за I полугодие 2026.' : state.closed ? 'Полугодие закрыто: оценка недоступна.' : 'Для оценки переключись в гостевой режим нужного участника.'}</div></div></div>
        ${renderEndingParticipants(state)}
        ${manual ? renderEndingManualScores(state) : renderEndingParticipantScores(state)}`;
    }

    function renderEndingSemi(state) {
      return `<div class="ev-content-head"><div><div class="ev-content-title">Полуфинал · ${ENDING_PERIOD_META[state.period].label} ${state.year}</div>
        <div class="ev-content-sub">Выбери эндинги, которые проходят в финал.</div></div>
        ${isAdmin() ? '<button class="ev-btn-main" type="button" id="ev-ending-save-semifinal">Сохранить финалистов</button>' : ''}</div>
        ${renderEndingRankTable(state, true)}`;
    }

    function renderEndingFinal(state) {
      const ids = state.semifinalOpeningIds.length ? state.semifinalOpeningIds : endingRankedRows(state).slice(0, 10).map(row => row.id);
      const rows = ids.map(id => ({ id, opening: openingsById.get(String(id)), total: endingTotalFor(state, id) }))
        .filter(row => row.opening).sort((a, b) => b.total - a.total);
      return `<div class="ev-content-head"><div><div class="ev-content-title">Финал · ${ENDING_PERIOD_META[state.period].label} ${state.year}</div>
        <div class="ev-content-sub">${state.semifinalOpeningIds.length ? 'Сохранённые финалисты' : 'Предварительный топ-10 по баллам'}</div></div></div>
        <section class="ev-winner-panel"><div class="ev-winner-list">${rows.map((row, index) => `<div class="ev-winner-row auto">${endingTrackLabel(row.opening, index)}<span class="ev-winner-score">${row.total} б.</span></div>`).join('') || '<div class="ev-empty">Финалисты пока не выбраны.</div>'}</div></section>`;
    }

    async function saveEndingPeriodPatch(state, patch) {
      await setDoc(doc(db, 'eventSeasons', state.key), {
        eventKind: 'ending-year', type: 'ED', year: state.year, period: state.period, periodKey: state.key,
        ...patch, updatedAt: serverTimestamp()
      }, { merge: true });
    }

    function bindEndingYearEvents(state) {
      appEl.querySelectorAll('[data-ending-period]').forEach(button => button.addEventListener('click', () => {
        activeEndingPeriod = button.dataset.endingPeriod === 'h2' ? 'h2' : 'h1';
        render();
      }));
      appEl.querySelectorAll('[data-ending-basket-target]').forEach(button => button.addEventListener('click', () => {
        saveEndingBasketState(state.period, { target: Number(button.dataset.endingBasketTarget) });
      }));
      appEl.querySelectorAll('[data-ending-basket-move]').forEach(button => button.addEventListener('click', () => {
        moveEndingBasketItem(state.period, button.dataset.id, button.dataset.endingBasketMove);
      }));
      appEl.querySelector('#ev-ending-confirm-basket')?.addEventListener('click', async () => {
        const basket = endingBasketState(state.period);
        if (basket.buckets.unassigned.length || basket.buckets.guaranteed.length !== basket.target) return;
        await saveEndingPeriodPatch(state, {
          selectedOpeningIds: basket.buckets.guaranteed.slice(0, basket.target),
          basketTarget: basket.target,
          semifinalOpeningIds: []
        });
        activeStage = 'first';
      });
      appEl.querySelector('#ev-ending-save-participants')?.addEventListener('click', async () => {
        const slots = Array.from({ length: 15 }, (_, index) => String(appEl.querySelector(`[data-ending-slot="${index}"]`)?.value || '').trim());
        await saveEndingPeriodPatch(state, { allowedNicknames: slots, endingParticipantSlotsCustomized: true });
      });
      appEl.querySelectorAll('[data-ending-save-manual]').forEach(button => button.addEventListener('click', async () => {
        const openingId = button.dataset.endingSaveManual;
        const input = appEl.querySelector(`[data-ending-manual-score="${CSS.escape(openingId)}"]`);
        const score = Number(input?.value);
        if (!Number.isFinite(score) || score < 0) return;
        await setDoc(doc(db, 'eventRatings', `${state.key}__manual__${openingId}`), {
          eventKind: 'ending-year', manualTotal: true, stage: 'first', periodKey: state.key, seasonKey: state.key,
          year: state.year, period: state.period, openingId, nickname: '', nicknameKey: '__manual__', score, comment: '',
          updatedAt: serverTimestamp()
        }, { merge: true });
      }));
      appEl.querySelectorAll('[data-participant-review]').forEach(button => button.addEventListener('click', () => {
        const participant = getParticipantRatingProgress(state)[Number(button.dataset.participantReview)];
        if (participant) openParticipantReviewModal(state, participant);
      }));
      appEl.querySelector('#ev-ending-rate-all')?.addEventListener('click', () => {
        if (endingActor(state)) openEvaluator(state, state.selectedOpeningIds, 0);
      });
      appEl.querySelectorAll('[data-rate-id]').forEach(button => button.addEventListener('click', () => {
        openEvaluator(state, state.selectedOpeningIds, state.selectedOpeningIds.indexOf(String(button.dataset.rateId)));
      }));
      appEl.querySelector('#ev-ending-save-semifinal')?.addEventListener('click', async () => {
        const ids = [...appEl.querySelectorAll('[data-ending-semifinal-id]:checked')].map(input => String(input.dataset.endingSemifinalId));
        await saveEndingPeriodPatch(state, { semifinalOpeningIds: ids });
      });
    }

    async function renderAnnualEndingFinal() {
      const key = endingPeriodKey('final');
      const state = seasonDocs.get(key);
      const admin = isAdmin();
      const uid = personalEventUid();
      const candidates = [...new Set(['h1', 'h2'].flatMap(period => endingPeriodState(period).semifinalOpeningIds))]
        .filter(id => openingsById.get(id)?.type === 'ED');
      const root = document.createElement('div');
      appEl.replaceChildren(root);
      root.textContent = 'Загрузка финала…';
      const profiles = admin ? await (await import('./events-admin-participants.js?v=ed-final1')).loadProfiles() : new Map();
      if (!root.isConnected) return;
      const people = [...profiles.values()].filter(row => row.authUid).map(row => row.nickname || row.nicknameKey || row.id)
        .sort(compareNatural);
      mountEndingFinal({ root, state, candidates, people, uid, admin, votes: eventRatings, tracks: openingsById,
        identity: renderEventTrackIdentity, escape: escapeHtml, year: CURRENT_EVENT_YEAR, key,
        async configure(ids, chosen, closed) {
          if (!isAdmin() || !ids.length) throw Error('Для открытия финала выбери финалистов.');
          const ref = doc(db, 'eventSeasons', key);
          if (closed) {
            await setDoc(ref, { closed: true, updatedAt: serverTimestamp() }, { merge: true });
            return;
          }
          const bindings = new Map();
          for (const name of chosen) {
            const nicknameKey = normalizeNickname(name);
            const profile = profiles.get(nicknameKey);
            if (!profile?.authUid) throw Error('Нет привязанного аккаунта у ' + name + '. Проверь ник или обнови страницу.');
            bindings.set(profile.authUid, { nickname: profile.nickname || name, nicknameKey, authUid: profile.authUid });
          }
          const participantBindings = [...bindings.values()];
          if (!participantBindings.length) throw Error('Отметь хотя бы одного участника.');
          await setDoc(ref, { eventKind: 'ending-year', type: 'ED', period: 'final', year: CURRENT_EVENT_YEAR,
            closed: false, selectedOpeningIds: ids, participantBindings,
            allowedNicknames: participantBindings.map(row => row.nickname), updatedAt: serverTimestamp()
          }, { merge: true });
        },
        async submit(ballot) {
          if (!uid || uid !== personalEventUid()) throw Error('Войди в свой аккаунт.');
          await runTransaction(db, async tx => {
            const live = (await tx.get(doc(db, 'eventSeasons', key))).data();
            const person = live?.participantBindings?.find(p => p.authUid === uid);
            if (!person || live.closed || !completeBallot(live.selectedOpeningIds, ballot)) {
              throw Error('Проверь приглашение и состав финала.');
            }
            tx.set(doc(db, 'eventRatings', key + '__' + uid), {
              ...ballot, ownerUid: uid, nickname: person.nickname, nicknameKey: person.nicknameKey,
              eventKind: 'ending-year', stage: 'final', period: 'final', seasonKey: key,
              year: CURRENT_EVENT_YEAR, updatedAt: serverTimestamp()
            });
          });
        }
      });
    }

    function renderEndingYearEvent() {
      const invited = seasonDocs.get(endingPeriodKey('final'))?.participantBindings?.some(p => p.authUid === personalEventUid());
      if (activeStage === 'final' && (isAdmin() || invited)) {
        void renderAnnualEndingFinal().catch(error => {
          console.error(error);
          if (activeMode === 'endingrating' && activeStage === 'final') appEl.textContent = 'Не удалось открыть финал. Обнови страницу.';
        });
        return;
      }
      if (isGuest()) {
        if (invited && !findGuestEndingStates().length) {
          appEl.innerHTML = '<section class="ev-panel-head"><h2>Ты приглашён в финал эндингов года</h2><button class="ev-btn-main" data-enter-final>Перейти в финал</button></section>';
          appEl.querySelector('[data-enter-final]').onclick = () => { activeStage = 'final'; render(); };
        } else renderGuestStage();
        return;
      }
      const state = endingPeriodState();
      appEl.innerHTML = `<section class="ev-panel-head"><div><div class="ev-section-label">${escapeHtml(STAGE_LABEL[activeStage])}</div>
        <h2>${CURRENT_EVENT_YEAR} · ${activeStage === 'basket' ? 'отбор ED для полугодия' : 'отбор эндингов по полугодиям'}</h2>
        <div class="ev-hint">Только ED. I полугодие: Зима + Весна. II полугодие: Лето + Осень. Первые два места по умолчанию занимают Egortos и Кофа.</div></div></section>
        ${endingPeriodSwitchMarkup(state)}`;
      const content = appEl.querySelector('#ev-ending-content');
      if (activeStage === 'basket') content.innerHTML = renderEndingBasket(state);
      else if (activeStage === 'first') content.innerHTML = renderEndingFirst(state);
      else if (activeStage === 'semi') content.innerHTML = renderEndingSemi(state);
      else content.innerHTML = renderEndingFinal(state);
      bindEndingYearEvents(state);
    }

    function tournamentEventSnapshot() {
      return {
        entries: tournamentEntries,
        userProfiles,
        currentUser: { uid: personalEventUid(), nickname: myName }
      };
    }

    function renderTournamentsEvent() {
      if (!tournamentsMounted) {
        appEl.innerHTML = '';
        tournamentsMounted = true;
        window.OC_TOURNAMENTS.mount(tournamentEventSnapshot);
      }
    }

    function render() {
      saveEventUiPreferences();
      if (!canAccessMode(activeMode)) activeMode = defaultAccessibleMode();
      syncEventData();
      updateAccessUi();
      if ((activeMode !== 'tournaments' || !hasAccess()) && tournamentsMounted) {
        window.OC_TOURNAMENTS.unmount();
        tournamentsMounted = false;
      }
      document.querySelectorAll('.ev-mode-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.mode === activeMode));
      document.querySelectorAll('.ev-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.stage === activeStage));
      stageTabs?.classList.toggle('hidden', !['rating', 'endingrating'].includes(activeMode));
      const invitePreview = Boolean(INITIAL_EVENT_ROOM_INVITE && inviteAdmissionState === 'checking');
      if (!hasAccess() && !invitePreview) {
        appEl.innerHTML = '<div class="ev-empty">Введите пароль, чтобы открыть страницу ивентов.</div>';
        return;
      }
      if (eventDataReady && !INITIAL_EVENT_ROOM_INVITE) {
        const pending = [...eventDataSubscriptions.values()];
        if (pending.some(item => item.error)) {
          appEl.innerHTML = '<div class="ev-empty">Не удалось загрузить данные раздела. Обновите страницу, чтобы повторить.</div>';
          return;
        }
        if (pending.some(item => !item.ready)) {
          appEl.innerHTML = '<div class="ev-empty" role="status">Загружаю данные раздела…</div>';
          return;
        }
      }
      if (activeMode === 'tournaments') {
        renderTournamentsEvent();
        return;
      }
      if (activeMode === 'endingrating') {
        renderEndingYearEvent();
        return;
      }
      if (activeMode === 'guess') {
        renderGuessBuilder();
        return;
      }
      if (['bestworst', 'codenames', 'whoami'].includes(activeMode)) updateRoomActivity(activeMode);
      if (activeMode === 'bestworst') {
        if (!eventRoomId('bestworst')) {
          renderEventRoomBrowser('bestworst', 'Угадай лучшее / худшее', 'Параллельные игровые комнаты.', bestWorstRooms, isAdmin());
          return;
        }
        renderBestWorstEvent();
        addEventRoomMenuButton('bestworst');
        return;
      }
      if (activeMode === 'predictions') {
        renderPredictionsEvent();
        return;
      }
      if (activeMode === 'codenames') {
        if (!eventRoomId('codenames')) {
          renderEventRoomBrowser('codenames', 'Codenames по OP/ED', 'Командные игры идут независимо друг от друга.', codenamesRooms, isAdmin());
          return;
        }
        renderCodenamesEvent();
        addEventRoomMenuButton('codenames');
        return;
      }
      if (activeMode === 'blindtier') {
        renderBlindTier();
        return;
      }
      if (activeMode === 'whoami') {
        if (!eventRoomId('whoami')) {
          renderEventRoomBrowser('whoami', 'Кто я?', 'Выбери комнату, за которой хочешь следить.', whoAmIRooms, true);
          return;
        }
        renderWhoAmI();
        addEventRoomMenuButton('whoami');
        return;
      }
      if (isGuest()) {
        renderGuestStage();
        return;
      }
      if (activeStage === 'basket') renderBasketStage();
      else if (activeStage === 'first') renderFirstStage();
      else if (activeStage === 'semi') renderSemiStage();
      else renderPlaceholder(activeStage);
    }


    const gameNameCache = new Map();
    function guessUniqueValues(field) {
      if (gameNameCache.has(field)) return gameNameCache.get(field);
      const values = [];
      const seen = new Set();
      openings.forEach(opening => {
        const raw = opening?.[field];
        const list = Array.isArray(raw) ? raw : [raw];
        list.forEach(value => {
          const text = String(value || '').trim();
          const key = text.toLocaleLowerCase('ru');
          if (!text || seen.has(key)) return;
          seen.add(key);
          values.push(text);
        });
      });
      values.sort(compareNatural);
      gameNameCache.set(field, values);
      return values;
    }

    function guessUserOptions() {
      const byKey = new Map();
      const add = (nickname, nicknameKey, avatar = '') => {
        const display = String(nickname || nicknameKey || '').trim();
        const key = normalizeNickname(nicknameKey || display);
        if (!display || !key) return;
        const current = byKey.get(key) || {};
        byKey.set(key, {
          key,
          nickname: String(current.nickname || display).trim(),
          avatar: String(current.avatar || avatar || '').trim()
        });
      };
      userProfiles.forEach(profile => add(profile.nickname || profile.displayName || profile.id, profile.nicknameKey || profile.id, profile.avatar));
      mainRatings.forEach(rating => add(rating.nickname || rating.nicknameKey, rating.nicknameKey, rating.avatar));
      return [...byKey.values()].sort((a, b) => compareNatural(a.nickname, b.nickname));
    }

    function gameExcludedEntityOptions(selected = []) {
      return normalizeGameExclusions({ excludedEntities: selected }).map(token =>
        `<option value="${escapeHtml(token)}" selected>${escapeHtml(token)}</option>`
      ).join('');
    }

    function openingHasExcludedEntity(opening, selected = []) {
      if (!selected?.length) return false;
      const exclusions = new Set(normalizeGameExclusions({ excludedEntities:selected }));
      if (!exclusions.size) return false;
      return GAME_ENTITY_GROUPS.some(group => (opening?.[group.field] || []).some(value => exclusions.has(`${group.kind}::${value}`)));
    }

    function bindGameExclusionSelect(selector, onChange, root = document) {
      const select = root.querySelector(selector);
      if (select) bindExclusions(select, guessUniqueValues, onChange);
    }

    function guessContentFlags(mode) {
      const normalized = ['default', 'chinese', 'movie', 'shortened', 'chinese-movie', 'chinese-shortened', 'movie-shortened', 'all'].includes(mode) ? mode : 'all';
      return {
        showChinese: ['chinese', 'chinese-movie', 'chinese-shortened', 'all'].includes(normalized),
        showMovie: ['movie', 'chinese-movie', 'movie-shortened', 'all'].includes(normalized),
        showShortened: ['shortened', 'chinese-shortened', 'movie-shortened', 'all'].includes(normalized)
      };
    }

    function guessCompare(value, cmp, target) {
      if (!Number.isFinite(value) || !Number.isFinite(target)) return false;
      if (cmp === 'gt') return value > target;
      if (cmp === 'eq') return Math.abs(value - target) < 0.0001;
      if (cmp === 'lte') return value <= target;
      if (cmp === 'lt') return value < target;
      return value >= target;
    }

    function getGuessScoreConditions() {
      const rows = [
        { metric: 'score', cmp: guessFilters.scoreOverallCmp, raw: guessFilters.scoreOverallValue },
        { metric: 'songScore', cmp: guessFilters.scoreSongCmp, raw: guessFilters.scoreSongValue },
        { metric: 'visualScore', cmp: guessFilters.scoreVisualCmp, raw: guessFilters.scoreVisualValue }
      ];
      return rows.map(row => {
        const raw = String(row.raw ?? '').trim();
        if (!raw) return null;
        const target = Number(raw);
        if (!Number.isFinite(target)) return null;
        return {
          metric: row.metric,
          cmp: ['gte', 'gt', 'eq', 'lte', 'lt'].includes(row.cmp) ? row.cmp : 'gte',
          target
        };
      }).filter(Boolean);
    }

    function buildGuessRatingContext() {
      const selectedUsers = new Set((guessFilters.users || []).map(normalizeNickname).filter(Boolean));
      const allRatingUsers = new Set();
      mainRatings.forEach(rating => {
        const userKey = normalizeNickname(rating.nicknameKey || rating.nickname || '');
        if (userKey) allRatingUsers.add(userKey);
      });
      const allUsersSelected = !selectedUsers.size || (allRatingUsers.size > 0 && [...allRatingUsers].every(key => selectedUsers.has(key)));
      const valuesByOpening = new Map();
      mainRatings.forEach(rating => {
        const openingId = String(rating.openingId || '');
        const userKey = normalizeNickname(rating.nicknameKey || rating.nickname || '');
        if (!openingId) return;
        if (selectedUsers.size && !selectedUsers.has(userKey)) return;
        if (!valuesByOpening.has(openingId)) {
          valuesByOpening.set(openingId, { score: [], songScore: [], visualScore: [], rows: [], ratingCount: 0 });
        }
        const bucket = valuesByOpening.get(openingId);
        const normalizedRow = {};
        bucket.ratingCount += 1;
        ['score', 'songScore', 'visualScore'].forEach(metric => {
          const rawValue = rating[metric];
          if (rawValue === null || rawValue === undefined || rawValue === '') return;
          const value = Number(rawValue);
          if (!Number.isFinite(value)) return;
          bucket[metric].push(value);
          normalizedRow[metric] = value;
        });
        bucket.rows.push(normalizedRow);
      });
      return { selectedUsers, allUsersSelected, valuesByOpening };
    }

    function guessRatingConditionsMatch(openingId, context) {
      const bucket = context.valuesByOpening.get(String(openingId));
      if (!bucket || !bucket.ratingCount) return false;
      const conditions = getGuessScoreConditions();
      if (!conditions.length) return true;
      if (context.allUsersSelected) {
        const results = conditions.map(condition => {
          const values = bucket[condition.metric] || [];
          if (!values.length) return false;
          const average = values.reduce((sum, value) => sum + value, 0) / values.length;
          return guessCompare(average, condition.cmp, condition.target);
        });
        return guessFilters.scoreLogic === 'or' ? results.some(Boolean) : results.every(Boolean);
      }
      return (bucket.rows || []).some(row => {
        const results = conditions.map(condition => guessCompare(Number(row[condition.metric]), condition.cmp, condition.target));
        return guessFilters.scoreLogic === 'or' ? results.some(Boolean) : results.every(Boolean);
      });
    }

    function guessFieldsMatch(fields, needle) {
      if (normalizeGuessAnswer(fields.join(' ')).includes(needle)) return true;
      const compact = guessSearchKey(needle);
      return Boolean(compact) && fields.some(field => guessSearchKey(field).includes(compact));
    }

    function guessOpeningMatches(opening, ratingContext = null) {
      const search = normalizeGuessAnswer(guessFilters.search || '');
      if (search) {
        const fields = [
          ...getOpeningSearchTitles(opening),
          ...(opening.studios || []),
          ...(opening.directors || []),
          ...(opening.performers || []),
          ...(opening.franchises || [])
        ];
        if (!guessFieldsMatch(fields, search)) return false;
      }
      if (guessFilters.type && opening.type !== guessFilters.type) return false;
      if (!openingInSeasonRange(opening, guessFilters)) return false;
      if (openingHasExcludedEntity(opening, guessFilters.excludedEntities)) return false;
      if (guessFilters.answerTarget === 'franchise' && !(opening.franchises || []).some(value => String(value || '').trim())) return false;

      const content = guessContentFlags(guessFilters.content);
      if (!content.showChinese && opening.isChinese) return false;
      if (!content.showMovie && opening.isMovie) return false;
      if (!content.showShortened && opening.isShortened) return false;

      if (guessFilters.source === 'ratings') {
        const context = ratingContext || buildGuessRatingContext();
        if (!guessRatingConditionsMatch(opening.id, context)) return false;
      }
      return true;
    }

    function getGuessCandidates() {
      const ratingContext = guessFilters.source === 'ratings' ? buildGuessRatingContext() : null;
      return dedupeSameSongRows(guessShuffle(openings.filter(opening => guessOpeningMatches(opening, ratingContext) && !!getGuessPlaybackSource(opening))));
    }

    function guessShuffle(rows) {
      const out = [...rows];
      for (let idx = out.length - 1; idx > 0; idx -= 1) {
        const swapIdx = Math.floor(Math.random() * (idx + 1));
        [out[idx], out[swapIdx]] = [out[swapIdx], out[idx]];
      }
      return out;
    }

    function getGuessAnswerForOpening(openingId) {
      return (guessGameState?.answers || []).find(answer => String(answer.openingId) === String(openingId)) || null;
    }

    function renderGuessResultCard(opening, index) {
      const image = opening.image
        ? `<img class="oc-track-image"${coverPositionAttribute(opening)} src="${escapeHtml(opening.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" />`
        : escapeHtml(opening.type || 'OP');
      const season = SEASON_LABEL[opening.season] || opening.season || 'сезон не указан';
      const studio = (opening.studios || []).slice(0, 2).join(', ') || 'студия не указана';
      const answer = getGuessAnswerForOpening(opening.id);
      const stateClass = answer ? (answer.correct ? 'correct' : 'wrong') : '';
      const status = answer
        ? `<div class="ev-guess-result-status ${stateClass}">${answer.correct ? '✓ Угадано' : '✕ Не угадано'}</div>`
        : '';
      return `
        <article class="ev-guess-result ${stateClass}">
          <div class="ev-guess-result-thumb">${image}</div>
          <div>
            <div class="ev-guess-result-title">${index + 1}. ${escapeHtml(getMixedOpeningTitle(opening, !guessFilters.type))}</div>
            <div class="ev-guess-result-meta">${escapeHtml(opening.type)} · ${escapeHtml(opening.year ?? '—')} · ${escapeHtml(season)}<br>${escapeHtml(studio)}</div>
            ${status} ${animeLinks(opening)}
          </div>
        </article>
      `;
    }

    function guessClamp(value, min, max, fallback) {
      const number = Number(value);
      return Math.max(min, Math.min(max, Number.isFinite(number) ? number : fallback));
    }

    function resetGuessGame(clearSelection = false) {
      stopGuessPlayback();
      guessGameState = null;
      if (guessGameEl) {
        guessGameEl.classList.add('hidden');
        guessGameEl.innerHTML = '';
      }
      if (clearSelection) {
        guessResultIds = [];
        guessMessage = '';
      }
    }

    function guessTitleCatalog() {
      const byKey = new Map();
      const titleOpenings = guessFilters.type
        ? openings.filter(opening => opening.type === guessFilters.type)
        : openings;
      titleOpenings.forEach(opening => {
        const title = getMixedOpeningTitle(opening, !guessFilters.type).trim();
        const key = normalizeGuessAnswer(title);
        if (!title || !key || byKey.has(key)) return;
        byKey.set(key, title);
      });
      return [...byKey.values()].sort(compareNatural);
    }

    // Keep display labels and game IDs intact. Only search ignores separators.
    function guessSearchKey(value) {
      return normalizeGuessAnswer(value).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
    }

    let guessSearchIndex;
    function guessSuggestions() {
      const mode = [guessFilters.answerTarget, guessFilters.type].join(':');
      if (guessSearchIndex?.source === openings && guessSearchIndex.mode === mode) return guessSearchIndex;
      const byTitle = new Map(), spellings = new Map();
      function add(value, labels) {
        const key = normalizeGuessAnswer(value);
        if (!key) return;
        if (!byTitle.has(key)) byTitle.set(key, { value, labels: new Map() });
        const item = byTitle.get(key);
        for (const label of [value, ...labels]) {
          const raw = normalizeGuessAnswer(label);
          if (!raw || item.labels.has(raw)) continue;
          const compact = guessSearchKey(raw);
          item.labels.set(raw, compact);
          // Different spellings can mean different seasons (Кэйон! / Кэйон!!).
          if (compact && !spellings.has(compact)) spellings.set(compact, raw);
          else if (compact && spellings.get(compact) !== raw) spellings.set(compact, null);
        }
      }
      if (guessFilters.answerTarget === 'franchise') {
        for (const value of guessFranchiseCatalog()) add(value, []);
      } else {
        for (const opening of openings) {
          if (guessFilters.type && opening.type !== guessFilters.type) continue;
          const labels = getOpeningSearchTitles(opening);
          if (opening.sameSongTitle) labels.push(opening.sameSongTitle);
          add(getMixedOpeningTitle(opening, !guessFilters.type).trim(), labels);
        }
      }
      const items = [...byTitle.values()].sort((a,b) => compareNatural(a.value,b.value));
      guessSearchIndex = { source: openings, mode, items, spellings };
      return guessSearchIndex;
    }

    function matchingGuessSuggestions(query) {
      const needle = normalizeGuessAnswer(query);
      if (!needle) return [];
      const compact = guessSearchKey(needle);
      const ranked = Array.from({ length: 6 }, () => []);
      for (const item of guessSuggestions().items) {
        let rank = ranked.length;
        for (const [label, key] of item.labels) {
          if (label === needle) { rank = 0; break; }
          if (compact && key === compact) rank = Math.min(rank, 1);
          else if (label.startsWith(needle)) rank = Math.min(rank, 2);
          else if (compact && key.startsWith(compact)) rank = Math.min(rank, 3);
          else if (label.includes(needle)) rank = Math.min(rank, 4);
          else if (compact && key.includes(compact)) rank = Math.min(rank, 5);
        }
        if (rank < ranked.length && ranked[rank].length < 8) ranked[rank].push(item);
      }
      return ranked.flat().slice(0, 8);
    }

    function guessFranchiseCatalog() {
      const byKey = new Map();
      openings.forEach(opening => {
        (opening.franchises || []).forEach(value => {
          const title = String(value || '').trim();
          const key = normalizeGuessAnswer(title);
          if (!title || !key || byKey.has(key)) return;
          byKey.set(key, title);
        });
      });
      return [...byKey.values()].sort(compareNatural);
    }

    function guessAnswerCatalog() {
      return guessFilters.answerTarget === 'franchise' ? guessFranchiseCatalog() : guessTitleCatalog();
    }

    function sameSongKey(opening) {
      const groupId = String(opening?.sameSongGroupId || '').trim();
      return groupId ? 'song:' + groupId : 'opening:' + String(opening?.id || '');
    }

    function sameSongMembers(opening) {
      const groupId = String(opening?.sameSongGroupId || '').trim();
      return groupId ? openings.filter(row => String(row.sameSongGroupId || '').trim() === groupId) : [opening].filter(Boolean);
    }

    function dedupeSameSongRows(rows) {
      const result = [];
      const seen = new Set();
      for (const opening of rows) {
        const key = sameSongKey(opening);
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(opening);
      }
      return result;
    }

    function normalizeGuessAnswer(value) {
      return String(value || '')
        .trim()
        .toLocaleLowerCase('ru')
        .replace(/ё/g, 'е')
        .replace(/[«»"']/g, '')
        .replace(/\s+/g, ' ');
    }

    function stripGuessVersion(value) {
      return normalizeGuessAnswer(value)
        .replace(/версия\s*(?:№|#)?\s*\d*/giu, ' ')
        .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, ' ')
        .replace(/\s*[-–—:,]\s*$/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function openingGuessLabels(opening) {
      if (guessFilters.answerTarget === 'franchise') {
        return [...new Set((opening?.franchises || []).map(value => String(value || '').trim()).filter(Boolean))];
      }
      const labels = sameSongMembers(opening).flatMap(member => getOpeningSearchTitles(member));
      if (!guessFilters.type) labels.unshift(getMixedOpeningTitle(opening, true));
      if (opening?.sameSongTitle) labels.unshift(getMixedOpeningTitle({ title: opening.sameSongTitle, type: opening.type }, !guessFilters.type));
      return [...new Set(labels.map(value => String(value || '').trim()).filter(Boolean))];
    }

    function getGuessCorrectDisplay(opening) {
      const labels = openingGuessLabels(opening);
      if (guessFilters.answerTarget === 'franchise') return labels.join(' / ') || 'Франшиза не указана';
      return opening?.sameSongTitle
        ? `${getMixedOpeningTitle({ title: opening.sameSongTitle, type: opening.type }, !guessFilters.type)} · звучала версия: ${getMixedOpeningTitle(opening, !guessFilters.type)}`
        : (labels[0] || getMixedOpeningTitle(opening, !guessFilters.type));
    }

    function acceptedGuessAnswers(opening) {
      return openingGuessLabels(opening).map(normalizeGuessAnswer).filter(Boolean);
    }

    function evaluateGuessAnswer(opening, answerValue) {
      const answer = normalizeGuessAnswer(answerValue);
      if (!answer) return { correct: false, exact: false, quality: 'wrong' };
      const labels = openingGuessLabels(opening);
      const normalizedLabels = labels.map(normalizeGuessAnswer).filter(Boolean);
      if (guessFilters.answerTarget === 'franchise' && normalizedLabels.includes(answer)) {
        return { correct: true, exact: true, quality: 'exact' };
      }
      const primary = normalizeGuessAnswer(getOpeningTitle(opening));
      const displayedPrimary = normalizeGuessAnswer(getMixedOpeningTitle(opening, !guessFilters.type));
      if (guessFilters.answerTarget === 'song' && (answer === primary || answer === displayedPrimary)) {
        return { correct: true, exact: true, quality: 'exact' };
      }
      if (guessFilters.answerTarget === 'song' && normalizedLabels.includes(answer)) {
        return { correct: true, exact: false, quality: 'accepted-alias' };
      }
      if (guessFilters.answerMode === 'manual') {
        const compact = guessSearchKey(answer);
        if (compact && normalizedLabels.some(label => guessSearchKey(label) === compact)
            && guessSuggestions().spellings.get(compact) !== null) {
          return { correct: true, exact: false, quality: 'accepted-alias' };
        }
      }
      if (guessFilters.answerTarget === 'song') {
        const versionLabels = labels.filter(label => /версия/iu.test(label));
        const answerBase = stripGuessVersion(answer);
        if (answerBase && versionLabels.some(label => stripGuessVersion(label) === answerBase)) {
          return { correct: true, exact: false, quality: 'accepted-version' };
        }
      }
      return { correct: false, exact: false, quality: 'wrong' };
    }

    function buildGuessOptions(opening) {
      const correct = openingGuessLabels(opening)[0] || getOpeningTitle(opening);
      if (guessGameState?.weekly) {
        const seed = guessGameState.weekly.key + opening.id;
        const accepted = new Set(acceptedGuessAnswers(opening).map(stripGuessVersion));
        const candidates = guessAnswerCatalog().filter(value => !accepted.has(stripGuessVersion(value)));
        const picked = [correct];
        while (picked.length < 4 && candidates.length) {
          const index = Math.floor(fraction(seed + picked.length) * candidates.length);
          picked.push(candidates.splice(index, 1)[0]);
        }
        return picked.sort((a, b) => fraction(seed + a) - fraction(seed + b));
      }
      const distractors = guessShuffle(guessAnswerCatalog().filter(value => !evaluateGuessAnswer(opening, value).correct)).slice(0, 3);
      return guessShuffle([correct, ...distractors]);
    }

    function buildGuessWave(index = 0) {
      return Array.from({ length: 48 }, (_, barIndex) => {
        const height = 18 + ((barIndex * 37 + index * 19) % 75);
        const delay = -((barIndex * 41) % 620);
        return `<span style="--bar-height:${height}%;--bar-delay:${delay}ms"></span>`;
      }).join('');
    }

    function getYouTubeVideoId(value) {
      const href = safeUrl(value);
      if (!href) return '';
      try {
        const url = new URL(href);
        const host = url.hostname.replace(/^www\./, '').toLowerCase();
        if (host === 'youtu.be') return String(url.pathname.split('/').filter(Boolean)[0] || '').trim();
        if (!host.endsWith('youtube.com')) return '';
        if (url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/embed/') || url.pathname.startsWith('/live/')) {
          return String(url.pathname.split('/').filter(Boolean)[1] || '').trim();
        }
        return String(url.searchParams.get('v') || '').trim();
      } catch (_) {
        return '';
      }
    }

    function getGuessPlaybackSources(opening) {
      const urls = [opening?.link, ...getAltLinks(opening?.id).map(link => link.url)].map(safeUrl).filter(Boolean);
      const sources = [];
      const seen = new Set();
      const add = source => {
        if (!source || seen.has(source.key)) return;
        seen.add(source.key);
        sources.push(source);
      };
      urls.forEach(url => {
        const directType = getDirectVideoType(url);
        if (directType) add({ kind: 'direct', url, mime: directType, key: `direct:${url}` });
      });
      urls.forEach(url => {
        const videoId = getYouTubeVideoId(url);
        if (videoId) add({ kind: 'youtube', url, videoId, key: `youtube:${videoId}` });
      });
      return sources;
    }

    function getGuessPlaybackSource(opening) {
      const openingId = String(opening?.id || '');
      return guessValidatedOpeningSources.get(openingId) || getGuessPlaybackSources(opening)[0] || null;
    }

    function ensureYouTubeIframeApi() {
      if (window.YT?.Player) return Promise.resolve(window.YT);
      if (guessYouTubeApiPromise) return guessYouTubeApiPromise;
      guessYouTubeApiPromise = new Promise((resolve, reject) => {
        const previousReady = window.onYouTubeIframeAPIReady;
        let settled = false;
        const finish = () => {
          if (settled || !window.YT?.Player) return;
          settled = true;
          resolve(window.YT);
        };
        window.onYouTubeIframeAPIReady = () => {
          try { if (typeof previousReady === 'function') previousReady(); } catch (_) {}
          finish();
        };
        if (!document.querySelector('script[data-ev-youtube-api]')) {
          const script = document.createElement('script');
          script.src = 'https://www.youtube.com/iframe_api';
          script.async = true;
          script.dataset.evYoutubeApi = '1';
          script.onerror = () => {
            if (settled) return;
            settled = true;
            guessYouTubeApiPromise = null;
            reject(new Error('YouTube IFrame API load failed'));
          };
          document.head.appendChild(script);
        }
        const timer = setInterval(() => {
          if (window.YT?.Player) {
            clearInterval(timer);
            finish();
          }
        }, 100);
        setTimeout(() => {
          clearInterval(timer);
          if (settled) return;
          settled = true;
          guessYouTubeApiPromise = null;
          reject(new Error('YouTube IFrame API timeout'));
        }, 12000);
      });
      return guessYouTubeApiPromise;
    }

    function validateDirectGuessSource(source) {
      return new Promise(resolve => {
        const media = document.createElement('video');
        let settled = false;
        const finish = (ok, duration = 0) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try { media.pause(); media.removeAttribute('src'); media.load(); } catch (_) {}
          resolve({ ok: !!ok, duration: Number(duration) || 0, source });
        };
        const ready = () => {
          const duration = Number(media.duration);
          finish(Number.isFinite(duration) && duration > 0.15, duration);
        };
        const timer = setTimeout(() => finish(false, 0), 9000);
        media.preload = 'metadata';
        media.muted = true;
        media.playsInline = true;
        media.addEventListener('loadedmetadata', ready, { once: true });
        media.addEventListener('durationchange', () => {
          if (Number.isFinite(media.duration) && media.duration > 0.15) ready();
        }, { once: true });
        media.addEventListener('error', () => finish(false, 0), { once: true });
        media.src = source.url;
        try { media.load(); } catch (_) { finish(false, 0); }
      });
    }

    async function validateYouTubeGuessSource(source) {
      try {
        const YT = await ensureYouTubeIframeApi();
        return await new Promise(resolve => {
          const wrapper = document.createElement('div');
          wrapper.className = 'ev-guess-hidden-youtube';
          const host = document.createElement('div');
          wrapper.appendChild(host);
          document.body.appendChild(wrapper);
          let player = null;
          let settled = false;
          let pollTimer = null;
          const finish = (ok, duration = 0) => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            if (pollTimer) clearInterval(pollTimer);
            try { player?.destroy(); } catch (_) {}
            try { wrapper.remove(); } catch (_) {}
            resolve({ ok: !!ok, duration: Number(duration) || 0, source });
          };
          const checkDuration = () => {
            let duration = 0;
            try { duration = Number(player?.getDuration?.() || 0); } catch (_) {}
            if (Number.isFinite(duration) && duration > 0.15) finish(true, duration);
          };
          const timeout = setTimeout(() => finish(false, 0), 10000);
          try {
            player = new YT.Player(host, {
              width: 200,
              height: 200,
              videoId: source.videoId,
              playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
              events: {
                onReady: event => {
                  try { event.target.mute(); event.target.cueVideoById(source.videoId); } catch (_) {}
                  pollTimer = setInterval(checkDuration, 180);
                  checkDuration();
                },
                onStateChange: checkDuration,
                onError: () => finish(false, 0)
              }
            });
          } catch (_) {
            finish(false, 0);
          }
        });
      } catch (_) {
        return { ok: false, duration: 0, source };
      }
    }

    async function validateGuessOpeningPlayback(opening) {
      const openingId = String(opening?.id || '');
      const sources = getGuessPlaybackSources(opening);
      if (!sources.length) return { ok: false, duration: 0, source: null };
      for (const source of sources) {
        let result;
        if (guessPlayableSourceCache.has(source.key)) {
          result = await guessPlayableSourceCache.get(source.key);
        } else {
          const promise = source.kind === 'youtube' ? validateYouTubeGuessSource(source) : validateDirectGuessSource(source);
          guessPlayableSourceCache.set(source.key, promise);
          result = await promise;
          guessPlayableSourceCache.set(source.key, Promise.resolve(result));
        }
        if (result.ok) {
          guessValidatedOpeningSources.set(openingId, source);
          return result;
        }
      }
      guessValidatedOpeningSources.delete(openingId);
      return { ok: false, duration: 0, source: null };
    }

    async function selectValidatedGuessOpenings(candidates, wanted, onProgress) {
      const queue = guessShuffle(candidates);
      const selected = [];
      let checked = 0;
      const batchSize = 4;
      for (let offset = 0; offset < queue.length && selected.length < wanted; offset += batchSize) {
        const batch = queue.slice(offset, offset + batchSize);
        const results = await Promise.all(batch.map(opening => validateGuessOpeningPlayback(opening)));
        results.forEach((result, idx) => {
          checked += 1;
          if (result.ok && selected.length < wanted) selected.push(batch[idx]);
        });
        onProgress?.(checked, queue.length, selected.length);
      }
      return { selected, checked };
    }

    function stopGuessPlayback() {
      if (guessPlaybackTimer) {
        clearTimeout(guessPlaybackTimer);
        guessPlaybackTimer = null;
      }
      const media = guessGameEl?.querySelector('#ev-guess-media');
      if (media) {
        try { media.pause(); } catch (_) {}
      }
      if (guessYouTubePlayer) {
        try { guessYouTubePlayer.pauseVideo(); } catch (_) {}
      }
      if (guessGameState) guessGameState.isPlaying = false;
      guessGameEl?.querySelector('#ev-guess-wave')?.classList.remove('playing');
    }

    function updateGuessPlaybackUi() {
      if (!guessGameState) return;
      const button = guessGameEl?.querySelector('#ev-guess-play');
      const counter = guessGameEl?.querySelector('#ev-guess-listens-left');
      const wave = guessGameEl?.querySelector('#ev-guess-wave');
      if (counter) counter.textContent = String(Math.max(0, guessGameState.listensLeft));
      if (button) {
        const ready = button.dataset.ready === '1';
        button.disabled = guessGameState.answered || (!guessGameState.isPlaying && (!ready || guessGameState.listensLeft <= 0));
        button.textContent = guessGameState.isPlaying ? '■ Остановить' : guessGameState.listensLeft > 0 ? '▶ Прослушать фрагмент' : 'Прослушивания закончились';
      }
      wave?.classList.toggle('playing', !!guessGameState.isPlaying);
    }

    function setGuessMediaStatus(text, bad = false) {
      const status = guessGameEl?.querySelector('#ev-guess-media-status');
      if (!status) return;
      status.textContent = text || '';
      status.classList.toggle('bad', !!bad);
    }

    function setGuessSegmentReady(duration, sourceLabel = '') {
      if (!guessGameState) return;
      const button = guessGameEl?.querySelector('#ev-guess-play');
      if (!button) return;
      const index = guessGameState.index;
      const clipSeconds = guessClamp(guessFilters.clipSeconds, 1, 90, 10);
      const safeDuration = Number.isFinite(Number(duration)) && Number(duration) > 0 ? Number(duration) : 0;
      if (!safeDuration) return;
      const allowedEnd = Math.max(0.1, Math.min(90, safeDuration));
      const actualLength = Math.min(clipSeconds, allowedEnd);
      if (!Number.isFinite(guessGameState.segmentStarts[index])) {
        const random = guessGameState.weekly ? fraction(guessGameState.weekly.key + guessGameState.ids[index]) : Math.random();
        guessGameState.segmentStarts[index] = random * Math.max(0, allowedEnd - actualLength);
      }
      guessGameState.segmentLengths[index] = actualLength;
      button.dataset.ready = '1';
      const sourceText = sourceLabel ? ` · ${sourceLabel}` : '';
      const fullNote = actualLength >= allowedEnd - 0.05 && safeDuration < clipSeconds
        ? ` Ролик короче выбранной длины — будет воспроизведён весь доступный фрагмент.`
        : '';
      setGuessMediaStatus(`Фрагмент: ${Math.max(1, Math.round(actualLength))} сек. Точка выбрана внутри первых ${Math.max(1, Math.round(allowedEnd))} сек.${sourceText}${fullNote}`);
      updateGuessPlaybackUi();
    }

    function prepareDirectGuessMedia(source) {
      const media = guessGameEl?.querySelector('#ev-guess-media');
      const button = guessGameEl?.querySelector('#ev-guess-play');
      if (!media || !button) return;
      const markReady = () => {
        if (media.isConnected) setGuessSegmentReady(media.duration, 'прямая ссылка');
      };
      media.addEventListener('loadedmetadata', markReady, { once: true });
      media.addEventListener('canplay', () => {
        if (button.dataset.ready !== '1') markReady();
      }, { once: true });
      media.addEventListener('error', () => {
        if (!media.isConnected) return;
        button.dataset.ready = '0';
        button.disabled = true;
        if (!replaceFailedQuestion(button)) setGuessMediaStatus('Источник перестал открываться. Этот вопрос не должен был попасть в выборку; пересоздай угадайку, чтобы заменить его.', true);
      }, { once: true });
      if (media.readyState >= 1) markReady();
      else {
        setGuessMediaStatus('Загрузка аудиофрагмента…');
        try { media.load(); } catch (_) {}
      }
    }

    async function prepareYouTubeGuessMedia(source) {
      const host = guessGameEl?.querySelector('#ev-guess-youtube-player');
      const button = guessGameEl?.querySelector('#ev-guess-play');
      if (!host || !button) return;
      setGuessMediaStatus('Подключение YouTube-плеера…');
      try {
        const YT = await ensureYouTubeIframeApi();
        if (!guessGameState || guessGameState.completed || guessGameState.answered || !host.isConnected) return;
        let readyMarked = false;
        let pollTimer = null;
        const markReady = () => {
          let duration = 0;
          try { duration = Number(guessYouTubePlayer?.getDuration?.() || 0); } catch (_) {}
          if (!Number.isFinite(duration) || duration <= 0.15) return;
          readyMarked = true;
          if (pollTimer) clearInterval(pollTimer);
          setGuessSegmentReady(duration, 'YouTube');
        };
        guessYouTubePlayer = new YT.Player(host, {
          width: 200,
          height: 200,
          videoId: source.videoId,
          playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0 },
          events: {
            onReady: event => {
              try { event.target.unMute(); event.target.cueVideoById(source.videoId); } catch (_) {}
              pollTimer = setInterval(markReady, 180);
              markReady();
            },
            onStateChange: markReady,
            onError: () => {
              if (pollTimer) clearInterval(pollTimer);
              button.dataset.ready = '0';
              button.disabled = true;
              if (!replaceFailedQuestion(button)) setGuessMediaStatus('YouTube не разрешил встроенное воспроизведение этого ролика. Пересоздай угадайку — такая песня будет исключена при повторной проверке.', true);
              guessPlayableSourceCache.set(source.key, Promise.resolve({ ok: false, duration: 0, source }));
            }
          }
        });
        setTimeout(() => {
          if (!readyMarked && button.dataset.ready !== '1') {
            if (pollTimer) clearInterval(pollTimer);
            button.disabled = true;
            if (!replaceFailedQuestion(button)) setGuessMediaStatus('YouTube-плеер не успел подготовить ролик. Пересоздай угадайку для повторной проверки источника.', true);
          }
        }, 10000);
      } catch (error) {
        console.error('youtube guess player failed', error);
        button.disabled = true;
        if (!replaceFailedQuestion(button)) setGuessMediaStatus('Не удалось загрузить YouTube-плеер.', true);
      }
    }

    function prepareGuessMedia(source) {
      if (!guessGameState || guessGameState.completed || guessGameState.answered || !source) return;
      if (source.kind === 'youtube') prepareYouTubeGuessMedia(source);
      else prepareDirectGuessMedia(source);
    }

    async function toggleGuessPlayback() {
      if (!guessGameState || guessGameState.answered || guessGameState.completed) return;
      const opening = currentGuessOpening();
      const source = getGuessPlaybackSource(opening);
      const media = guessGameEl?.querySelector('#ev-guess-media');
      const button = guessGameEl?.querySelector('#ev-guess-play');
      if (!source || !button) return;
      if (guessGameState.isPlaying) {
        stopGuessPlayback();
        updateGuessPlaybackUi();
        return;
      }
      if (button.dataset.ready !== '1' || guessGameState.listensLeft <= 0) return;

      const index = guessGameState.index;
      const start = Number(guessGameState.segmentStarts[index]) || 0;
      const length = Number(guessGameState.segmentLengths[index]) || guessClamp(guessFilters.clipSeconds, 1, 90, 10);
      try {
        guessGameState.listensLeft -= 1;
        saveWeeklyProgress();
        guessGameState.isPlaying = true;
        updateGuessPlaybackUi();
        if (source.kind === 'youtube') {
          if (!guessYouTubePlayer) throw new Error('YouTube player is not ready');
          guessYouTubePlayer.seekTo(start, true);
          guessYouTubePlayer.playVideo();
        } else {
          if (!media) throw new Error('Direct media element is missing');
          media.currentTime = start;
          await media.play();
        }
        guessPlaybackTimer = setTimeout(() => {
          stopGuessPlayback();
          updateGuessPlaybackUi();
        }, Math.max(300, length * 1000));
      } catch (error) {
        if (!button.isConnected || !guessGameState) return;
        if (error.name !== 'NotAllowedError' && replaceFailedQuestion(button)) return;
        console.error('guess playback failed', error);
        guessGameState.listensLeft += 1;
        guessGameState.isPlaying = false;
        setGuessMediaStatus('Браузер не смог запустить этот источник. Прослушивание не списано.', true);
        updateGuessPlaybackUi();
      }
    }

    function currentGuessOpening() {
      if (!guessGameState) return null;
      return openingsById.get(String(guessGameState.ids[guessGameState.index])) || null;
    }

    function beginGuessGame(ids = guessResultIds, weekly = null, saved = null) {
      const cleanIds = (ids || []).map(String).filter(id => openingsById.has(id));
      if (!cleanIds.length) return;
      stopGuessPlayback();
      guessGameState = {
        weekly,
        ids: weekly ? ids : cleanIds,
        playMode: guessFilters.playMode === 'lives' ? 'lives' : 'standard',
        lives: guessFilters.playMode === 'lives' ? 3 : null,
        maxLives: 3,
        breakingLife: null,
        index: 0,
        correct: 0,
        wrong: 0,
        answers: [],
        options: {},
        segmentStarts: {},
        segmentLengths: {},
        listensLeft: guessClamp(guessFilters.listenCount, 1, 10, 3),
        answered: false,
        selectedAnswer: '',
        wasCorrect: false,
        answerQuality: 'wrong',
        completed: false,
        isPlaying: false
      };
      if (saved) {
        Object.assign(guessGameState, saved, { weekly, isPlaying: false });
        if (saved.answered) { advanceGuessGame(); return; }
      }
      saveWeeklyProgress();
      renderGuessGame();
    }

    function closeGuessGame() {
      stopGuessPlayback();
      if (guessYouTubePlayer) {
        try { guessYouTubePlayer.destroy(); } catch (_) {}
        guessYouTubePlayer = null;
      }
      guessGameEl?.classList.add('hidden');
      if (guessGameState?.weekly) {
        saveWeeklyProgress();
        Object.assign(guessFilters, guessGameState.weekly.original);
        guessGameState = null;
        render();
      }
    }

    function advanceGuessGame() {
      if (!guessGameState) return;
      if (guessGameState.playMode === 'lives' && guessGameState.lives <= 0) {
        guessGameState.completed = true;
        guessGameState.gameOver = true;
      } else if (guessGameState.index >= guessGameState.ids.length - 1) {
        guessGameState.completed = true;
      } else {
        guessGameState.index += 1;
        guessGameState.listensLeft = guessClamp(guessFilters.listenCount, 1, 10, 3);
        guessGameState.answered = false;
        guessGameState.selectedAnswer = '';
        guessGameState.wasCorrect = false;
        guessGameState.answerQuality = 'wrong';
        guessGameState.breakingLife = null;
      }
      saveWeeklyProgress();
      if (guessGameState.completed && guessGameState.weekly) void publishWeekly(guessGameState);
      if (!guessGameState.weekly) render();
      renderGuessGame();
    }

    function submitGuessAnswer(answerValue, skipped = false) {
      if (!guessGameState || guessGameState.answered || guessGameState.completed) return;
      const opening = currentGuessOpening();
      if (!opening) return;
      stopGuessPlayback();
      const answer = String(answerValue || '').trim();
      const verdict = skipped ? { correct: false, exact: false, quality: 'wrong' } : evaluateGuessAnswer(opening, answer);
      const correct = verdict.correct;
      guessGameState.answered = true;
      guessGameState.selectedAnswer = answer;
      guessGameState.wasCorrect = correct;
      guessGameState.answerQuality = verdict.quality;
      if (correct) guessGameState.correct += 1;
      else {
        guessGameState.wrong += 1;
        if (guessGameState.playMode === 'lives') {
          const previousLives = guessGameState.lives;
          guessGameState.lives = Math.max(0, previousLives - 1);
          guessGameState.breakingLife = previousLives - 1;
        }
      }
      guessGameState.answers.push({
        openingId: String(opening.id),
        answer,
        correct,
        exact: !!verdict.exact,
        quality: verdict.quality,
        skipped: !!skipped
      });
      if (!guessGameState.weekly) render();
      renderGuessGame();
      saveWeeklyProgress();
      const answeredGame = guessGameState;
      setTimeout(() => {
        if (guessGameState === answeredGame && answeredGame.answered) advanceGuessGame();
      }, 1250);
    }

    function getGuessSuggestionButtons() {
      return [...(guessGameEl?.querySelectorAll('[data-guess-suggestion]') || [])];
    }

    function setGuessSuggestionIndex(nextIndex) {
      const buttons = getGuessSuggestionButtons();
      if (!buttons.length) {
        guessSuggestionIndex = -1;
        return;
      }
      const normalized = ((Number(nextIndex) % buttons.length) + buttons.length) % buttons.length;
      guessSuggestionIndex = normalized;
      buttons.forEach((button, index) => {
        const active = index === normalized;
        button.classList.toggle('keyboard-active', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      buttons[normalized]?.scrollIntoView({ block: 'nearest' });
    }

    function chooseGuessSuggestion(index = guessSuggestionIndex) {
      const buttons = getGuessSuggestionButtons();
      const button = buttons[Number(index)];
      if (!button) return false;
      const input = guessGameEl?.querySelector('#ev-guess-manual-input');
      if (input) input.value = button.dataset.guessSuggestion || '';
      const box = guessGameEl?.querySelector('#ev-guess-suggestions');
      box?.classList.remove('open');
      guessSuggestionIndex = -1;
      input?.focus();
      return true;
    }

    function renderGuessSuggestions(query) {
      const box = guessGameEl?.querySelector('#ev-guess-suggestions');
      if (!box) return;
      guessSuggestionIndex = -1;
      const matches = matchingGuessSuggestions(query);
      box.innerHTML = matches.map((item, index) => `<button type="button" class="ev-guess-suggestion" role="option" aria-selected="false" data-guess-suggestion-index="${index}" data-guess-suggestion="${escapeHtml(item.value)}">${escapeHtml(item.value)}</button>`).join('');
      box.classList.toggle('open', matches.length > 0);
      box.querySelectorAll('[data-guess-suggestion]').forEach(button => {
        button.addEventListener('mouseenter', () => setGuessSuggestionIndex(Number(button.dataset.guessSuggestionIndex)));
        button.addEventListener('click', () => chooseGuessSuggestion(Number(button.dataset.guessSuggestionIndex)));
      });
    }

    function renderGuessGame() {
      if (!guessGameState || !guessGameEl) return;
      stopGuessPlayback();
      if (guessYouTubePlayer) {
        try { guessYouTubePlayer.destroy(); } catch (_) {}
        guessYouTubePlayer = null;
      }
      guessGameEl.classList.remove('hidden');

      if (guessGameState.completed) {
        const total = guessGameState.ids.length;
        const livesMode = guessGameState.playMode === 'lives';
        const attempted = guessGameState.answers.length;
        const summaryTitle = guessGameState.weekly ? 'Угадайка недели · ' + guessFilters.type : guessGameState.gameOver ? 'Жизни закончились' : 'Угадайка завершена';
        const summaryNote = guessGameState.weekly
          ? (guessGameState.weekly.practice ? 'Тренировочный результат' : 'Верных ответов: ' + guessGameState.correct + ' из 30')
          : livesMode
          ? `${guessGameState.gameOver ? `Пройдено песен: ${attempted} из ${total}. ` : ''}Ошибок: ${guessGameState.wrong}. Осталось HP: ${guessGameState.lives} из ${guessGameState.maxLives}.`
          : `Ошибок: ${guessGameState.wrong}. Результаты отмечены в списке песен под конструктором.`;
        guessGameEl.innerHTML = `
          <div class="ev-dialog ev-guess-game-dialog">
            <div class="ev-guess-summary">
              <div class="ev-section-label">${guessGameState.gameOver ? 'Игра окончена' : 'Готово'}</div>
              <h2 class="ev-guess-game-title">${summaryTitle}</h2>
              <div class="ev-guess-summary-score">${guessGameState.correct}/${livesMode ? attempted : total}</div>
              ${livesMode ? `<div class="ev-guess-hearts ev-guess-hearts-summary" aria-label="Осталось жизней: ${guessGameState.lives}">${Array.from({ length: guessGameState.maxLives }, (_, index) => `<span class="ev-guess-heart ${index < guessGameState.lives ? '' : 'empty'}">♥</span>`).join('')}</div>` : ''}
              <div class="ev-guess-summary-note">${summaryNote}</div>
              <div class="ev-modal-actions" style="justify-content:center;margin-top:20px;">
                <button type="button" class="ev-btn-secondary" id="ev-guess-replay">Пройти ещё раз</button>
                <button type="button" class="ev-btn-main" id="ev-guess-finish">Закрыть</button>
              </div>
            </div>
          </div>`;
        $('#ev-guess-replay')?.addEventListener('click', () => {
          const weekly = guessGameState.weekly;
          beginGuessGame([...guessGameState.ids], weekly ? { ...weekly, practice: true } : null);
        });
        $('#ev-guess-finish')?.addEventListener('click', closeGuessGame);
        return;
      }

      const opening = currentGuessOpening();
      if (!opening) {
        guessGameEl.innerHTML = '<div class="ev-dialog ev-guess-game-dialog"><div class="ev-empty">Песня не найдена в базе.</div></div>';
        return;
      }
      const currentNumber = guessGameState.index + 1;
      const total = guessGameState.ids.length;
      const playbackSource = getGuessPlaybackSource(opening);
      if (!guessGameState.options[guessGameState.index]) guessGameState.options[guessGameState.index] = buildGuessOptions(opening);
      const options = guessGameState.options[guessGameState.index];
      const correctDisplay = getGuessCorrectDisplay(opening);
      const selectedKey = normalizeGuessAnswer(guessGameState.selectedAnswer);
      const manualPlaceholder = guessFilters.answerTarget === 'franchise' ? 'Начни вводить франшизу…' : 'Начни вводить название песни…';
      const livesHtml = guessGameState.playMode === 'lives'
        ? `<div class="ev-guess-hearts" aria-label="Осталось жизней: ${guessGameState.lives}">${Array.from({ length: guessGameState.maxLives }, (_, index) => {
            if (index === guessGameState.breakingLife) {
              return '<span class="ev-guess-heart breaking" aria-hidden="true"><span class="ev-guess-heart-half left">♥</span><span class="ev-guess-heart-half right">♥</span><span class="ev-guess-heart-mist"></span></span>';
            }
            return `<span class="ev-guess-heart ${index < guessGameState.lives ? '' : 'empty'}" aria-hidden="true">♥</span>`;
          }).join('')}</div>`
        : '';

      const answerHtml = guessFilters.answerMode === 'manual'
        ? `
          <div class="ev-guess-manual">
            <div class="ev-guess-manual-row">
              <input id="ev-guess-manual-input" type="text" autocomplete="off" placeholder="${manualPlaceholder}" ${guessGameState.answered ? 'disabled' : ''} />
              <button type="button" class="ev-btn-main" id="ev-guess-manual-submit" ${guessGameState.answered ? 'disabled' : ''}>Ответить</button>
            </div>
            <div class="ev-guess-suggestions" id="ev-guess-suggestions"></div>
          </div>`
        : `<div class="ev-guess-options">${options.map(option => {
            const key = normalizeGuessAnswer(option);
            const optionIsCorrect = evaluateGuessAnswer(opening, option).correct;
            let stateClass = '';
            if (guessGameState.answered && optionIsCorrect) stateClass = 'correct';
            else if (guessGameState.answered && key === selectedKey && !guessGameState.wasCorrect) stateClass = 'wrong';
            return `<button type="button" class="ev-guess-option ${stateClass}" data-guess-answer="${escapeHtml(option)}" ${guessGameState.answered ? 'disabled' : ''}>${escapeHtml(option)}</button>`;
          }).join('')}</div>`;

      const feedbackTitle = guessGameState.wasCorrect
        ? (guessGameState.answerQuality === 'exact' ? 'Супер правильно!' : 'Правильно!')
        : 'Неверно';
      const feedback = guessGameState.answered
        ? `<div class="ev-guess-feedback ${guessGameState.wasCorrect ? 'correct' : 'wrong'}">
            <div class="ev-guess-feedback-icon">${guessGameState.wasCorrect ? '✓' : '×'}</div>
            <div class="ev-guess-feedback-title">${feedbackTitle}</div>
            ${!guessGameState.wasCorrect && guessGameState.playMode === 'lives' ? livesHtml : ''}
            <div class="ev-guess-feedback-answer">${guessGameState.wasCorrect ? escapeHtml(correctDisplay) : `Правильный ответ: ${escapeHtml(correctDisplay)}`}</div>
          </div>`
        : '';

      guessGameEl.innerHTML = `
        <div class="ev-dialog ev-guess-game-dialog">
          <div class="ev-guess-game-top">
            <div>
              <div class="ev-progress">Песня ${currentNumber} из ${total} · правильных: ${guessGameState.correct}</div>
              <h2 class="ev-guess-game-title">${guessFilters.answerTarget === 'franchise' ? 'Угадай франшизу' : 'Угадай песню'}</h2>
              ${guessGameState.weekly ? `<div class="ev-hint">Угадайка недели · ${guessFilters.type} · ${levels[guessGameState.weekly.levels[opening.id] - 1]}</div>` : ''}
              ${livesHtml}
            </div>
            <button type="button" class="ev-close" id="ev-guess-close">Закрыть</button>
          </div>

          <section class="ev-guess-audio-card">
            <div class="ev-guess-wave" id="ev-guess-wave">${buildGuessWave(guessGameState.index)}</div>
            <div class="ev-guess-audio-controls">
              <button type="button" class="ev-btn-main ev-guess-play" id="ev-guess-play" data-ready="0" disabled>Загрузка…</button>
              <div class="ev-guess-listens">Осталось прослушиваний: <strong id="ev-guess-listens-left">${guessGameState.listensLeft}</strong></div>
            </div>
            <div class="ev-guess-media-status" id="ev-guess-media-status"></div>
            ${playbackSource?.kind === 'direct' ? `<video id="ev-guess-media" class="ev-guess-hidden-media" preload="metadata" playsinline src="${escapeHtml(playbackSource.url)}"></video>` : ''}
            ${playbackSource?.kind === 'youtube' ? '<div class="ev-guess-hidden-youtube"><div id="ev-guess-youtube-player"></div></div>' : ''}
          </section>

          <section class="ev-guess-answer-box">
            <div class="ev-guess-label" style="margin-bottom:10px;">${guessFilters.answerMode === 'manual' ? (guessFilters.answerTarget === 'franchise' ? 'Введи франшизу' : 'Введи песню') : (guessFilters.answerTarget === 'franchise' ? 'Выбери франшизу' : 'Выбери песню')}</div>
            ${answerHtml}
          </section>

          <div class="ev-guess-game-actions">
            <div class="ev-guess-note">Используется один случайный фрагмент из первых 90 секунд.</div>
            <button type="button" class="ev-btn-ghost" id="ev-guess-skip" ${guessGameState.answered ? 'disabled' : ''}>Пропустить</button>
          </div>
          ${feedback}
        </div>`;

      if (guessGameState.weekly && !guessGameState.answered) {
        const play = $('#ev-guess-play');
        setTimeout(() => {
          if (play?.isConnected && play.dataset.ready !== '1') replaceFailedQuestion(play);
        }, 15000);
      }
      $('#ev-guess-close')?.addEventListener('click', closeGuessGame);
      $('#ev-guess-play')?.addEventListener('click', toggleGuessPlayback);
      $('#ev-guess-skip')?.addEventListener('click', () => submitGuessAnswer('', true));
      guessGameEl.querySelectorAll('[data-guess-answer]').forEach(button => {
        button.addEventListener('click', () => submitGuessAnswer(button.dataset.guessAnswer || ''));
      });
      const manualInput = $('#ev-guess-manual-input');
      const submitManual = () => {
        const value = String(manualInput?.value || '').trim();
        if (value) submitGuessAnswer(value);
      };
      manualInput?.addEventListener('input', () => renderGuessSuggestions(manualInput.value));
      manualInput?.addEventListener('keydown', event => {
        const box = guessGameEl?.querySelector('#ev-guess-suggestions');
        const buttons = getGuessSuggestionButtons();
        if (event.key === 'ArrowDown' && buttons.length) {
          event.preventDefault();
          setGuessSuggestionIndex(guessSuggestionIndex < 0 ? 0 : guessSuggestionIndex + 1);
          return;
        }
        if (event.key === 'ArrowUp' && buttons.length) {
          event.preventDefault();
          setGuessSuggestionIndex(guessSuggestionIndex < 0 ? buttons.length - 1 : guessSuggestionIndex - 1);
          return;
        }
        if (event.key === 'Escape' && box?.classList.contains('open')) {
          event.preventDefault();
          box.classList.remove('open');
          guessSuggestionIndex = -1;
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          if (box?.classList.contains('open') && guessSuggestionIndex >= 0 && chooseGuessSuggestion()) return;
          submitManual();
        }
      });
      $('#ev-guess-manual-submit')?.addEventListener('click', submitManual);

      if (!playbackSource) {
        const button = $('#ev-guess-play');
        if (button) button.disabled = true;
        setGuessMediaStatus('У песни нет поддерживаемого источника. Она не должна была попасть в выборку.', true);
      } else {
        prepareGuessMedia(playbackSource);
      }
    }

    function getGuessCollectionDraftIds() {
      const seen = new Set();
      return [...(guessCollectionDraft.autoIds || []), ...(guessCollectionDraft.manualIds || [])]
        .map(String)
        .filter(id => id && !seen.has(id) && seen.add(id));
    }

    function canManageGuessCollection(row) {
      if (isAdmin()) return true;
      const ownerKey = normalizeNickname(row?.authorKey || row?.author || '');
      return !!ownerKey && ownerKey === normalizeNickname(myName);
    }

    function openGuessCollectionBuilder(row = null) {
      if (row) {
        const ids = (row.openingIds || []).map(String).filter(id => openingsById.has(id));
        guessFilters.count = guessClamp(ids.length || row.count || 1, 1, 200, 1);
        guessFilters.answerMode = row.answerMode === 'manual' ? 'manual' : 'four';
        guessFilters.answerTarget = row.answerTarget === 'franchise' ? 'franchise' : 'song';
        guessFilters.playMode = row.playMode === 'lives' ? 'lives' : 'standard';
        guessFilters.clipSeconds = guessClamp(row.clipSeconds, 1, 90, 10);
        guessFilters.listenCount = guessClamp(row.listenCount, 1, 10, 3);
        guessCollectionDraft = {
          open: true,
          editId: String(row.id || ''),
          title: String(row.title || ''),
          autoCount: 0,
          autoIds: [],
          manualIds: ids,
          search: ''
        };
      } else {
        const total = guessClamp(guessFilters.count, 1, 200, 50);
        guessCollectionDraft = {
          open: true,
          editId: '',
          title: '',
          autoCount: total,
          autoIds: [],
          manualIds: [],
          search: ''
        };
      }
      guessCollectionStatus = '';
      render();
    }

    function closeGuessCollectionBuilder() {
      guessCollectionDraft.open = false;
      guessCollectionStatus = '';
      render();
    }

    function renderGuessCollectionSelected() {
      const autoSet = new Set((guessCollectionDraft.autoIds || []).map(String));
      const ids = getGuessCollectionDraftIds();
      if (!ids.length) return '<div class="ev-guess-empty">Автоматическая и ручная части пока пусты.</div>';
      return `<div class="ev-guess-collection-selected">${ids.map((id, index) => {
        const opening = openingsById.get(String(id));
        if (!opening) return '';
        const kind = autoSet.has(String(id)) ? 'Автоматически' : 'Вручную';
        const franchise = (opening.franchises || []).join(', ');
        return `<div class="ev-guess-collection-row">
          <div class="ev-guess-collection-index">${index + 1}</div>
          <div>
            <div class="ev-guess-collection-title">${escapeHtml(getMixedOpeningTitle(opening, !guessFilters.type))}</div>
            <div class="ev-guess-collection-kind">${kind}${franchise ? ` · ${escapeHtml(franchise)}` : ''}</div>
          </div>
          <button type="button" class="ev-guess-collection-remove" data-collection-remove="${escapeHtml(id)}">Удалить</button>
        </div>`;
      }).join('')}</div>`;
    }

    function renderGuessCollectionBuilder(candidates, total) {
      if (!guessCollectionDraft.open) return '';
      const selectedCount = getGuessCollectionDraftIds().length;
      const autoCount = guessClamp(guessCollectionDraft.autoCount, 0, total, total);
      const remaining = Math.max(0, total - selectedCount);
      return `
        <section class="ev-guess-filter-card ev-guess-collection-builder">
          <div class="ev-guess-card-head">
            <div>
              <h3>${guessCollectionDraft.editId ? 'Редактирование подборки' : 'Создание подборки'}</h3>
              <div class="ev-hint">Общее количество берётся из верхнего ползунка. Часть можно собрать автоматически по текущим фильтрам, остальные песни добавить вручную.</div>
            </div>
            <button type="button" class="ev-btn-ghost" id="ev-guess-collection-close">Закрыть</button>
          </div>
          <div class="ev-guess-collection-grid">
            <label class="ev-guess-field">
              <span class="ev-guess-label">Название подборки</span>
              <input id="ev-guess-collection-title" type="text" maxlength="100" value="${escapeHtml(guessCollectionDraft.title)}" placeholder="Например: Сложные опенинги 2010-х" />
            </label>
            <div class="ev-guess-field">
              <span class="ev-guess-label">Состав</span>
              <div class="ev-guess-preview">Нужно: <strong id="ev-guess-collection-total">${total}</strong> · добавлено: <strong id="ev-guess-collection-added">${selectedCount}</strong> · осталось: <strong id="ev-guess-collection-left">${remaining}</strong></div>
            </div>
            <label class="ev-guess-field full">
              <span class="ev-guess-label">Сколько подобрать автоматически</span>
              <div class="ev-guess-count-row">
                <input id="ev-guess-collection-auto-range" type="range" min="0" max="${total}" step="1" value="${autoCount}" />
                <input id="ev-guess-collection-auto-number" type="number" min="0" max="${total}" step="1" value="${autoCount}" />
              </div>
              <span class="ev-guess-note">Автоматическая часть использует все фильтры сверху и проверяет воспроизводимость каждой ссылки.</span>
            </label>
            <div class="ev-guess-field full">
              <span class="ev-guess-label">Автоматическая часть</span>
              <button type="button" class="ev-btn-secondary" id="ev-guess-collection-auto" ${!candidates.length || autoCount <= 0 ? 'disabled' : ''}>Собрать автоматическую часть</button>
            </div>
            <div class="ev-guess-field full ev-guess-collection-search">
              <span class="ev-guess-label">Добавить песню вручную</span>
              <input id="ev-guess-collection-search" type="text" autocomplete="off" value="${escapeHtml(guessCollectionDraft.search)}" placeholder="Начни вводить название песни…" ${selectedCount >= total ? 'disabled' : ''} />
              <div class="ev-guess-collection-suggestions" id="ev-guess-collection-suggestions"></div>
              <span class="ev-guess-note">Показываются только песни, подходящие под текущие фильтры и имеющие поддерживаемую ссылку.</span>
            </div>
          </div>
          ${renderGuessCollectionSelected()}
          <div class="ev-guess-create-row">
            <div class="ev-guess-collection-status" id="ev-guess-collection-status">${escapeHtml(guessCollectionStatus)}</div>
            <button type="button" class="ev-btn-main" id="ev-guess-collection-save" ${selectedCount !== total ? 'disabled' : ''}>${guessCollectionDraft.editId ? 'Сохранить изменения' : 'Сохранить подборку'}</button>
          </div>
        </section>`;
    }

    function renderSavedGuessCollections() {
      const rows = [...guessCollections].sort((a, b) => compareNatural(a.title, b.title));
      return `
        <section class="ev-guess-results-card">
          <div class="ev-guess-card-head">
            <div>
              <h3>Список подборок</h3>
              <div class="ev-hint">Сохранённые подборки видны другим пользователям сайта и запускаются с настройками автора.</div>
            </div>
          </div>
          ${rows.length ? `<details class="ev-guess-collapse">
            <summary>Показать сохранённые подборки (${rows.length})</summary>
            <div class="ev-guess-collapse-content">
              <div class="ev-guess-collection-list">${rows.map(row => {
                const ids = (row.openingIds || []).map(String).filter(id => openingsById.has(id));
                const target = row.answerTarget === 'franchise' ? 'франшиза' : 'конкретная песня';
                const mode = row.answerMode === 'manual' ? 'ввести самому' : '4 варианта';
                const playMode = row.playMode === 'lives' ? '3 HP' : 'обычный режим';
                const manage = canManageGuessCollection(row);
                return `<article class="ev-guess-collection-card">
                  <h4>${escapeHtml(row.title || 'Без названия')}</h4>
                  <div class="ev-guess-collection-meta">Автор: ${escapeHtml(row.author || '—')}<br>${ids.length} песен · ${escapeHtml(playMode)} · ${escapeHtml(mode)} · ответ: ${escapeHtml(target)}<br>${guessClamp(row.clipSeconds,1,90,10)} сек. · ${guessClamp(row.listenCount,1,10,3)} прослуш.</div>
                  <div class="ev-guess-collection-actions">
                    <button type="button" class="ev-btn-secondary" data-collection-play="${escapeHtml(row.id)}" ${!ids.length ? 'disabled' : ''}>Играть</button>
                    ${manage ? `<button type="button" class="ev-btn-ghost" data-collection-edit="${escapeHtml(row.id)}">Изменить</button><button type="button" class="ev-btn-danger" data-collection-delete="${escapeHtml(row.id)}">Удалить</button>` : ''}
                  </div>
                </article>`;
              }).join('')}</div>
            </div>
          </details>` : '<div class="ev-guess-empty">Сохранённых подборок пока нет.</div>'}
        </section>`;
    }

    function collectionCandidateMatches(query) {
      const needle = normalizeGuessAnswer(query);
      const selected = new Set(getGuessCollectionDraftIds());
      return getGuessCandidates()
        .filter(opening => !selected.has(String(opening.id)))
        .filter(opening => {
          if (!needle) return false;
          return guessFieldsMatch([...getOpeningSearchTitles(opening), ...(opening.franchises || []), ...(opening.performers || [])], needle);
        })
        .sort((a, b) => compareNatural(getOpeningTitle(a), getOpeningTitle(b)))
        .slice(0, 10);
    }

    function renderGuessCollectionSuggestions(query) {
      const box = $('#ev-guess-collection-suggestions');
      if (!box) return;
      const matches = collectionCandidateMatches(query);
      box.innerHTML = matches.map(opening => `<button type="button" class="ev-guess-suggestion" data-collection-add="${escapeHtml(opening.id)}"><strong>${escapeHtml(getMixedOpeningTitle(opening, !guessFilters.type))}</strong><br><span class="ev-guess-note">${escapeHtml((opening.franchises || []).join(', ') || `${opening.type} · ${opening.year || '—'}`)}</span></button>`).join('');
      box.classList.toggle('open', matches.length > 0);
      box.querySelectorAll('[data-collection-add]').forEach(button => {
        button.addEventListener('click', () => addManualGuessCollectionOpening(button.dataset.collectionAdd));
      });
    }

    async function addManualGuessCollectionOpening(openingId) {
      const total = guessClamp(guessFilters.count, 1, 200, 50);
      if (getGuessCollectionDraftIds().length >= total) return;
      const opening = openingsById.get(String(openingId));
      if (!opening) return;
      guessCollectionStatus = `Проверяю источник: ${getOpeningTitle(opening)}…`;
      const status = $('#ev-guess-collection-status');
      if (status) status.textContent = guessCollectionStatus;
      const result = await validateGuessOpeningPlayback(opening);
      if (!result.ok) {
        guessCollectionStatus = 'Эта песня не добавлена: ссылка не воспроизводится или YouTube запрещает встраивание.';
        render();
        return;
      }
      const selected = new Set(getGuessCollectionDraftIds());
      if (!selected.has(String(opening.id))) guessCollectionDraft.manualIds.push(String(opening.id));
      guessCollectionDraft.search = '';
      guessCollectionStatus = 'Песня добавлена вручную.';
      render();
    }

    async function fillGuessCollectionAuto() {
      const total = guessClamp(guessFilters.count, 1, 200, 50);
      const manualSet = new Set((guessCollectionDraft.manualIds || []).map(String));
      const wanted = Math.min(guessClamp(guessCollectionDraft.autoCount, 0, total, total), Math.max(0, total - manualSet.size));
      const candidates = getGuessCandidates().filter(opening => !manualSet.has(String(opening.id)));
      const button = $('#ev-guess-collection-auto');
      guessCollectionStatus = 'Проверяю источники для автоматической части…';
      if (button) button.disabled = true;
      const { selected } = await selectValidatedGuessOpenings(candidates, wanted, (done, all, valid) => {
        if (button) button.textContent = `Проверка ${done}/${all} · найдено ${valid}`;
      });
      guessCollectionDraft.autoIds = selected.map(opening => String(opening.id));
      guessCollectionStatus = selected.length < wanted
        ? `Автоматически удалось добавить ${selected.length} из ${wanted}: остальных рабочих источников по фильтрам не найдено.`
        : `Автоматическая часть собрана: ${selected.length} песен.`;
      render();
    }

    async function saveGuessCollection() {
      const total = guessClamp(guessFilters.count, 1, 200, 50);
      const ids = getGuessCollectionDraftIds().slice(0, total);
      const title = String($('#ev-guess-collection-title')?.value || guessCollectionDraft.title || '').trim();
      guessCollectionDraft.title = title;
      if (!title) {
        guessCollectionStatus = 'Укажи название подборки.';
        render();
        return;
      }
      if (ids.length !== total) {
        guessCollectionStatus = `Нужно добавить ровно ${total} песен. Сейчас: ${ids.length}.`;
        render();
        return;
      }
      const id = guessCollectionDraft.editId || `${Date.now()}_${normalizeNickname(myName) || 'user'}_${Math.random().toString(36).slice(2,8)}`;
      const existing = guessCollections.find(row => String(row.id) === String(guessCollectionDraft.editId)) || null;
      const payload = {
        title,
        author: existing?.author || myName || 'Без имени',
        authorKey: existing?.authorKey || normalizeNickname(myName),
        openingIds: ids,
        count: ids.length,
        answerMode: guessFilters.answerMode === 'manual' ? 'manual' : 'four',
        answerTarget: guessFilters.answerTarget === 'franchise' ? 'franchise' : 'song',
        playMode: guessFilters.playMode === 'lives' ? 'lives' : 'standard',
        clipSeconds: guessClamp(guessFilters.clipSeconds, 1, 90, 10),
        listenCount: guessClamp(guessFilters.listenCount, 1, 10, 3),
        updatedAt: serverTimestamp(),
        updatedAtLocal: new Date().toISOString()
      };
      if (!guessCollectionDraft.editId) payload.createdAt = serverTimestamp();
      guessCollectionStatus = 'Сохраняю подборку…';
      const status = $('#ev-guess-collection-status');
      if (status) status.textContent = guessCollectionStatus;
      try {
        await setDoc(doc(db, 'guessCollections', id), payload, { merge: true });
        guessCollectionDraft.open = false;
        guessCollectionStatus = 'Подборка сохранена.';
        render();
      } catch (error) {
        console.error('guess collection save failed', error);
        guessCollectionStatus = 'Не удалось сохранить подборку.';
        render();
      }
    }

    async function validateGuessCollectionRows(rows, onProgress) {
      const valid = [];
      for (let index = 0; index < rows.length; index += 1) {
        const result = await validateGuessOpeningPlayback(rows[index]);
        if (result.ok) valid.push(rows[index]);
        onProgress?.(index + 1, rows.length, valid.length);
      }
      return valid;
    }

    async function playGuessCollection(row) {
      const rows = (row.openingIds || []).map(id => openingsById.get(String(id))).filter(Boolean);
      if (!rows.length) return;
      guessFilters.answerMode = row.answerMode === 'manual' ? 'manual' : 'four';
      guessFilters.answerTarget = row.answerTarget === 'franchise' ? 'franchise' : 'song';
      guessFilters.playMode = row.playMode === 'lives' ? 'lives' : 'standard';
      guessFilters.clipSeconds = guessClamp(row.clipSeconds, 1, 90, 10);
      guessFilters.listenCount = guessClamp(row.listenCount, 1, 10, 3);
      guessFilters.count = guessClamp(rows.length, 1, 200, rows.length);
      guessMessage = `Проверяется подборка «${row.title || 'Без названия'}»…`;
      render();
      const valid = await validateGuessCollectionRows(rows, (done, total, found) => {
        guessMessage = `Проверка подборки: ${done}/${total}, рабочих источников: ${found}.`;
        const hint = document.querySelector('.ev-guess-results-card .ev-hint');
        if (hint) hint.textContent = guessMessage;
      });
      guessResultIds = valid.map(opening => String(opening.id));
      guessMessage = valid.length === rows.length
        ? `Подборка «${row.title || 'Без названия'}»: ${valid.length} песен.`
        : `В подборке запущено ${valid.length} из ${rows.length} песен. Неработающие ссылки исключены без поражения.`;
      render();
      if (guessResultIds.length) {
        beginGuessGame(guessResultIds);
        guessGameState.fixedCollection = true;
      }
    }

    const weeklyVotes = new Map();
    let weeklyReady;
    let weeklySets = {};
    function loadWeeklyData() {
      weeklyReady ||= Promise.all([
        linksReady,
        fetch('./catalog-preview.snapshot.json', { cache: 'no-cache' })
          .then(response => response.json()).then(preview => { weeklySets = preview.quizzes || {}; }).catch(() => {}),
        fetch('./rating-aggregates.snapshot.json')
      .then(response => response.json()).then(data => {
        for (const [id, count] of data.rows) weeklyVotes.set(id, count);
      }).catch(() => {})]);
      return weeklyReady;
    }

    function weeklyKey(type) {
      return weekInfo().key + '-' + type;
    }

    function weeklyStorage(key) {
      return 'aboba-weekly-v1:' + (personalEventUid() || 'guest') + ':' + key;
    }

    function savedWeekly(key) {
      try {
        const saved = JSON.parse(localStorage.getItem(weeklyStorage(key)));
        if (saved?.weekly?.key === key && saved.ids?.length === 30 && Array.isArray(saved.answers)) return saved;
      } catch (_) {}
      return null;
    }

    function saveWeeklyProgress() {
      const game = guessGameState;
      if (!game?.weekly || game.weekly.owner !== personalEventUid() || game.weekly.practice) return;
      try { localStorage.setItem(weeklyStorage(game.weekly.key), JSON.stringify(game)); }
      catch (_) { guessMessage = 'Не удалось сохранить прогресс в браузере.'; }
    }

    function weeklyProfile() {
      const uid = personalEventUid();
      return uid && userProfiles.find(row => row.authUid === uid);
    }

    async function publishWeekly(game) {
      const profile = weeklyProfile();
      if (!profile || !game?.weekly || game.weekly.practice || game.weekly.owner !== personalEventUid()
          || game.answers.length !== 30 || profile.weeklyQuiz?.[game.weekly.key]) return;
      const key = game.weekly.key;
      const ref = doc(db, 'userProfiles', profile.id);
      const round = { ids: game.ids, hits: game.answers.map(answer => answer.correct ? '1' : '0').join('') };
      try {
        await runTransaction(db, async tx => {
          const snapshot = await tx.get(ref);
          if (!snapshot.exists() || snapshot.data().authUid !== game.weekly.owner || snapshot.data().weeklyQuiz?.[key]) return;
          tx.update(ref, { ['weeklyQuiz.' + key]: round });
        });
      } catch (error) {
        console.warn('Weekly score pending', error);
        guessMessage = 'Результат сохранён на устройстве. Повтори отправку из угадайки недели.';
        if (activeMode === 'guess') renderGuessBuilder();
      }
    }

    function weeklyMarkup() {
      const week = weekInfo();
      const buttons = ['OP', 'ED'].map(type => {
        const key = weeklyKey(type);
        const saved = savedWeekly(key);
        const own = weeklyProfile()?.weeklyQuiz?.[key];
        const finished = own || saved?.completed;
        const result = own ? String(own.hits).split('1').length - 1 : saved?.correct;
        const label = finished ? result + '/30 · Ещё раз' : saved ? 'Продолжить · ' + saved.answers.length + '/30' : 'Начать · 30';
        const retry = !own && saved?.completed && weeklyProfile()
          ? `<button type="button" data-weekly-sync="${type}">Отправить результат ${type}</button>` : '';
        const scores = userProfiles.filter(p => /^[01]{30}$/.test(p.weeklyQuiz?.[key]?.hits))
          .map(p => ({ name: p.nickname || p.id, score: p.weeklyQuiz[key].hits.split('1').length - 1 }))
          .sort((a, b) => b.score - a.score);
        const board = finished && scores.length ? `<details><summary>Результаты ${type}</summary><ol>${scores.map(p =>
          `<li>${escapeHtml(p.name)} · ${p.score}/30</li>`).join('')}</ol></details>` : '';
        return `<div><button type="button" data-weekly="${type}">${type === 'OP' ? 'Опенинги' : 'Эндинги'} · ${label}</button>${retry}${board}</div>`;
      });
      return `<section class="weekly-quiz" id="weekly"><h2>Угадайка недели · ${week.dates}</h2>
        <p>В центре внимания — ${escapeHtml(SEASON_LABEL[week.season])} ${week.year}. 10 секунд, 3 прослушивания, 4 варианта ответа.</p>
        <div class="weekly-actions">${buttons.join('')}</div>
        <details><summary>Как считается сложность</summary>
          <p>Пять уровней от «Очень просто» до «Очень сложно». Стартовая оценка учитывает популярность аниме или число оценок трека.
          По мере прохождений уровень зависит от доли верных ответов. В зачёт идёт первое завершённое прохождение недели в личном аккаунте. Повторы тренировочные.</p>
        </details><p role="status" data-weekly-status></p></section>`;
    }

    let weeklyStarting = false;
    let weeklyRequested = new URL(location.href).searchParams.get('weekly');
    async function startWeekly(type) {
      if (weeklyStarting) return;
      weeklyStarting = true;
      const status = text => {
        const line = document.querySelector('[data-weekly-status]');
        if (line) line.textContent = text;
      };
      const owner = personalEventUid();
      const week = weekInfo();
      const key = week.key + '-' + type;
      try {
        status('Собираю вопросы…');
        await loadWeeklyData();
        const previous = savedWeekly(key);
        const practice = Boolean(previous?.completed || weeklyProfile()?.weeklyQuiz?.[key]);
        const totals = statistics(userProfiles, week.key);
        const level = row => difficulty(row, popularity(row.id), weeklyVotes.get(row.id) || 0, totals);
        const published = weeklySets[key]?.filter(id => {
          const row = openingsById.get(id);
          return row?.type === type && getGuessPlaybackSource(row);
        });
        const order = published?.length >= 30 ? published :
          lineup(openings.filter(row => getGuessPlaybackSource(row)), type, week, level);
        if (activeMode !== 'guess' || owner !== personalEventUid()) return;
        const saved = !practice && previous;
        const ids = saved ? saved.ids : order.slice(0, 30);
        if (ids.length !== 30) return status('Для этого набора пока недостаточно доступных треков.');
        const reserves = saved ? saved.weekly.reserves : order.slice(30);
        for (let i = saved?.answers.length || 0; i < ids.length; i++) {
          if (!openingsById.has(ids[i])) ids[i] = reserves.shift();
          if (!ids[i]) return status('Не удалось восстановить все вопросы.');
        }
        const original = guessGameState?.weekly?.original || { ...guessFilters };
        Object.assign(guessFilters, { type, answerMode: 'four', answerTarget: 'song', playMode: 'standard', clipSeconds: 10, listenCount: 3 });
        const weekly = { key, owner, practice, original, reserves, levels: Object.fromEntries([...ids, ...reserves].map(id =>
          [id, level(openingsById.get(id) || { id })])) };
        guessResultIds = [];
        beginGuessGame(ids, weekly, saved);
        status('');
      } finally { weeklyStarting = false; }
    }

    function replaceFailedQuestion(button) {
      const game = guessGameState;
      if (!game || game.answered || game.completed || !button?.isConnected || button !== $('#ev-guess-play')) return false;
      if (!game.weekly) {
        if (game.fixedCollection) return false;
        const excluded = new Set(game.ids.map(id => sameSongKey(openingsById.get(id))));
        game.failedIds ||= [];
        game.failedIds.push(game.ids[game.index]);
        const next = guessShuffle(getGuessCandidates()).find(row =>
          !game.failedIds.includes(row.id) && !excluded.has(sameSongKey(row)) && getGuessPlaybackSource(row));
        if (!next) return false;
        game.ids[game.index] = next.id;
        guessResultIds = [...game.ids];
        delete game.options[game.index];
        delete game.segmentStarts[game.index];
        delete game.segmentLengths[game.index];
        game.listensLeft = guessClamp(guessFilters.listenCount, 1, 10, 3);
        renderGuessGame();
        return true;
      }
      const { reserves } = game.weekly;
      while (reserves.length) {
        const next = reserves.shift();
        if (!openingsById.has(next) || game.ids.includes(next)) continue;
        game.ids[game.index] = next;
        delete game.options[game.index];
        delete game.segmentStarts[game.index];
        delete game.segmentLengths[game.index];
        game.listensLeft = 3;
        saveWeeklyProgress();
        renderGuessGame();
        return true;
      }
      setGuessMediaStatus('Запасные вопросы закончились. Закрой игру и повтори позже.', true);
      return true;
    }

    function renderGuessBuilder() {
      const years = [...new Set(openings.map(opening => Number(opening.year)).filter(Number.isFinite))].sort((a, b) => b - a);
      const users = guessUserOptions();
      const selectedUsers = new Set((guessFilters.users || []).map(normalizeNickname).filter(Boolean));
      const candidates = getGuessCandidates();
      const count = guessClamp(guessFilters.count, 1, 200, 50);
      const clipSeconds = guessClamp(guessFilters.clipSeconds, 1, 90, 10);
      const listenCount = guessClamp(guessFilters.listenCount, 1, 10, 3);
      const resultRows = guessResultIds.map(id => openingsById.get(String(id))).filter(Boolean);
      const sourceDisabled = guessFilters.source !== 'ratings';
      const canResume = guessGameState && guessGameState.ids?.length && guessResultIds.join('|') === guessGameState.ids.join('|');

      appEl.innerHTML = `
        <div class="ev-guess-shell">
          ${weeklyMarkup()}
          <section class="ev-panel-head">
            <div>
              <div class="ev-section-label">Конструктор</div>
              <h2>Угадай опенинг</h2>
              <div class="ev-hint">Настрой песни, длительность фрагмента и число прослушиваний. В выборку попадут только проверенные прямые видеофайлы и доступные YouTube-ролики.</div>
            </div>
          </section>

          <section class="ev-guess-filter-card">
            <div class="ev-guess-card-head">
              <div>
                <h3>Основные параметры</h3>
                <div class="ev-hint">Во всех списках по умолчанию выбрано «Все».</div>
              </div>
              <button type="button" class="ev-btn-ghost" id="ev-guess-reset">Сбросить фильтры</button>
            </div>

            <div class="ev-guess-grid">
              <label class="ev-guess-field wide">
                <span class="ev-guess-label">Поиск</span>
                <input id="ev-guess-search" type="text" value="${escapeHtml(guessFilters.search)}" placeholder="Название, студия, исполнитель…" />
              </label>

              <label class="ev-guess-field full">
                <span class="ev-guess-label">Количество песен</span>
                <div class="ev-guess-count-row">
                  <input id="ev-guess-count-range" type="range" min="1" max="200" step="1" value="${count}" />
                  <input id="ev-guess-count-number" type="number" min="1" max="200" step="1" value="${count}" />
                </div>
              </label>

              <div class="ev-guess-field full">
                <span class="ev-guess-label">Режим игры</span>
                <div class="ev-guess-segmented" id="ev-guess-play-mode">
                  <button type="button" data-play-mode="standard" class="${guessFilters.playMode !== 'lives' ? 'active' : ''}">Обычный</button>
                  <button type="button" data-play-mode="lives" class="${guessFilters.playMode === 'lives' ? 'active' : ''}">3 HP</button>
                </div>
                <span class="ev-guess-note">В режиме 3 HP каждый неправильный ответ отнимает одну жизнь. Игра идёт до конца подборки или пока не закончатся все жизни.</span>
              </div>

              <div class="ev-guess-field full">
                <span class="ev-guess-label">Формат ответа</span>
                <div class="ev-guess-segmented" id="ev-guess-answer-mode">
                  <button type="button" data-answer-mode="four" class="${guessFilters.answerMode === 'four' ? 'active' : ''}">4 варианта</button>
                  <button type="button" data-answer-mode="manual" class="${guessFilters.answerMode === 'manual' ? 'active' : ''}">Ввести самому</button>
                </div>
                <span class="ev-guess-label" style="margin-top:7px;">Что нужно угадать</span>
                <div class="ev-guess-segmented" id="ev-guess-answer-target">
                  <button type="button" data-answer-target="song" class="${guessFilters.answerTarget === 'song' ? 'active' : ''}">Конкретную песню</button>
                  <button type="button" data-answer-target="franchise" class="${guessFilters.answerTarget === 'franchise' ? 'active' : ''}">Франшизу</button>
                </div>
                <span class="ev-guess-note">В режиме франшизы песни без заполненного поля «Франшиза» не участвуют.</span>
              </div>

              <label class="ev-guess-field wide">
                <span class="ev-guess-label">Длина фрагмента, секунд</span>
                <div class="ev-guess-count-row">
                  <input id="ev-guess-seconds-range" type="range" min="1" max="90" step="1" value="${clipSeconds}" />
                  <input id="ev-guess-seconds-number" type="number" min="1" max="90" step="1" value="${clipSeconds}" />
                </div>
                <span class="ev-guess-note">Максимум — 90 секунд. Если доступная часть ролика короче выбранной длины, она воспроизводится целиком.</span>
              </label>

              <label class="ev-guess-field wide">
                <span class="ev-guess-label">Количество прослушиваний</span>
                <div class="ev-guess-count-row">
                  <input id="ev-guess-listens-range" type="range" min="1" max="10" step="1" value="${listenCount}" />
                  <input id="ev-guess-listens-number" type="number" min="1" max="10" step="1" value="${listenCount}" />
                </div>
                <span class="ev-guess-note">Для каждого вопроса проигрывается один и тот же случайный фрагмент.</span>
              </label>

              <label class="ev-guess-field">
                <span class="ev-guess-label">Тип</span>
                <select id="ev-guess-type">
                  <option value="" ${!guessFilters.type ? 'selected' : ''}>Все</option>
                  <option value="OP" ${guessFilters.type === 'OP' ? 'selected' : ''}>Только OP</option>
                  <option value="ED" ${guessFilters.type === 'ED' ? 'selected' : ''}>Только ED</option>
                </select>
              </label>

              <div class="ev-guess-field wide">
                <span class="ev-guess-label">Начало диапазона</span>
                <div class="ev-season-range-pair">
                  <select id="ev-guess-from-year">${seasonRangeYearOptions(years, guessFilters.fromYear, 'С самого раннего года')}</select>
                  <select id="ev-guess-from-season">${seasonRangeSeasonOptions(guessFilters.fromSeason)}</select>
                </div>
              </div>

              <div class="ev-guess-field wide">
                <span class="ev-guess-label">Конец диапазона</span>
                <div class="ev-season-range-pair">
                  <select id="ev-guess-to-year">${seasonRangeYearOptions(years, guessFilters.toYear, 'По самый поздний год')}</select>
                  <select id="ev-guess-to-season">${seasonRangeSeasonOptions(guessFilters.toSeason)}</select>
                </div>
                <span class="ev-guess-note">Обе границы включаются в выборку.</span>
              </div>

              <label class="ev-guess-field wide">
                <span class="ev-guess-label">Китайские, фильмы и укороченные</span>
                <select id="ev-guess-content">
                  <option value="all" ${guessFilters.content === 'all' ? 'selected' : ''}>Все</option>
                  <option value="default" ${guessFilters.content === 'default' ? 'selected' : ''}>Без китайских, фильмов и укороченных</option>
                  <option value="chinese" ${guessFilters.content === 'chinese' ? 'selected' : ''}>С китайскими</option>
                  <option value="movie" ${guessFilters.content === 'movie' ? 'selected' : ''}>С фильмами</option>
                  <option value="shortened" ${guessFilters.content === 'shortened' ? 'selected' : ''}>С укороченными</option>
                  <option value="chinese-movie" ${guessFilters.content === 'chinese-movie' ? 'selected' : ''}>С китайскими и фильмами</option>
                  <option value="chinese-shortened" ${guessFilters.content === 'chinese-shortened' ? 'selected' : ''}>С китайскими и укороченными</option>
                  <option value="movie-shortened" ${guessFilters.content === 'movie-shortened' ? 'selected' : ''}>С фильмами и укороченными</option>
                </select>
              </label>

              <div class="ev-guess-field full ev-exclusion-field">
                <span class="ev-guess-label">Кого НЕ будет в игре</span>
                <select id="ev-guess-excluded" class="ev-exclusion-native" multiple hidden>${gameExcludedEntityOptions(guessFilters.excludedEntities)}</select>
                <span class="ev-guess-note">Выбранные студии, режиссёры, исполнители и франшизы полностью исключаются из подборки.</span>
              </div>


              <label class="ev-guess-field wide">
                <span class="ev-guess-label">Откуда брать песни</span>
                <select id="ev-guess-source">
                  <option value="all" ${guessFilters.source === 'all' ? 'selected' : ''}>Из всей базы</option>
                  <option value="ratings" ${guessFilters.source === 'ratings' ? 'selected' : ''}>По оценкам пользователей</option>
                </select>
                <span class="ev-guess-note">Если аккаунты не отмечены или отмечены все, заполненные условия применяются к средним оценкам всех пользователей.</span>
              </label>

              <div class="ev-guess-field wide" style="${sourceDisabled ? 'opacity:.58;' : ''}">
                <span class="ev-guess-label">Пользователи основной страницы</span>
                <div class="ev-guess-users" id="ev-guess-users">
                  ${users.length ? users.map(user => {
                    const active = selectedUsers.has(user.key);
                    return `<label class="ev-guess-user ${active ? 'active' : ''}"><input type="checkbox" value="${escapeHtml(user.key)}" ${active ? 'checked' : ''} ${sourceDisabled ? 'disabled' : ''} /><span>${escapeHtml(user.avatar ? `${user.avatar} ` : '')}${escapeHtml(user.nickname)}</span></label>`;
                  }).join('') : '<span class="ev-guess-note">Пользователи ещё не загрузились.</span>'}
                </div>
                <span class="ev-guess-note">Никто не отмечен = средняя по всем пользователям. Выбрано: ${selectedUsers.size || 'все'}.</span>
              </div>

              <div class="ev-guess-field full" style="${sourceDisabled ? 'opacity:.58;' : ''}">
                <span class="ev-guess-label">Фильтры по оценкам</span>
                <div class="ev-guess-rating-logic">
                  <div class="ev-guess-segmented" id="ev-guess-score-logic">
                    <button type="button" data-score-logic="and" class="${guessFilters.scoreLogic !== 'or' ? 'active' : ''}" ${sourceDisabled ? 'disabled' : ''}>И — выполнить все</button>
                    <button type="button" data-score-logic="or" class="${guessFilters.scoreLogic === 'or' ? 'active' : ''}" ${sourceDisabled ? 'disabled' : ''}>ИЛИ — достаточно одного</button>
                  </div>
                </div>
                ${[
                  ['overall', 'Общая оценка', guessFilters.scoreOverallCmp, guessFilters.scoreOverallValue],
                  ['song', 'Оценка песни', guessFilters.scoreSongCmp, guessFilters.scoreSongValue],
                  ['visual', 'Оценка визуала', guessFilters.scoreVisualCmp, guessFilters.scoreVisualValue]
                ].map(([key, label, cmp, value]) => `
                  <div class="ev-guess-rating-row">
                    <div class="ev-guess-rating-name">${escapeHtml(label)}</div>
                    <select id="ev-guess-score-${key}-cmp" ${sourceDisabled ? 'disabled' : ''}>
                      <option value="gte" ${cmp === 'gte' ? 'selected' : ''}>Больше или равно</option>
                      <option value="gt" ${cmp === 'gt' ? 'selected' : ''}>Больше</option>
                      <option value="eq" ${cmp === 'eq' ? 'selected' : ''}>Равно</option>
                      <option value="lte" ${cmp === 'lte' ? 'selected' : ''}>Меньше или равно</option>
                      <option value="lt" ${cmp === 'lt' ? 'selected' : ''}>Меньше</option>
                    </select>
                    <input id="ev-guess-score-${key}-value" type="number" min="0.5" max="10" step="0.5" value="${escapeHtml(value ?? '')}" placeholder="не учитывать" ${sourceDisabled ? 'disabled' : ''} />
                  </div>
                `).join('')}
                <span class="ev-guess-note">Пустое поле не участвует в фильтрации. Для всех пользователей используются средние оценки; при выборе отдельных аккаунтов условия проверяются по оценке каждого выбранного пользователя.</span>
              </div>
            </div>

            <div class="ev-guess-create-row">
              <div class="ev-guess-preview" id="ev-guess-preview">Под фильтры и по типу ссылки подходит: <strong>${candidates.length}</strong>. Перед запуском источники будут проверены. Планируется выбрать: <strong id="ev-guess-preview-count">${Math.min(count, candidates.length)}</strong>.</div>
              <div class="ev-actions">
                <button type="button" class="ev-btn-secondary" id="ev-guess-create-collection">Создать подборку</button>
                <button type="button" class="ev-btn-main" id="ev-guess-create" ${!candidates.length ? 'disabled' : ''}>Создать угадайку</button>
              </div>
            </div>
          </section>

          ${renderGuessCollectionBuilder(candidates, count)}

          <section class="ev-guess-results-card">
            <div class="ev-guess-card-head">
              <div>
                <h3>Выбранные песни</h3>
                <div class="ev-hint">${escapeHtml(guessMessage || 'Нажми «Создать угадайку», чтобы сформировать случайную выборку.')}</div>
              </div>
              ${resultRows.length ? `<button type="button" class="ev-btn-secondary" id="ev-guess-open-game">${canResume ? (guessGameState.completed ? 'Открыть результат' : 'Продолжить игру') : 'Начать игру'}</button>` : ''}
            </div>
            ${resultRows.length ? `<details class="ev-guess-collapse">
              <summary>Показать выбранные песни (${resultRows.length})</summary>
              <div class="ev-guess-collapse-content">
                <div class="ev-guess-result-grid">${resultRows.map(renderGuessResultCard).join('')}</div>
              </div>
            </details>` : '<div class="ev-guess-empty">Пока ничего не выбрано.</div>'}
          </section>

          ${renderSavedGuessCollections()}
        </div>
      `;
      for (const button of appEl.querySelectorAll('[data-weekly]')) {
        button.onclick = () => startWeekly(button.dataset.weekly);
      }
      for (const button of appEl.querySelectorAll('[data-weekly-sync]')) {
        button.onclick = () => publishWeekly(savedWeekly(weeklyKey(button.dataset.weeklySync)));
      }
      bindGuessControls(candidates.length);
      if (['OP', 'ED'].includes(weeklyRequested) && openings.length) {
        const type = weeklyRequested;
        weeklyRequested = null;
        void startWeekly(type);
      }
    }

    function bindGuessControls(candidateCount = 0) {
      const clearSelectionAndRender = () => {
        resetGuessGame(true);
        render();
      };
      const setAndRender = (selector, key, parser = value => value, eventName = 'change') => {
        const el = $(selector);
        if (!el) return;
        el.addEventListener(eventName, () => {
          guessFilters[key] = parser(el.value);
          if (['fromYear', 'fromSeason', 'toYear', 'toSeason'].includes(key)) Object.assign(guessFilters, normalizeSeasonRange(guessFilters));
          clearSelectionAndRender();
        });
      };

      setAndRender('#ev-guess-search', 'search', value => String(value || ''), 'change');
      setAndRender('#ev-guess-type', 'type');
      setAndRender('#ev-guess-from-year', 'fromYear', value => String(value || ''));
      setAndRender('#ev-guess-from-season', 'fromSeason');
      setAndRender('#ev-guess-to-year', 'toYear', value => String(value || ''));
      setAndRender('#ev-guess-to-season', 'toSeason');
      setAndRender('#ev-guess-content', 'content');
      bindGameExclusionSelect('#ev-guess-excluded', values => { guessFilters.excludedEntities = values; clearSelectionAndRender(); });
      setAndRender('#ev-guess-source', 'source');
      setAndRender('#ev-guess-score-overall-cmp', 'scoreOverallCmp');
      setAndRender('#ev-guess-score-song-cmp', 'scoreSongCmp');
      setAndRender('#ev-guess-score-visual-cmp', 'scoreVisualCmp');
      const optionalScore = value => {
        const raw = String(value ?? '').trim();
        if (!raw) return '';
        const number = Number(raw);
        return Number.isFinite(number) ? Math.max(.5, Math.min(10, number)) : '';
      };
      setAndRender('#ev-guess-score-overall-value', 'scoreOverallValue', optionalScore);
      setAndRender('#ev-guess-score-song-value', 'scoreSongValue', optionalScore);
      setAndRender('#ev-guess-score-visual-value', 'scoreVisualValue', optionalScore);

      const bindRangePair = (rangeSelector, numberSelector, key, min, max, fallback, updatePreview = false) => {
        const range = $(rangeSelector);
        const number = $(numberSelector);
        const update = value => {
          const next = guessClamp(value, min, max, fallback);
          guessFilters[key] = next;
          if (range) range.value = String(next);
          if (number) number.value = String(next);
          if (updatePreview) {
            const previewCount = $('#ev-guess-preview-count');
            if (previewCount) previewCount.textContent = String(Math.min(next, candidateCount));
          }
          if (key === 'count' && guessCollectionDraft.open) {
            guessCollectionDraft.autoCount = guessClamp(guessCollectionDraft.autoCount, 0, next, next);
            const totalEl = $('#ev-guess-collection-total');
            const leftEl = $('#ev-guess-collection-left');
            const autoRange = $('#ev-guess-collection-auto-range');
            const autoNumber = $('#ev-guess-collection-auto-number');
            const added = getGuessCollectionDraftIds().length;
            if (totalEl) totalEl.textContent = String(next);
            if (leftEl) leftEl.textContent = String(Math.max(0, next - added));
            if (autoRange) { autoRange.max = String(next); autoRange.value = String(guessCollectionDraft.autoCount); }
            if (autoNumber) { autoNumber.max = String(next); autoNumber.value = String(guessCollectionDraft.autoCount); }
          }
        };
        range?.addEventListener('input', () => update(range.value));
        number?.addEventListener('input', () => update(number.value));
        number?.addEventListener('change', () => update(number.value));
      };
      bindRangePair('#ev-guess-count-range', '#ev-guess-count-number', 'count', 1, 200, 50, true);
      bindRangePair('#ev-guess-seconds-range', '#ev-guess-seconds-number', 'clipSeconds', 1, 90, 10);
      bindRangePair('#ev-guess-listens-range', '#ev-guess-listens-number', 'listenCount', 1, 10, 3);

      document.querySelectorAll('[data-score-logic]').forEach(button => {
        button.addEventListener('click', () => {
          guessFilters.scoreLogic = button.dataset.scoreLogic === 'or' ? 'or' : 'and';
          clearSelectionAndRender();
        });
      });

      document.querySelectorAll('[data-answer-mode]').forEach(button => {
        button.addEventListener('click', () => {
          guessFilters.answerMode = button.dataset.answerMode === 'manual' ? 'manual' : 'four';
          document.querySelectorAll('[data-answer-mode]').forEach(item => item.classList.toggle('active', item === button));
          resetGuessGame(false);
        });
      });

      document.querySelectorAll('[data-play-mode]').forEach(button => {
        button.addEventListener('click', () => {
          guessFilters.playMode = button.dataset.playMode === 'lives' ? 'lives' : 'standard';
          document.querySelectorAll('[data-play-mode]').forEach(item => item.classList.toggle('active', item === button));
          resetGuessGame(false);
        });
      });

      document.querySelectorAll('[data-answer-target]').forEach(button => {
        button.addEventListener('click', () => {
          guessFilters.answerTarget = button.dataset.answerTarget === 'franchise' ? 'franchise' : 'song';
          clearSelectionAndRender();
        });
      });

      document.querySelectorAll('#ev-guess-users input[type="checkbox"]').forEach(input => {
        input.addEventListener('change', () => {
          const current = new Set((guessFilters.users || []).map(normalizeNickname).filter(Boolean));
          const key = normalizeNickname(input.value);
          if (input.checked) current.add(key);
          else current.delete(key);
          guessFilters.users = [...current];
          clearSelectionAndRender();
        });
      });

      $('#ev-guess-reset')?.addEventListener('click', () => {
        Object.assign(guessFilters, {
          search: '', count: 50, answerMode: 'four', answerTarget: 'song', playMode: 'standard', clipSeconds: 10, listenCount: 3,
          source: 'all', type: '', fromYear: '', fromSeason: 'winter', toYear: '', toSeason: 'fall', studio: '', director: '', performer: '', franchise: '',
          content: 'all', users: [], scoreLogic: 'and',
          scoreOverallCmp: 'gte', scoreOverallValue: '',
          scoreSongCmp: 'gte', scoreSongValue: '',
          scoreVisualCmp: 'gte', scoreVisualValue: ''
        });
        resetGuessGame(true);
        render();
      });

      $('#ev-guess-create-collection')?.addEventListener('click', () => openGuessCollectionBuilder());
      $('#ev-guess-collection-close')?.addEventListener('click', closeGuessCollectionBuilder);

      const collectionTitleInput = $('#ev-guess-collection-title');
      collectionTitleInput?.addEventListener('input', () => {
        guessCollectionDraft.title = collectionTitleInput.value;
      });

      const collectionAutoRange = $('#ev-guess-collection-auto-range');
      const collectionAutoNumber = $('#ev-guess-collection-auto-number');
      const updateCollectionAuto = value => {
        const total = guessClamp(guessFilters.count, 1, 200, 50);
        const next = guessClamp(value, 0, total, total);
        guessCollectionDraft.autoCount = next;
        if (collectionAutoRange) collectionAutoRange.value = String(next);
        if (collectionAutoNumber) collectionAutoNumber.value = String(next);
      };
      collectionAutoRange?.addEventListener('input', () => updateCollectionAuto(collectionAutoRange.value));
      collectionAutoNumber?.addEventListener('input', () => updateCollectionAuto(collectionAutoNumber.value));
      collectionAutoNumber?.addEventListener('change', () => updateCollectionAuto(collectionAutoNumber.value));

      $('#ev-guess-collection-auto')?.addEventListener('click', fillGuessCollectionAuto);
      $('#ev-guess-collection-save')?.addEventListener('click', saveGuessCollection);
      const collectionSearch = $('#ev-guess-collection-search');
      collectionSearch?.addEventListener('input', () => {
        guessCollectionDraft.search = collectionSearch.value;
        renderGuessCollectionSuggestions(collectionSearch.value);
      });
      collectionSearch?.addEventListener('focus', () => renderGuessCollectionSuggestions(collectionSearch.value));
      document.querySelectorAll('[data-collection-remove]').forEach(button => {
        button.addEventListener('click', () => {
          const id = String(button.dataset.collectionRemove || '');
          guessCollectionDraft.autoIds = (guessCollectionDraft.autoIds || []).filter(value => String(value) !== id);
          guessCollectionDraft.manualIds = (guessCollectionDraft.manualIds || []).filter(value => String(value) !== id);
          guessCollectionStatus = 'Песня удалена из подборки.';
          render();
        });
      });

      document.querySelectorAll('[data-collection-play]').forEach(button => {
        button.addEventListener('click', () => {
          const row = guessCollections.find(item => String(item.id) === String(button.dataset.collectionPlay));
          if (row) playGuessCollection(row);
        });
      });
      document.querySelectorAll('[data-collection-edit]').forEach(button => {
        button.addEventListener('click', () => {
          const row = guessCollections.find(item => String(item.id) === String(button.dataset.collectionEdit));
          if (row && canManageGuessCollection(row)) openGuessCollectionBuilder(row);
        });
      });
      document.querySelectorAll('[data-collection-delete]').forEach(button => {
        button.addEventListener('click', async () => {
          const row = guessCollections.find(item => String(item.id) === String(button.dataset.collectionDelete));
          if (!row || !canManageGuessCollection(row)) return;
          if (!window.confirm(`Удалить подборку «${row.title || 'Без названия'}»?`)) return;
          try {
            await deleteDoc(doc(db, 'guessCollections', String(row.id)));
          } catch (error) {
            console.error('guess collection delete failed', error);
            guessCollectionStatus = 'Не удалось удалить подборку.';
            render();
          }
        });
      });

      $('#ev-guess-create')?.addEventListener('click', async () => {
        const candidates = getGuessCandidates();
        const wanted = guessClamp(guessFilters.count, 1, 200, 50);
        const button = $('#ev-guess-create');
        const preview = $('#ev-guess-preview');
        if (button) {
          button.disabled = true;
          button.textContent = 'Проверка источников…';
        }
        resetGuessGame(true);
        const { selected, checked } = await selectValidatedGuessOpenings(candidates, wanted, (done, total, valid) => {
          if (button) button.textContent = `Проверка ${done}/${total}`;
          if (preview) preview.innerHTML = `Проверено: <strong>${done}</strong> из <strong>${total}</strong>. Рабочих источников найдено: <strong>${valid}</strong>.`;
        });
        guessResultIds = selected.map(opening => String(opening.id));
        const rejected = Math.max(0, checked - selected.length);
        guessMessage = selected.length < wanted
          ? `Рабочих источников найдено ${selected.length} из запрошенных ${wanted}. Нерабочие или запрещённые для встраивания ссылки исключены.`
          : `Создана выборка из ${selected.length} песен. При проверке исключено нерабочих источников: ${rejected}.`;
        render();
        if (guessResultIds.length) beginGuessGame(guessResultIds);
      });

      $('#ev-guess-open-game')?.addEventListener('click', () => {
        const sameSelection = guessGameState && guessResultIds.join('|') === (guessGameState.ids || []).join('|');
        if (sameSelection) renderGuessGame();
        else beginGuessGame(guessResultIds);
      });
    }


    function renderBasketStage() {
      if (!isAdmin()) {
        appEl.innerHTML = '<div class="ev-empty">Корзина доступна только админу.</div>';
        return;
      }
      const state = removeMissingBasketIds(getBasketState(activeSeason));
      const basketErrorHtml = eventBasketError ? `<div class="ev-empty" style="border-color:rgba(255,46,99,.55); color:var(--pink); margin-bottom:12px;">${escapeHtml(eventBasketError)}</div>` : '';
      appEl.innerHTML = `
        <section class="ev-panel-head">
          <div>
            <div class="ev-section-label">Корзина</div>
            <h2>${CURRENT_EVENT_YEAR} · отбор OP для сезона</h2>
            <div class="ev-hint">Сюда попадают OP, добавленные с основной страницы сезонов. Разложи их по корзинам, выбери лимит 10/15/20 и подтверди набор: гарантированные OP попадут в сезон для оценки.</div>
          </div>
        </section>
        ${basketErrorHtml}
        <section class="ev-stage-layout">
          <aside class="ev-years">
            <div class="ev-year-title">${CURRENT_EVENT_YEAR}</div>
            <div class="ev-season-buttons">
              ${SEASONS.map(season => renderBasketSeasonButton(season)).join('')}
            </div>
          </aside>
          <section class="ev-content">
            ${renderBasketContent(state)}
          </section>
        </section>
      `;
      bindBasketEvents();
    }

    function renderBasketSeasonButton(season) {
      const state = getBasketState(season);
      const allCount = basketAllIds(state).length;
      const selected = getSeasonState(season).selectedOpeningIds.length;
      const cls = ['ev-season-btn'];
      if (season === activeSeason) cls.push('active');
      return `
        <button class="${cls.join(' ')}" data-basket-season="${season}">
          <span>${escapeHtml(SEASON_LABEL[season])}</span>
          <span class="ev-season-meta">${allCount} в корзине<br>${state.buckets.guaranteed.length}/${state.target} гарант · сезон ${selected}</span>
        </button>
      `;
    }

    function renderBasketContent(state) {
      const unassignedCount = state.buckets.unassigned.length;
      const guaranteedCount = state.buckets.guaranteed.length;
      const canConfirm = unassignedCount === 0 && guaranteedCount === state.target;
      const status = canConfirm
        ? '<div class="ev-status-line ok">Можно подтвердить: нераспределённых нет, гарантированных ровно нужное число.</div>'
        : `<div class="ev-status-line warn">Для подтверждения нужно: нераспределённых 0, гарантированных ${state.target}. Сейчас: нераспределённых ${unassignedCount}, гарантированных ${guaranteedCount}.</div>`;
      return `
        <div class="ev-content-head">
          <div>
            <div class="ev-content-title">${escapeHtml(SEASON_LABEL[state.season])} ${state.year}</div>
            <div class="ev-content-sub">Корзина сезона · ${basketAllIds(state).length} OP всего</div>
            ${status}
          </div>
        </div>
        <div class="ev-target-row">
          <span class="ev-hint">Количество гарантированных:</span>
          ${[10,15,20].map(n => `<button class="ev-target-btn ${state.target === n ? 'active' : ''}" data-basket-target="${n}">${n}</button>`).join('')}
        </div>
        <div class="ev-basket-grid">
          ${renderBasketColumn(state, 'unassigned', 'Нераспределённая')}
          ${renderBasketColumn(state, 'guaranteed', 'Гарантированная')}
          ${renderBasketColumn(state, 'variable', 'Вариативная')}
        </div>
        <div class="ev-basket-confirm-row">
          <div class="ev-basket-status">После подтверждения в «Первый этап» попадут только OP из гарантированной корзины.</div>
          <button class="ev-btn-main" id="ev-confirm-basket" ${canConfirm ? '' : 'disabled'}>Подтвердить сезон</button>
        </div>
      `;
    }

    function renderBasketColumn(state, bucket, title) {
      const ids = state.buckets[bucket] || [];
      return `
        <section class="ev-basket-col">
          <div class="ev-basket-col-head">
            <div class="ev-basket-col-title">${escapeHtml(title)}</div>
            <div class="ev-basket-count">${ids.length} ${state.eventKind === 'ending-year' ? 'ED' : 'OP'}</div>
          </div>
          <div class="ev-basket-list">
            ${ids.length ? ids.map(id => renderBasketCard(state, id, bucket)).join('') : '<div class="ev-empty" style="padding:20px 10px;">Пусто</div>'}
          </div>
        </section>
      `;
    }

    function renderBasketCard(state, openingId, bucket) {
      const opening = openingsById.get(String(openingId));
      if (!opening) return '';
      const meta = [opening.year, SEASON_LABEL[opening.season], opening.performers?.length ? opening.performers.join(', ') : 'исполнитель —'].filter(Boolean).join(' · ');
      const buttons = [];
      if (bucket !== 'guaranteed') buttons.push(`<button class="ev-basket-move" ${state.eventKind === 'ending-year' ? 'data-ending-basket-move' : 'data-basket-move'}="guaranteed" data-id="${escapeHtml(opening.id)}">в гарант</button>`);
      if (bucket !== 'variable') buttons.push(`<button class="ev-basket-move" ${state.eventKind === 'ending-year' ? 'data-ending-basket-move' : 'data-basket-move'}="variable" data-id="${escapeHtml(opening.id)}">в вариатив</button>`);
      if (bucket !== 'unassigned') buttons.push(`<button class="ev-basket-move" ${state.eventKind === 'ending-year' ? 'data-ending-basket-move' : 'data-basket-move'}="unassigned" data-id="${escapeHtml(opening.id)}">назад</button>`);
      return `
        <article class="ev-basket-card">
          <div class="ev-basket-card-title">${escapeHtml(opening.title)}</div>
          <div class="ev-basket-card-meta">${escapeHtml(meta)}</div>
          <div class="ev-basket-actions">${buttons.join('')}</div>
        </article>
      `;
    }

    function bindBasketEvents() {
      document.querySelectorAll('[data-basket-season]').forEach(btn => {
        btn.addEventListener('click', () => {
          activeSeason = btn.dataset.basketSeason;
          render();
        });
      });
      document.querySelectorAll('[data-basket-target]').forEach(btn => {
        btn.addEventListener('click', () => setBasketTarget(activeSeason, Number(btn.dataset.basketTarget)));
      });
      document.querySelectorAll('[data-basket-move]').forEach(btn => {
        btn.addEventListener('click', () => moveBasketItem(activeSeason, btn.dataset.id, btn.dataset.basketMove));
      });
      $('#ev-confirm-basket')?.addEventListener('click', () => confirmBasketSeason(getBasketState(activeSeason)));
    }

    function confirmBasketSeason(state) {
      const fresh = getBasketState(state.season);
      if (fresh.buckets.unassigned.length !== 0 || fresh.buckets.guaranteed.length !== fresh.target) return;
      const selectedOpeningIds = fresh.buckets.guaranteed.filter(id => openingsById.has(String(id))).slice(0, fresh.target);
      saveLocalSeasonDoc(fresh.key, {
        stage: 'first',
        year: CURRENT_EVENT_YEAR,
        season: fresh.season,
        seasonKey: fresh.key,
        selectedOpeningIds,
        source: 'basket-firebase',
        basketTarget: fresh.target,
        semifinalOpeningIds: [],
        semifinalTieWinnerIds: []
      });
      activeStage = 'first';
      activeSeason = fresh.season;
      render();
    }

    function renderPlaceholder(stage) {
      appEl.innerHTML = `
        <section class="ev-panel-head">
          <div>
            <div class="ev-section-label">${escapeHtml(STAGE_LABEL[stage])}</div>
            <h2>${escapeHtml(STAGE_LABEL[stage])}</h2>
            <div class="ev-hint">Эта вкладка пока заготовлена. Дальше можно будет подтянуть сюда победителей предыдущего этапа.</div>
          </div>
        </section>
        <div class="ev-box ev-placeholder">Пока пусто.</div>
      `;
    }

    function renderSemiStage() {
      if (!isAdmin()) {
        appEl.innerHTML = '<div class="ev-empty">Полуфинальная корзина доступна только админу.</div>';
        return;
      }
      const rows = getAllSemifinalRows();
      const wildcardPlan = getSemifinalWildcardPlan();
      appEl.innerHTML = `
        <section class="ev-panel-head">
          <div>
            <div class="ev-section-label">Полуфинал</div>
            <h2>Корзина полуфинала</h2>
            <div class="ev-hint">Сезонные гарантированные проходы сохраняются отдельно. Если сезон ещё не закончен, но его полностью оценили хотя бы 10 участников, в топе сезона предварительно показываются текущие проходящие по сумме баллов. Дополнительные слоты показывают гарантированную часть и потенциальные строки до текущего максимума сетки, без расчёта будущих баллов.</div>
          </div>
        </section>
        <div class="ev-semi-grid">
          ${SEASONS.map(season => renderSemiSeason(season)).join('')}
        </div>
        ${renderWildcardSemifinalPanel(wildcardPlan)}
        ${renderEgortosPickPanel(getEgortosPickPlan())}
        <div class="ev-status-line ${rows.length ? 'ok' : 'warn'}" style="margin-top:12px;">Всего в корзине полуфинала: ${rows.length} OP.</div>
      `;
      bindSemiEvents();
    }

    function renderSemiSeason(season) {
      const state = getSeasonState(season);
      const ids = getDirectSemifinalIdsForState(state);
      const potentialPlan = getSeasonPotentialWinnerRows(state);
      let items = '';
      let hint = `${ids.length} OP в корзине полуфинала`;

      if (ids.length) {
        items = ids.map((id, idx) => {
          const opening = openingsById.get(String(id));
          if (!opening) return '';
          const sum = sumForOpeningInSeason(state.key, id);
          return `<div class="ev-semi-item"><span class="oc-profile-rank">${idx + 1}</span><span class="ev-winner-name">${escapeHtml(opening.title)}</span><span class="ev-semi-score">${sum.total} б.</span></div>`;
        }).join('');
      } else if (potentialPlan.rows.length) {
        hint = `Предварительно: ${potentialPlan.completedParticipants}/15 участников завершили оценивание · сейчас проходят ${potentialPlan.rows.length}/${potentialPlan.winnerCount}`;
        items = potentialPlan.rows.map((row, idx) => {
          const opening = openingsById.get(String(row.id));
          return `<div class="ev-semi-item potential"><span class="oc-profile-rank">${idx + 1}</span><span class="ev-winner-name">${escapeHtml(opening?.title || row.title)}</span><span class="ev-semi-score">${row.total} б.</span></div>`;
        }).join('');
      } else {
        const completed = getCompletedParticipantCount(state);
        hint = completed > 0 ? `${completed}/15 участников завершили оценивание` : 'Оценивание ещё не началось';
        items = '<div class="ev-empty" style="padding:18px 8px;">Потенциальные проходящие появятся после завершения оценок хотя бы 10 участниками.</div>';
      }

      return `
        <section class="ev-semi-season">
          <h3>${escapeHtml(SEASON_LABEL[season])} ${CURRENT_EVENT_YEAR}</h3>
          <div class="ev-winner-hint">${escapeHtml(hint)}</div>
          <div style="margin-top:8px;">${items}</div>
        </section>
      `;
    }

    function renderWildcardSemifinalPanel(plan = getSemifinalWildcardPlan()) {
      const confirmedText = plan.confirmedStates?.length
        ? plan.confirmedStates.map(state => `${SEASON_LABEL[state.season]} (+${getWildcardSlotCountForSeason(state)})`).join(', ')
        : 'нет подтверждённых сезонов';
      const completedText = plan.completedStates.length
        ? plan.completedStates.map(state => SEASON_LABEL[state.season]).join(', ')
        : 'нет';
      const expectedGuaranteed = Math.min(plan.earnedSlots || 0, plan.ranked.length);
      let status = '';
      if (!plan.completedStates.length) {
        status = `Пока нет полностью оценённых сезонов для гарантированного добора. Потенциальный максимум по сетке: ${plan.slots} слотов.`;
      } else if (!plan.ready && plan.overflow > 0) {
        status = `На границе гарантированного прохода ничья. Нужно исключить ещё ${Math.max(0, plan.overflow - plan.excluded.length)} OP.`;
      } else if (expectedGuaranteed > 0) {
        status = `Гарантированно определено ${plan.finalIds.length}/${expectedGuaranteed}. Потенциальный максимум по сетке: ${plan.slots} слотов.`;
      } else {
        status = `Полностью оценённые сезоны есть, но пока нет доступных кандидатов для добора.`;
      }

      const visibleRows = Array.isArray(plan.visibleRows) ? plan.visibleRows : plan.ranked;
      const rows = visibleRows.map((row, idx) => {
        const opening = openingsById.get(String(row.id));
        const isPotential = !!row.potential;
        const isAbove = plan.above.some(x => x.id === row.id);
        const isTie = !isPotential && plan.tie.some(x => x.id === row.id) && plan.overflow > 0;
        const isExcluded = !isPotential && plan.excluded.includes(row.id);
        const isSelected = !isPotential && plan.ready && plan.finalIds.includes(row.id);
        const cls = ['ev-winner-row'];
        if (isPotential) cls.push('potential');
        if (isSelected || isAbove) cls.push('chosen');
        if (isTie) cls.push('tie');
        if (isExcluded) cls.push('bad');

        const action = isPotential
          ? '<span class="ev-status-line warn" style="margin:0;">потенциально</span>'
          : isTie
            ? `<button class="ev-winner-btn ${isExcluded ? 'active' : ''}" data-wildcard-minus="${escapeHtml(row.id)}">${isExcluded ? 'исключён −' : '− исключить'}</button>`
            : isSelected || isAbove
              ? '<span class="ev-status-line ok" style="margin:0;">прошёл ✓</span>'
              : '';


        return `
          <div class="${cls.join(' ')}">
            <div class="ev-winner-rank">${idx + 1}</div>
            <div>
              <div class="ev-winner-name">${escapeHtml(opening?.title || row.title)}</div>
              <div class="ev-winner-meta">${escapeHtml(SEASON_LABEL[row.season] || row.season)} · ${escapeHtml(row.count)} оценок</div>
            </div>
            <div class="ev-winner-score">${escapeHtml(row.total)} б.</div>
            <div>${action}</div>
          </div>
        `;
      }).join('');

      const canSave = expectedGuaranteed > 0 && plan.ready && plan.finalIds.length === expectedGuaranteed;
      return `
        <section class="ev-winner-panel" style="margin-top:16px;">
          <div class="ev-winner-head">
            <div>
              <div class="ev-winner-title">Дополнительные слоты полуфинала</div>
              <div class="ev-winner-hint">Подтверждённые сезоны: ${escapeHtml(confirmedText)}. Полностью оценены: ${escapeHtml(completedText)}.</div>
              <div class="ev-winner-hint">Потенциальный максимум по настройкам четырёх сезонов: ${plan.slots}. Сейчас гарантированно доступно ${plan.earnedSlots || 0}. Показано ${visibleRows.length}/${plan.slots} возможных строк. Базовые 2 уже входят в расчёт. При равной сумме сравниваем количество десяток, девяток и далее; алфавит — при полном совпадении.</div>
              <div class="ev-status-line ${canSave || plan.finalIds.length ? 'ok' : 'warn'}">${escapeHtml(status)}</div>
            </div>
            <div class="ev-actions">
              <button class="ev-btn-main" id="ev-save-wildcards" ${canSave ? '' : 'disabled'}>Сохранить гарантированные</button>
            </div>
          </div>
          <div class="ev-winner-list">${rows || '<div class="ev-empty">Гарантированные кандидаты появятся после полной оценки сезона.</div>'}</div>
        </section>
      `;
    }

    function renderEgortosPickPanel(plan = getEgortosPickPlan()) {
      const selected = plan.selectedIds.slice(0, 2);
      const selectedSet = new Set(selected.map(String));
      const selectedList = selected.length
        ? selected.map((id, idx) => {
            const opening = openingsById.get(String(id));
            const origin = findOpeningSeasonState(id);
            const sum = origin ? sumForOpeningInSeason(origin.key, id) : { total: 0, count: 0 };
            return `
              <div class="ev-semi-item">
                <span class="oc-profile-rank">${idx + 1}</span>
                <span class="ev-winner-name">${escapeHtml(opening?.title || id)}</span>
                <span class="ev-semi-score">${sum.total} б.</span>
              </div>
            `;
          }).join('')
        : '<div class="ev-empty" style="padding:18px 8px;">Пока ничего не выбрано</div>';

      const cards = plan.candidates.map(row => {
        const opening = openingsById.get(String(row.id));
        const active = selectedSet.has(String(row.id));
        const selectedIndex = selected.indexOf(String(row.id));
        const img = opening?.image ? `<img class="oc-track-image"${coverPositionAttribute(opening)} src="${escapeHtml(opening.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : 'OP';
        const countText = Number(row.count) ? `${row.count} оценок` : 'оценок нет';
        return `
          <button type="button" class="ev-egortos-card ${active ? 'active' : ''}" data-egortos-card="${escapeHtml(row.id)}" title="Выбрать ${escapeHtml(row.title)}">
            <div class="ev-egortos-thumb">${img}</div>
            <div>
              <div class="ev-egortos-title">${escapeHtml(row.title)}</div>
              <div class="ev-egortos-meta">${escapeHtml(SEASON_LABEL[row.season] || row.season)} · ${escapeHtml(countText)}</div>
              <div class="ev-egortos-score">${escapeHtml(row.total)} б.</div>
            </div>
            <span class="ev-egortos-badge">${active ? selectedIndex + 1 : '✓'}</span>
          </button>
        `;
      }).join('');

      return `
        <section class="ev-winner-panel" style="margin-top:16px;">
          <div class="ev-winner-head">
            <div>
              <div class="ev-winner-title">Выбрано Egortos'ом</div>
              <div class="ev-winner-hint">Всегда 2 слота. Можно выбрать только OP, которых нет выше: в гарантированных проходах сезонов и в дополнительных слотах. Кандидаты отсортированы по сумме баллов сверху вниз.</div>
              <div class="ev-status-line ${plan.ready ? 'ok' : 'warn'}">Выбрано ${plan.selectedIds.length}/2. Доступно кандидатов: ${plan.candidates.length}.</div>
            </div>
            <div class="ev-actions">
              <button class="ev-btn-main" id="ev-save-egortos-picks" ${plan.candidates.length >= 2 ? '' : 'disabled'}>Сохранить выбор</button>
            </div>
          </div>
          <div class="ev-egortos-selected">${selectedList}</div>
          <div class="ev-egortos-grid">${cards || '<div class="ev-empty">Нет доступных кандидатов для выбора.</div>'}</div>
        </section>
      `;
    }

    function bindSemiEvents() {
      document.querySelectorAll('[data-wildcard-minus]').forEach(btn => {
        btn.addEventListener('click', () => toggleWildcardExclusion(btn.dataset.wildcardMinus));
      });
      $('#ev-save-wildcards')?.addEventListener('click', () => saveWildcardSemifinalBasket());
      $('#ev-save-egortos-picks')?.addEventListener('click', () => {
        const picks = Array.from(document.querySelectorAll('[data-egortos-card].active')).map(card => card.dataset.egortosCard).filter(Boolean);
        saveEgortosPicks(picks);
      });
      document.querySelectorAll('[data-egortos-card]').forEach(card => {
        card.addEventListener('click', () => {
          const activeCards = Array.from(document.querySelectorAll('[data-egortos-card].active'));
          if (card.classList.contains('active')) {
            card.classList.remove('active');
          } else {
            if (activeCards.length >= 2) {
              activeCards[0].classList.remove('active');
            }
            card.classList.add('active');
          }
          const selectedCards = Array.from(document.querySelectorAll('[data-egortos-card].active'));
          document.querySelectorAll('[data-egortos-card]').forEach(c => {
            const badge = c.querySelector('.ev-egortos-badge');
            if (!badge) return;
            const idx = selectedCards.indexOf(c);
            badge.textContent = idx >= 0 ? String(idx + 1) : '✓';
          });
        });
      });
    }

    function renderGuestStage() {
      const endings = activeMode === 'endingrating';
      const states = endings ? findGuestEndingStates() : findGuestSeasonStates();
      const periodsLabel = endings ? 'полугодия' : 'сезоны';
      updateAccessUi();
      if (!states.length) {
        appEl.innerHTML = `
          <section class="ev-panel-head">
            <div>
              <div class="ev-section-label">Гостевой вход #${escapeHtml(String(guestSlot).padStart(2, '0'))}</div>
              <h2>Нет доступных ${endings ? 'полугодий' : 'сезонов'} для оценки</h2>
              <div class="ev-hint">${registeredSeasonProfile() ? `Твой аккаунт пока не приглашён в открытые ${periodsLabel}.` : `Ник должен совпадать с участником #${escapeHtml(String(guestSlot).padStart(2, '0'))}.`}</div>
            </div>
          </section>
        `;
        return;
      }
      appEl.innerHTML = `
        <section class="ev-panel-head">
          <div>
            <div class="ev-section-label">${endings ? 'Эндинги' : 'Сезоны'} для оценки</div>
            <h2>${CURRENT_EVENT_YEAR} · доступные открытые ${periodsLabel}</h2>
            <div class="ev-hint">Ты вошёл как ${registeredSeasonProfile() ? 'гость со своим аккаунтом' : `участник #${escapeHtml(String(guestSlot).padStart(2, '0'))}`}: <strong style="color:var(--cyan);">${escapeHtml(myName)}</strong>. ${registeredSeasonProfile() ? `Показаны все открытые ${periodsLabel}, куда приглашён твой аккаунт.` : `Показаны все открытые ${periodsLabel}, где этот ник стоит в указанной строке участника.`}</div>
          </div>
        </section>
        <div class="ev-guest-season-stack">
          ${states.map(state => `<section class="ev-content ev-guest-season" data-guest-season="${escapeHtml(state.season || state.period)}" data-guest-key="${escapeHtml(state.key)}">${renderGuestSeasonContent(state)}</section>`).join('')}
        </div>
      `;
      bindGuestEvents(states);
    }

    function renderGuestSeasonContent(state) {
      const allowed = isAllowedForSeason(state);
      const endings = state.eventKind === 'ending-year';
      const type = endings ? 'ED' : 'OP';
      const label = endings ? ENDING_PERIOD_META[state.period].label : SEASON_LABEL[state.season];
      return `
        <div class="ev-content-head">
          <div>
            <div class="ev-content-title">${escapeHtml(label)} ${state.year}</div>
            <div class="ev-content-sub">${state.selectedOpeningIds.length} ${type} · комментарий обязателен</div>
            <div class="ev-status-line ${allowed ? 'ok' : 'warn'}">${allowed ? `Можно оценивать ${type} ${endings ? 'полугодия' : 'сезона'}.` : 'Оценка недоступна для этого гостевого входа.'}</div>
          </div>
          <div class="ev-actions">
            <button class="ev-btn-secondary" data-guest-rate-all="${escapeHtml(state.key)}" ${!allowed || !state.selectedOpeningIds.length ? 'disabled' : ''}>Оценить все</button>
          </div>
        </div>
        <div class="ev-list">
          ${state.selectedOpeningIds.length ? state.selectedOpeningIds.map((id, idx) => renderOpeningRow(state, id, idx)).join('') : `<div class="ev-empty">В этом ${endings ? 'полугодии' : 'сезоне'} пока нет ${type} для оценки.</div>`}
        </div>
      `;
    }

    function bindGuestEvents(states) {
      const bySeason = new Map((states || []).map(state => [state.key, state]));
      document.querySelectorAll('[data-guest-rate-all]').forEach(btn => {
        btn.addEventListener('click', () => {
          const state = bySeason.get(btn.dataset.guestRateAll);
          if (state) openEvaluator(state, state.selectedOpeningIds, 0);
        });
      });
      document.querySelectorAll('[data-rate-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          const season = btn.closest('[data-guest-key]')?.dataset.guestKey;
          const state = bySeason.get(season);
          if (!state) return;
          openEvaluator(state, state.selectedOpeningIds, state.selectedOpeningIds.indexOf(String(btn.dataset.rateId)));
        });
      });
    }

    function renderFirstStage() {
      const selectedState = getSeasonState(activeSeason);
      appEl.innerHTML = `
        <section class="ev-panel-head">
          <div>
            <div class="ev-section-label">Первый этап</div>
            <h2>${CURRENT_EVENT_YEAR} · сезонный отбор</h2>
            <div class="ev-hint">Сезоны наполняются через корзину. Первые три участника закреплены: Egortos, Кофа, Toxexex. Оценка не сохраняется без комментария и не влияет на основной рейтинг сайта.</div>
          </div>
        </section>
        <section class="ev-stage-layout">
          <aside class="ev-years">
            <div class="ev-year-title">${CURRENT_EVENT_YEAR}</div>
            <div class="ev-season-buttons">
              ${SEASONS.map(season => renderSeasonButton(season)).join('')}
            </div>
          </aside>
          <section class="ev-content" id="ev-season-content">
            ${renderSeasonContent(selectedState)}
          </section>
        </section>
      `;
      bindFirstStageEvents();
    }

    function renderSeasonButton(season) {
      const state = getSeasonState(season);
      const progress = ratingProgress(state);
      const cls = ['ev-season-btn'];
      if (season === activeSeason) cls.push('active');
      if (state.closed) cls.push('closed');
      return `
        <button class="${cls.join(' ')}" data-season="${season}">
          <span>${escapeHtml(SEASON_LABEL[season])}</span>
          <span class="ev-season-meta">${state.closed ? 'закрыт' : 'открыт'}<br>${state.selectedOpeningIds.length} OP · ${progress.done}/${progress.total || '—'}</span>
        </button>
      `;
    }

    function renderSeasonContent(state) {
      const allowed = isAllowedForSeason(state);
      const status = state.closed
        ? '<div class="ev-status-line bad">Сезон закрыт: взаимодействие отключено.</div>'
        : isAdmin()
          ? '<div class="ev-status-line warn">Админ не может оценивать OP. Для оценки переключись в гостевой режим нужного участника.</div>'
          : allowed
            ? '<div class="ev-status-line ok">Твой ник есть в списке участников. Можно оценивать OP сезона.</div>'
            : '<div class="ev-status-line warn">Твоего ника нет в списке 15 участников этого сезона. Оценка недоступна.</div>';
      return `
        <div class="ev-content-head">
          <div>
            <div class="ev-content-title">${escapeHtml(SEASON_LABEL[state.season])} ${state.year}</div>
            <div class="ev-content-sub">Первый этап · ${state.closed ? 'сезон закрыт' : 'сезон открыт'} · ${state.selectedOpeningIds.length} OP</div>
            ${status}
          </div>
          <div class="ev-actions">
            ${!isAdmin() ? `<button class="ev-btn-secondary" id="ev-rate-all" ${state.closed || !allowed || !state.selectedOpeningIds.length ? 'disabled' : ''}>Оценить все</button>` : ''}
            <button class="ev-btn-ghost" id="ev-post-season" ${!isAdmin() || !state.selectedOpeningIds.length ? 'disabled' : ''}>Пост</button>
            <button class="ev-btn-ghost" id="ev-delete-admin-ratings" ${!isAdmin() ? 'disabled' : ''}>Удалить оценки админа</button>
            ${state.closed
              ? `<button class="ev-btn-secondary" id="ev-reopen-season" ${!isAdmin() ? 'disabled' : ''}>Открыть сезон</button>`
              : `<button class="ev-btn-danger" id="ev-close-season" ${!isAdmin() ? 'disabled' : ''}>Закрыть сезон</button>`}
          </div>
        </div>
        ${renderParticipants(state)}
        ${renderWinnerPanel(state)}
        <div class="ev-mini-title" style="margin: 4px 0 10px;">Опенинги сезона</div>
        <div class="ev-list">
          ${state.selectedOpeningIds.length ? state.selectedOpeningIds.map((id, idx) => renderOpeningRow(state, id, idx)).join('') : '<div class="ev-empty">В этом сезоне пока нет OP в базе. Как только в основной странице появятся OP за этот год/сезон, сюда попадут первые 15 по алфавиту.</div>'}
        </div>
      `;
    }

    function renderWinnerPanel(state) {
      if (!isAdmin()) return '';
      const plan = getSeasonWinnerPlan(state);
      if (!state.selectedOpeningIds.length) return '';
      const target = Number(state.basketTarget || getBasketState(state.season).target || 15);
      const status = !plan.complete
        ? `Сначала нужны все 15 оценок по сезону: ${plan.progress.done}/${plan.progress.total || '—'}. До этого проходы и дополнительные слоты не считаются.`
        : plan.candidates.length
          ? `Автоматически проходят ${plan.auto.length}. Нужно выбрать ещё ${plan.needManual}: нажми «это победитель» у кандидатов с одинаковой суммой.`
          : `Победители определяются автоматически: ${plan.finalIds.length}/${plan.winnerCount}.`;
      const chosenSet = new Set((state.semifinalTieWinnerIds || []).map(String));
      const finalSet = new Set((state.semifinalOpeningIds || []).map(String));
      const rows = plan.ranked.map((row, idx) => {
        const opening = openingsById.get(String(row.id));
        const isAuto = plan.auto.some(x => x.id === row.id);
        const isCandidate = plan.candidates.some(x => x.id === row.id);
        const isFinal = plan.complete ? plan.finalIds.includes(row.id) : finalSet.has(row.id);
        const cls = ['ev-winner-row'];
        if (isAuto) cls.push('auto');
        if (isCandidate) cls.push('tie');
        if (isFinal) cls.push('chosen');
        const action = !plan.complete
          ? ''
          : isCandidate
            ? `<button class="ev-winner-btn ${chosenSet.has(row.id) ? 'active' : ''}" data-tie-winner="${escapeHtml(row.id)}">${chosenSet.has(row.id) ? 'выбран ✓' : 'это победитель'}</button>`
            : isFinal
              ? '<span class="ev-status-line ok" style="margin:0;">проходит</span>'
              : isAuto
                ? '<span class="ev-status-line ok" style="margin:0;">авто</span>'
                : '';
        const progressLabel = isFinal
          ? 'проходит'
          : isAuto
            ? 'проходит гарантированно'
            : isCandidate
              ? 'спорное место'
              : 'ниже прохода';
        return `
          <div class="${cls.join(' ')}">
            <div class="ev-winner-rank">${idx + 1}</div>
            <div>
              <div class="ev-winner-name">${escapeHtml(opening?.title || row.title)}</div>
              <div class="ev-winner-meta">${escapeHtml(row.count)} оценок · ${progressLabel}</div>
            </div>
            <div class="ev-winner-score">${escapeHtml(row.total)} б.</div>
            <div>${action}</div>
          </div>
        `;
      }).join('');
      return `
        <section class="ev-winner-panel">
          <div class="ev-winner-head">
            <div>
              <div class="ev-winner-title">Победители сезона → корзина полуфинала</div>
              <div class="ev-winner-hint">Выбрано в корзине: ${target} OP. Прямо проходит ${plan.winnerCount}. Дополнительные слоты для общего добора: ${getWildcardSlotCountForSeason(state)}. Сначала сумма баллов, затем количество десяток, девяток и далее до единиц; при полном совпадении — алфавит.</div>
              <div class="ev-status-line ${plan.ready ? 'ok' : 'warn'}">${escapeHtml(status)} Сейчас сохранено прямых проходов: ${(state.semifinalOpeningIds || []).length}/${plan.winnerCount}.</div>
            </div>
            <div class="ev-actions">
              <button class="ev-btn-secondary" id="ev-recalc-semi" ${!plan.complete || !plan.ranked.length ? 'disabled' : ''} title="Пересчитать и сохранить прямые проходы сезона по текущим оценкам">Обновить проходящих</button>
            </div>
          </div>
          <div class="ev-winner-list">${rows || '<div class="ev-empty">Пока нет оценок.</div>'}</div>
        </section>
      `;
    }

    function renderParticipants(state) {
      const endings = state.eventKind === 'ending-year';
      const fixedNames = endings ? ENDING_FIXED_PARTICIPANTS : FIXED_PARTICIPANTS;
      const names = cleanParticipantSlots(state.allowedNicknames || [], fixedNames);
      const progressRows = getParticipantRatingProgress(state);
      const completeCount = progressRows.filter(row => row.complete).length;
      return `
        <section class="ev-participants">
          <div class="ev-participants-head">
            <div>
              <div class="ev-mini-title">Участники ${endings ? 'полугодия' : 'сезона'}</div>
              <div class="ev-hint">Первые ${endings ? 'две' : 'три'} строки закреплены всегда: ${escapeHtml(fixedNames.join(', '))}. Галочка означает, что пользователь оценил все ${endings ? 'ED полугодия' : 'OP сезона'}. Завершили: ${completeCount}/15.</div>
            </div>
            <button class="ev-btn-ghost" id="${endings ? 'ev-ending-save-participants' : 'ev-save-participants'}" ${!isAdmin() || state.closed ? 'disabled' : ''}>Сохранить участников</button>
          </div>
          <div class="ev-participant-grid">
            ${names.map((name, idx) => {
              const fixed = idx < fixedNames.length;
              const disabled = !isAdmin() || state.closed || fixed;
              const title = fixed ? 'Фиксированный участник' : '';
              const progress = progressRows[idx] || { done: 0, total: state.selectedOpeningIds.length, complete: false };
              const progressClass = progress.complete ? 'done' : progress.done > 0 ? 'partial' : '';
              const progressText = progress.complete ? '✓' : progress.done > 0 ? `${progress.done}/${progress.total}` : '—';
              const progressTitle = !name
                ? 'Участник не указан'
                : progress.complete
                  ? 'Все оценки отправлены'
                  : progress.done > 0
                    ? `Оценено ${progress.done} из ${progress.total}`
                    : 'Оценки ещё не отправлены';
              const canReview = isAdmin() && !!name && progress.done > 0;
              const progressEl = canReview
                ? `<button type="button" class="ev-participant-progress ${progressClass}" data-participant-review="${idx}" title="${escapeHtml(progressTitle)}. Нажми, чтобы посмотреть оценки и комментарии пользователя.">${escapeHtml(progressText)}</button>`
                : `<span class="ev-participant-progress ${progressClass}" title="${escapeHtml(progressTitle)}">${escapeHtml(progressText)}</span>`;
              return `
                <div class="ev-participant-slot">
                  <input class="ev-participant-input ${fixed ? 'fixed' : ''}" ${endings ? `data-ending-slot="${idx}"` : `data-idx="${idx}"`} value="${escapeHtml(name)}" placeholder="${idx + 1}. никнейм" title="${escapeHtml(title)}" ${disabled ? 'disabled' : ''} />
                  ${progressEl}
                </div>
              `;
            }).join('')}
          </div>
        </section>
      `;
    }

    function renderEventTrackIdentity(opening, idx, detail = '') {
      const rankClass = idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : '';
      const img = opening.image ? `<img class="oc-track-image"${coverPositionAttribute(opening)} src="${escapeHtml(opening.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" />` : escapeHtml(opening.type || 'OP');
      const thumb = opening.link
        ? `<a class="ev-thumb-link" data-shot-title="${escapeHtml(opening.title || '')}" data-track-type="${opening.type === 'ED' ? 'ED' : 'OP'}" href="${escapeHtml(opening.link)}" target="_blank" rel="noopener noreferrer" title="Открыть видео"><div class="oc-season-thumb">${img}</div></a>`
        : `<div class="oc-season-thumb">${img}</div>`;
      const meta = [opening.year, SEASON_LABEL[opening.season], opening.performers?.length ? opening.performers.join(', ') : 'исполнитель —'].filter(Boolean).join(' · ');
      return `<div class="oc-profile-rank ${rankClass}">${idx + 1}</div>
        ${thumb}<div><div class="oc-name">${escapeHtml(opening.title)} ${animeLinks(opening)}</div>
        <div class="oc-meta">${escapeHtml(meta)}</div>${detail}</div>`;
    }

    function renderOpeningRow(state, openingId, idx) {
      const opening = openingsById.get(String(openingId));
      if (!opening) return '';
      const myRating = getMyEventRating(state.key, openingId);
      const canRate = isAllowedForSeason(state);
      const guestView = isGuest();
      const avg = guestView ? null : avgForOpeningInSeason(state.key, openingId);
      const scoreText = avg ? `${avg.avg.toFixed(2)} · ${avg.count}` : '—';
      const personalLine = guestView ? '' : `<div class="oc-song-small">${myRating ? `твоя оценка: ${Number(myRating.score).toFixed(1)} · ${escapeHtml(String(myRating.comment || '').slice(0, 80))}` : 'ещё не оценено тобой'}</div>`;
      const statusCell = guestView
        ? `<div class="ev-score-pill ${myRating ? 'done' : 'guest-empty'}" title="${myRating ? 'Оценено' : ''}">${myRating ? '✓' : ''}</div>`
        : `<div class="ev-score-pill">${scoreText}</div>`;
      return `
        <article class="oc-season-op" data-opening-id="${escapeHtml(opening.id)}">
          ${renderEventTrackIdentity(opening, idx, personalLine)}
          ${statusCell}
          <button class="ev-rate-btn ${isAdmin() ? 'admin-edit' : ''}" data-rate-id="${escapeHtml(opening.id)}" ${isAdmin() ? '' : (state.closed || !canRate ? 'disabled' : '')}>${isAdmin() ? 'Редактировать' : (myRating ? 'Изменить' : 'Оценить')}</button>
        </article>
      `;
    }

    function formatPostScore(value) {
      const num = Number(value) || 0;
      return Number.isInteger(num) ? String(num) : String(Math.round(num * 10) / 10).replace('.', ',');
    }

    function normalizeCommentText(value) {
      return String(value || '').replace(/\s+/g, ' ').trim();
    }

    function buildPostCommentLine(r) {
      const text = normalizeCommentText(r?.comment);
      if (!text) return '';
      const score = formatPostScore(r?.score);
      const separator = /[.!?…]$/.test(text) ? ' ' : '. ';
      return `${text}${separator}${score}/10`;
    }

    function orderPostNicknames(state, ratings) {
      const byKey = new Map();
      const add = (name) => {
        const clean = String(name || '').trim();
        const key = normalizeNickname(clean);
        if (!clean || !key || byKey.has(key)) return;
        byKey.set(key, clean);
      };
      (state.allowedNicknames || []).forEach(add);
      (ratings || []).forEach(r => add(r.nickname));
      const priorityKeys = POST_PRIORITY_NICKS.map(normalizeNickname);
      const priority = [];
      priorityKeys.forEach((key, idx) => {
        if (byKey.has(key)) {
          priority.push({ key, name: POST_PRIORITY_NICKS[idx] });
          byKey.delete(key);
        }
      });
      const rest = Array.from(byKey.entries())
        .map(([key, name]) => ({ key, name }))
        .sort((a, b) => compareNatural(a.name, b.name));
      return [...priority, ...rest];
    }

    function getSeasonDenseRankGroups(state) {
      const selectedIds = (state.selectedOpeningIds || []).map(String).filter(id => openingsById.has(id));
      const rows = selectedIds.map(id => {
        const opening = openingsById.get(id);
        const sum = sumForOpeningInSeason(state.key, id);
        return {
          id,
          title: opening?.title || id,
          total: sum.total,
          count: sum.count,
            scoreCounts: sum.scoreCounts
        };
      }).sort(compareSemifinalCandidates);

      let place = 0;
      let prevTotal = null;
      const grouped = new Map();
      rows.forEach(row => {
        if (prevTotal === null || row.total !== prevTotal) {
          place += 1;
          prevTotal = row.total;
        }
        row.place = place;
        if (!grouped.has(place)) grouped.set(place, []);
        grouped.get(place).push(row);
      });
      return Array.from(grouped.entries())
        .map(([rank, items]) => ({ rank, items }))
        .sort((a, b) => b.rank - a.rank);
    }

    function buildSeasonPostText(state) {
      const ratings = getSeasonRatings(state.key).filter(r => (state.selectedOpeningIds || []).map(String).includes(String(r.openingId || '')));
      const orderedUsers = orderPostNicknames(state, ratings);
      const maxScore = Math.max(15, (state.allowedNicknames || []).filter(Boolean).length || 0) * 10;
      const groups = getSeasonDenseRankGroups(state);
      if (!groups.length) return 'В сезоне пока нет опенингов.';

      const lines = [];
      groups.forEach(group => {
        const items = group.items.slice().sort((a, b) => compareNatural(a.title, b.title));
        const ids = new Set(items.map(item => item.id));
        const titles = items.map(item => item.title).join(', ');
        const score = items[0]?.total || 0;
        lines.push(`${group.rank} место: ${titles} [${formatPostScore(score)} / ${formatPostScore(maxScore)}]`);

        items.forEach(item => {
          orderedUsers.forEach(user => {
            const userRow = ratings.find(r =>
              String(r.openingId || '') === String(item.id) &&
              String(r.nicknameKey || '') === user.key
            );
            const comment = buildPostCommentLine(userRow);
            if (comment) lines.push(`${user.name}: ${comment}`);
          });
        });
        lines.push('');
      });
      return lines.join('\n').trim();
    }

    async function copyTextToClipboard(text) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (e) {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        area.focus();
        area.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
        area.remove();
        return ok;
      }
    }

    function openSeasonPostModal(state) {
      if (!isAdmin()) return;
      const text = buildSeasonPostText(state);
      postModalEl.dataset.modalKind = 'season-post';
      postModalEl.innerHTML = `
        <div class="ev-dialog ev-post-dialog">
          <div class="ev-dialog-top">
            <div>
              <div class="ev-progress">${escapeHtml(SEASON_LABEL[state.season])} ${state.year} · пост по итогам сезона</div>
              <div class="ev-modal-title">Пост</div>
              <div class="ev-hint">Места идут от последнего к первому. Ники: Egortos, Кофа, Toxexex — первыми, остальные по алфавиту.</div>
            </div>
            <button class="ev-close" id="ev-post-close">Закрыть</button>
          </div>
          <textarea class="ev-post-textarea" id="ev-post-text">${escapeHtml(text)}</textarea>
          <div class="ev-error" id="ev-post-status"></div>
          <div class="ev-modal-actions">
            <button class="ev-btn-secondary" id="ev-post-copy">Скопировать</button>
          </div>
        </div>
      `;
      postModalEl.classList.remove('hidden');
      $('#ev-post-close')?.addEventListener('click', () => postModalEl.classList.add('hidden'));
      $('#ev-post-copy')?.addEventListener('click', async () => {
        const value = String($('#ev-post-text')?.value || '');
        const ok = await copyTextToClipboard(value);
        const status = $('#ev-post-status');
        if (status) {
          status.textContent = ok ? 'Скопировано ✓' : 'Не удалось скопировать автоматически. Выдели текст вручную.';
          status.style.color = ok ? 'var(--green)' : 'var(--red)';
        }
      });
    }

    function getParticipantReviewRows(state, participant) {
      const nicknameKey = String(participant?.nicknameKey || normalizeNickname(participant?.nickname || ''));
      const selectedIds = (state?.selectedOpeningIds || []).map(String).filter(id => openingsById.has(id));
      const ratings = getSeasonRatings(state?.key).filter(r => String(r.nicknameKey || normalizeNickname(r.nickname || '')) === nicknameKey);
      const byOpening = new Map(ratings.map(r => [String(r.openingId || ''), r]));
      return selectedIds.map((id, idx) => {
        const opening = openingsById.get(id);
        const rating = byOpening.get(id) || null;
        return {
          idx,
          id,
          title: opening?.title || id,
          rating
        };
      });
    }

    function buildParticipantReviewText(state, participant) {
      const rows = getParticipantReviewRows(state, participant);
      const nickname = String(participant?.nickname || '').trim() || 'Пользователь';
      const lines = [`${nickname} — ${state.eventKind === 'ending-year' ? ENDING_PERIOD_META[state.period].label : SEASON_LABEL[state.season]} ${state.year}`];
      rows.forEach(row => {
        const rating = row.rating;
        if (!rating) {
          lines.push(`${row.idx + 1}. ${row.title}: нет оценки`);
          return;
        }
        const comment = normalizeCommentText(rating.comment);
        lines.push(`${row.idx + 1}. ${row.title}: ${formatPostScore(rating.score)}/10${comment ? ` — ${comment}` : ''}`);
      });
      return lines.join('\n');
    }

    function closeParticipantReviewModal() {
      if (postModalEl.dataset.modalKind !== 'participant-review') return;
      postModalEl.classList.add('hidden');
      delete postModalEl.dataset.modalKind;
    }

    function openParticipantReviewModal(state, participant) {
      if (!isAdmin() || !participant?.nicknameKey) return;
      const rows = getParticipantReviewRows(state, participant);
      const nickname = String(participant.nickname || '').trim() || participant.nicknameKey;
      const done = rows.filter(row => row.rating && Number.isFinite(Number(row.rating.score))).length;
      postModalEl.dataset.modalKind = 'participant-review';
      postModalEl.innerHTML = `
        <div class="ev-dialog">
          <div class="ev-dialog-top">
            <div>
              <div class="ev-progress">${escapeHtml(state.eventKind === 'ending-year' ? ENDING_PERIOD_META[state.period].label : SEASON_LABEL[state.season])} ${state.year} · ${done}/${rows.length} оценок</div>
              <div class="ev-modal-title">Оценки пользователя ${escapeHtml(nickname)}</div>
              <div class="ev-hint">Здесь можно быстро проверить все оценки и комментарии участника по этому ${state.eventKind === 'ending-year' ? 'полугодию' : 'сезону'}.</div>
            </div>
            <button class="ev-close" id="ev-review-close">Закрыть</button>
          </div>
          <div class="ev-review-list">
            ${rows.length ? rows.map(row => {
              const rating = row.rating;
              const missing = !rating || !Number.isFinite(Number(rating.score));
              const comment = normalizeCommentText(rating?.comment);
              return `
                <div class="ev-review-row ${missing ? 'missing' : ''}">
                  <div class="ev-review-rank">${row.idx + 1}</div>
                  <div>
                    <div class="ev-review-title">${escapeHtml(row.title)}</div>
                    <div class="ev-review-comment">${missing ? 'Оценка ещё не отправлена.' : escapeHtml(comment || 'Комментарий пустой.')}</div>
                  </div>
                  <div class="ev-review-score">${missing ? '—' : `${escapeHtml(formatPostScore(rating.score))}/10`}</div>
                </div>
              `;
            }).join('') : '<div class="ev-empty">В сезоне пока нет OP.</div>'}
          </div>
          <div class="ev-error" id="ev-review-status"></div>
          <div class="ev-modal-actions">
            <button class="ev-btn-secondary" id="ev-review-copy">Скопировать текстом</button>
          </div>
        </div>
      `;
      postModalEl.classList.remove('hidden');
      $('#ev-review-close')?.addEventListener('click', closeParticipantReviewModal);
      $('#ev-review-copy')?.addEventListener('click', async () => {
        const ok = await copyTextToClipboard(buildParticipantReviewText(state, participant));
        const status = $('#ev-review-status');
        if (status) {
          status.textContent = ok ? 'Скопировано ✓' : 'Не удалось скопировать автоматически. Выдели текст вручную.';
          status.style.color = ok ? 'var(--green)' : 'var(--red)';
        }
      });
    }

    postModalEl.addEventListener('click', event => {
      if (event.target === postModalEl) closeParticipantReviewModal();
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || postModalEl.classList.contains('hidden')) return;
      if (postModalEl.dataset.modalKind !== 'participant-review') return;
      event.preventDefault();
      closeParticipantReviewModal();
    });

    function bindFirstStageEvents() {
      document.querySelectorAll('.ev-season-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          activeSeason = btn.dataset.season;
          render();
        });
      });
      const state = getSeasonState(activeSeason);
      $('#ev-save-participants')?.addEventListener('click', () => saveParticipants(state));
      $('#ev-close-season')?.addEventListener('click', () => closeSeason(state));
      $('#ev-reopen-season')?.addEventListener('click', () => reopenSeason(state));
      $('#ev-post-season')?.addEventListener('click', () => openSeasonPostModal(state));
      $('#ev-delete-admin-ratings')?.addEventListener('click', () => deleteAdminRatings(state));
      $('#ev-recalc-semi')?.addEventListener('click', () => recalcSemifinalWinners(state));
      document.querySelectorAll('[data-participant-review]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.participantReview);
          const progress = getParticipantRatingProgress(state)[idx];
          if (progress) openParticipantReviewModal(state, progress);
        });
      });
      document.querySelectorAll('[data-tie-winner]').forEach(btn => {
        btn.addEventListener('click', () => toggleTieWinner(state, btn.dataset.tieWinner));
      });
      $('#ev-rate-all')?.addEventListener('click', () => openEvaluator(state, state.selectedOpeningIds, 0));
      document.querySelectorAll('[data-rate-id]').forEach(btn => {
        btn.addEventListener('click', () => openEvaluator(state, state.selectedOpeningIds, state.selectedOpeningIds.indexOf(String(btn.dataset.rateId))));
      });
    }

    function isLegacyAdminRating(row, state) {
      if (!row) return false;
      if (row.adminCreated || row.createdByRole === 'admin' || row.sourceRole === 'admin') return true;
      const rowKey = normalizeNickname(row.nickname || row.nicknameKey || '');
      const adminKey = normalizeNickname(myName || getSavedAdminNickname() || '');
      if (!rowKey || !adminKey || rowKey !== adminKey) return false;
      const participants = cleanParticipantSlots(state?.allowedNicknames || []).map(normalizeNickname).filter(Boolean);
      return !participants.includes(rowKey);
    }

    async function deleteAdminRatings(state) {
      if (!isAdmin()) return;
      const adminKey = normalizeNickname(myName || getSavedAdminNickname() || '');
      const adminNameText = myName || getSavedAdminNickname() || 'админского ника';
      const rows = eventRatings.filter(row => isLegacyAdminRating(row, state));
      if (!rows.length) {
        alert(`Не найдено оценок админа для удаления. Если старые оценки были сделаны под ником участника, их нельзя отличить от обычных оценок автоматически.`);
        return;
      }
      const ok = confirm(`Удалить ${rows.length} оценок/комментариев админа?

Будут удалены оценки, помеченные как админские, а также старые оценки текущего админского ника «${adminNameText}», если этот ник не указан участником сезона.`);
      if (!ok) return;
      try {
        if (LOCAL_EVENTS_MODE) {
          const ids = new Set(rows.map(r => String(r.id || `${r.seasonKey}__${r.nicknameKey}__${r.openingId}`)));
          eventRatings = eventRatings.filter(r => !ids.has(String(r.id || `${r.seasonKey}__${r.nicknameKey}__${r.openingId}`)));
          localStorage.setItem(LOCAL_EVENT_RATINGS_KEY, JSON.stringify(eventRatings));
          scheduleRender();
          return;
        }
        await Promise.all(rows.map(row => {
          const id = String(row.id || `${row.seasonKey}__${row.nicknameKey}__${row.openingId}`);
          return deleteDoc(doc(db, 'eventRatings', id));
        }));
        alert('Оценки админа удалены.');
      } catch (e) {
        console.error('delete admin event ratings failed', e);
        alert('Не удалось удалить оценки.');
      }
    }

    async function saveParticipants(state) {
      if (!isAdmin() || state.closed) return;
      const values = Array.from(document.querySelectorAll('.ev-participant-input')).map(input => input.value);
      const allowedNicknames = cleanParticipantSlots(values);
      if (LOCAL_EVENTS_MODE) {
        saveLocalSeasonDoc(state.key, {
          stage: 'first',
          year: state.year,
          season: state.season,
          seasonKey: state.key,
          allowedNicknames,
          selectedOpeningIds: state.selectedOpeningIds
        });
        return;
      }
      await setDoc(doc(db, 'eventSeasons', state.key), {
        stage: 'first',
        year: state.year,
        season: state.season,
        seasonKey: state.key,
        allowedNicknames,
        selectedOpeningIds: state.selectedOpeningIds,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    async function closeSeason(state) {
      if (!isAdmin() || state.closed) return;
      const ok = confirm(`Закрыть сезон «${SEASON_LABEL[state.season]} ${state.year}»? После этого участники больше не смогут его оценивать.`);
      if (!ok) return;
      const values = Array.from(document.querySelectorAll('.ev-participant-input')).map(input => input.value);
      const allowedNicknames = cleanParticipantSlots(values.length ? values : state.allowedNicknames);
      const patch = {
        stage: 'first',
        year: state.year,
        season: state.season,
        seasonKey: state.key,
        allowedNicknames,
        selectedOpeningIds: state.selectedOpeningIds,
        closed: true,
        closedBy: myName || '',
        closedAtLocal: new Date().toISOString()
      };
      if (LOCAL_EVENTS_MODE) {
        saveLocalSeasonDoc(state.key, patch);
        return;
      }
      await setDoc(doc(db, 'eventSeasons', state.key), {
        ...patch,
        closedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    async function reopenSeason(state) {
      if (!isAdmin() || !state.closed) return;
      const ok = confirm(`Заново открыть сезон «${SEASON_LABEL[state.season]} ${state.year}»? Участники снова смогут менять оценки.`);
      if (!ok) return;
      const patch = {
        stage: 'first',
        year: state.year,
        season: state.season,
        seasonKey: state.key,
        allowedNicknames: state.allowedNicknames,
        selectedOpeningIds: state.selectedOpeningIds,
        closed: false,
        reopenedBy: myName || '',
        reopenedAtLocal: new Date().toISOString()
      };
      if (LOCAL_EVENTS_MODE) {
        saveLocalSeasonDoc(state.key, patch);
        return;
      }
      await setDoc(doc(db, 'eventSeasons', state.key), {
        ...patch,
        reopenedAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    function openEvaluator(state, ids, startIndex) {
      if (!isAdmin() && (state.closed || !isAllowedForSeason(state))) return;
      evaluatorQueue = (ids || []).filter(id => openingsById.has(String(id))).map(String);
      evaluatorIndex = Math.max(0, Math.min(Number(startIndex) || 0, evaluatorQueue.length - 1));
      renderEvaluator(state);
    }

    function bindEvaluatorMediaAndAlt(opening, state) {
      const videoCover = evaluatorEl.querySelector('.ev-video-cover');
      if (videoCover) {
        videoCover.addEventListener('click', () => {
          const embedUrl = videoCover.dataset.embedUrl || '';
          const videoUrl = videoCover.dataset.videoUrl || '';
          const videoType = videoCover.dataset.videoType || '';
          if (window.AbobaPlayer?.mount(videoCover, videoUrl, opening.type, 'ev-video-frame')) return;
          if (videoType && videoUrl) {
            videoCover.outerHTML = `<div class="ev-video-frame"><video controls autoplay playsinline preload="metadata"><source src="${escapeHtml(videoUrl)}" type="${escapeHtml(videoType)}">Видео не удалось встроить. Откройте ссылку отдельно.</video></div>`;
          } else if (embedUrl) {
            videoCover.outerHTML = `<div class="ev-video-frame"><iframe src="${escapeHtml(embedUrl)}" title="Видео" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
          } else if (videoUrl) {
            window.open(videoUrl, '_blank', 'noopener,noreferrer');
          }
        });
      }
      const altSave = $('#ev-alt-save');
      if (altSave) {
        altSave.addEventListener('click', async () => {
          const err = $('#ev-alt-error');
          const links = {
            youtubeUrl: $('#ev-alt-youtube')?.value || '',
            vkUrl: $('#ev-alt-vk')?.value || ''
          };
          try {
            await saveAltLinks(opening.id, links);
            if (err) { err.textContent = 'Ссылки сохранены ✓'; err.style.color = 'var(--green)'; }
            renderEvaluator(state);
          } catch (e) {
            console.error('eventAltLinks save failed', e);
            if (err) { err.textContent = 'Не удалось сохранить ссылки.'; err.style.color = 'var(--red)'; }
          }
        });
      }
    }

    function renderEvaluator(state) {
      const openingId = evaluatorQueue[evaluatorIndex];
      const opening = openingsById.get(String(openingId));
      if (!opening) {
        evaluatorEl.classList.add('hidden');
        return;
      }
      const existing = getMyEventRating(state.key, openingId);
      const score = existing ? Number(existing.score) || 5 : 5;
      const comment = existing ? String(existing.comment || '') : '';
      const imageBlock = renderVideoBlock(opening);
      const altLinksBlock = renderAltLinksBlock(opening.id);
      const eventPeriodLabel = state.eventKind === 'ending-year'
        ? `${ENDING_PERIOD_META[state.period]?.label || state.period} ${state.year}`
        : `${SEASON_LABEL[state.season]} ${state.year}`;
      if (isAdmin()) {
        evaluatorEl.innerHTML = `
          <div class="ev-dialog">
            <div class="ev-dialog-top">
              <div>
                <div class="ev-progress">Редактирование карточки · ${escapeHtml(eventPeriodLabel)}</div>
                <div class="ev-modal-title">${escapeHtml(opening.title)}</div>
                <div class="oc-meta">Админ может редактировать только альтернативные ссылки. Оценки ставятся через гостевой вход.</div>
              </div>
              <button class="ev-close" id="ev-eval-close">Закрыть</button>
            </div>
            ${imageBlock}
            ${altLinksBlock}
            <div class="ev-modal-actions">
              <button class="ev-btn-secondary" id="ev-admin-editor-close">Готово</button>
            </div>
          </div>
        `;
        evaluatorEl.classList.remove('hidden');
        $('#ev-eval-close')?.addEventListener('click', () => evaluatorEl.classList.add('hidden'));
        $('#ev-admin-editor-close')?.addEventListener('click', () => evaluatorEl.classList.add('hidden'));
        bindEvaluatorMediaAndAlt(opening, state);
        return;
      }
      evaluatorEl.innerHTML = `
        <div class="ev-dialog">
          <div class="ev-dialog-top">
            <div>
              <div class="ev-progress">${escapeHtml(eventPeriodLabel)} · ${evaluatorIndex + 1}/${evaluatorQueue.length}</div>
              <div class="ev-modal-title">${escapeHtml(opening.title)}</div>
              <div class="oc-meta">${escapeHtml([opening.performers?.join(', '), opening.studios?.join(', ')].filter(Boolean).join(' · ') || 'метаданные не заполнены')}</div>
            </div>
            <div class="ev-eval-nav">
              <button class="ev-btn-ghost" id="ev-eval-prev" ${evaluatorIndex <= 0 ? 'disabled' : ''}>← Назад</button>
              <button class="ev-close" id="ev-eval-close">Закрыть</button>
            </div>
          </div>
          ${imageBlock}
          ${altLinksBlock}
          <div class="ev-eval-grid">
            <label class="ev-field">Оценка
              <input id="ev-eval-score" type="range" min="1" max="10" step="1" value="${score}" />
              <div class="ev-score-word">Сейчас: <strong id="ev-eval-score-word">${score} · ${escapeHtml(SCORE_WORDS[score] || '')}</strong></div>
            </label>
            <label class="ev-field">Число
              <input id="ev-eval-score-num" type="number" min="1" max="10" step="1" value="${score}" />
            </label>
          </div>
          <label class="ev-field" style="margin-bottom:12px;">Комментарий <span style="color:var(--gold);text-transform:none;letter-spacing:0;">обязателен</span>
            <textarea id="ev-eval-comment" placeholder="Напиши хотя бы короткий комментарий…">${escapeHtml(comment)}</textarea>
          </label>
          <div class="ev-error" id="ev-eval-error"></div>
          <div class="ev-modal-actions ev-vote-actions">
            <button class="ev-btn-main" id="ev-eval-save">Сохранить оценку</button>
            <button class="ev-btn-secondary" id="ev-eval-save-next">Сохранить и дальше</button>
            <button class="ev-btn-ghost" id="ev-eval-skip">Дальше без оценки</button>
          </div>
        </div>
      `;
      evaluatorEl.classList.remove('hidden');
      const scoreRange = $('#ev-eval-score');
      const scoreNum = $('#ev-eval-score-num');
      const scoreWord = $('#ev-eval-score-word');
      const sync = (value) => {
        const next = Math.max(1, Math.min(10, Math.round(Number(value) || 1)));
        scoreRange.value = String(next);
        scoreRange.style.setProperty('--pos', String((next - 1) / 9));
        scoreNum.value = String(next);
        scoreWord.textContent = `${next} · ${SCORE_WORDS[next] || ''}`;
      };
      sync(scoreRange.value);
      scoreRange.addEventListener('input', () => sync(scoreRange.value));
      scoreNum.addEventListener('input', () => sync(scoreNum.value));
      $('#ev-eval-close').addEventListener('click', () => evaluatorEl.classList.add('hidden'));
      bindEvaluatorMediaAndAlt(opening, state);
      $('#ev-eval-prev').addEventListener('click', () => {
        if (evaluatorIndex > 0) { evaluatorIndex -= 1; renderEvaluator(state); }
      });
      $('#ev-eval-skip').addEventListener('click', () => {
        if (evaluatorIndex + 1 >= evaluatorQueue.length) evaluatorEl.classList.add('hidden');
        else { evaluatorIndex += 1; renderEvaluator(state); }
      });
      $('#ev-eval-save').addEventListener('click', () => saveEventRating(state, false));
      $('#ev-eval-save-next').addEventListener('click', () => saveEventRating(state, true));
    }

    async function saveEventRating(state, goNext) {
      if (isAdmin()) {
        const errEl = $('#ev-eval-error');
        if (errEl) errEl.textContent = 'Сначала выбери в правом верхнем углу гостевой слот участника.';
        return;
      }
      const openingId = evaluatorQueue[evaluatorIndex];
      const opening = openingsById.get(String(openingId));
      const errEl = $('#ev-eval-error');
      const comment = String($('#ev-eval-comment')?.value || '').trim();
      const score = Math.max(1, Math.min(10, Math.round(Number($('#ev-eval-score-num')?.value || $('#ev-eval-score')?.value || 1))));
      const ratingNickname = String(eventRatingNickname(state) || '').trim();
      const myKey = normalizeNickname(ratingNickname);
      if (!opening || !myKey) return;
      if (!comment) {
        if (errEl) errEl.textContent = 'Комментарий обязателен. Хотя бы пару слов.';
        return;
      }
      const wasComplete = isUserSeasonComplete(state, myKey);
      const ratingRow = {
        ...(state.eventKind === 'ending-year' ? {
          eventKind: 'ending-year',
          periodKey: state.key,
          period: state.period,
          participantSlot: guestSlot
        } : {}),
        stage: 'first',
        seasonKey: state.key,
        year: state.year,
        ...(state.season ? { season: state.season } : {}),
        openingId: String(openingId),
        openingTitle: opening.title,
        nickname: ratingNickname,
        nicknameKey: myKey,
        ownerUid: currentActorUid(),
        createdByRole: isAdminGuestPreview() ? 'admin' : 'guest',
        adminCreated: isAdminGuestPreview(),
        adminNickname: isAdminGuestPreview() ? myName : '',
        score,
        comment
      };
      if (LOCAL_EVENTS_MODE) {
        saveLocalEventRating(ratingRow);
      } else {
        await setDoc(doc(db, 'eventRatings', `${state.key}__${myKey}__${openingId}`), {
          ...ratingRow,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }
      if (state.eventKind !== 'ending-year') await maybeCreateSeasonCompletionNotice(state, myKey, ratingRow, wasComplete);
      if (goNext && evaluatorIndex < evaluatorQueue.length - 1) {
        evaluatorIndex += 1;
        renderEvaluator(state);
      } else if (goNext) {
        evaluatorEl.classList.add('hidden');
      } else if (errEl) {
        errEl.textContent = 'Сохранено ✓';
        errEl.style.color = 'var(--green)';
      }
    }

    function bindShell() {
      document.querySelectorAll('.ev-mode-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          const requestedMode = ['endingrating', 'guess', 'bestworst', 'predictions', 'codenames', 'blindtier', 'whoami', 'tournaments'].includes(btn.dataset.mode) ? btn.dataset.mode : 'rating';
          if (!canAccessMode(requestedMode)) {
            activeMode = defaultAccessibleMode();
            render();
            return;
          }
          activeMode = requestedMode;
          if (['bestworst', 'codenames', 'whoami'].includes(activeMode)) updateRoomActivity(activeMode, true);
          if (activeMode === 'blindtier') {
            const saved = loadBlindTierState();
            if (saved && saved.index < saved.queue.length) saveGameActivity(personalEventUid(), activeMode, '', true);
          }
          if (activeMode !== 'guess') closeGuessGame();
          render();
        });
      });
      document.querySelectorAll('.ev-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          activeStage = btn.dataset.stage;
          render();
        });
      });
      nameInput.addEventListener('input', () => {
        myName = nameInput.value.trim();
        if (myName) localStorage.setItem(NAME_KEY, myName);
        else localStorage.removeItem(NAME_KEY);
        if (isGuest()) scheduleRender();
        maybeShowCompletionNotice();
      });
      nameInput.addEventListener('change', () => {
        myName = nameInput.value.trim();
        if (myName) localStorage.setItem(NAME_KEY, myName);
        else localStorage.removeItem(NAME_KEY);
        render();
        maybeShowCompletionNotice();
      });
      if (roleSwitch) {
        fillRoleSwitch();
        roleSwitch.addEventListener('change', () => {
          if (!adminUnlocked) return;
          const value = roleSwitch.value;
          const savedAdminName = saveAdminNicknameFromUi();
          if (value === 'admin') {
            accessLevel = 'admin';
            guestSlot = 0;
            myName = savedAdminName || myName || '';
          } else {
            const match = value.match(/^guest-(0[1-9]|1[0-5])$/);
            if (!match) return;
            accessLevel = 'guest';
            guestSlot = Number(match[1]);
            myName = savedAdminName || myName || getSavedAdminNickname() || '';
          }
          localStorage.setItem(ACCESS_KEY, accessLevel);
          localStorage.setItem(GUEST_SLOT_KEY, String(guestSlot || 0));
          localStorage.setItem(ADMIN_UNLOCKED_KEY, '1');
          updateAccessUi();
          render();
          maybeShowCompletionNotice();
        });
      }
      authSave.addEventListener('click', handleAuth);
      authPass.addEventListener('keydown', e => { if (e.key === 'Enter') handleAuth(); });
      nameSave.addEventListener('click', handleNameSave);
      if (nameClose) nameClose.addEventListener('click', () => {
        nameModal.classList.add('hidden');
        modalName.value = myName || getSavedAdminNickname() || '';
        if (modalAccountEmail) modalAccountEmail.value = '';
        if (modalAccountPass) modalAccountPass.value = '';
        nameError.textContent = '';
        nameInput.value = myName || getSavedAdminNickname() || '';
      });
      modalName.addEventListener('keydown', e => { if (e.key === 'Enter') handleNameSave(); });
      if (modalAccountPass) modalAccountPass.addEventListener('keydown', e => { if (e.key === 'Enter') handleNameSave(); });
    }

    function showAuthModal(message = '') {
      authError.textContent = message;
      authModal.classList.remove('hidden');
      setTimeout(() => authPass.focus(), 50);
    }

    function handleAuth() {
      const pass = String(authPass.value || '').trim();
      const guestMatch = pass.match(GUEST_PASSWORD_RE);
      if (pass === USER_PASSWORD) {
        accessLevel = 'user';
        guestSlot = 0;
        adminUnlocked = false;
        myName = getSavedAdminNickname() || myName || '';
      } else if (guestMatch) {
        accessLevel = 'guest';
        guestSlot = Number(guestMatch[1]);
        adminUnlocked = false;
        myName = getSavedAdminNickname() || myName || '';
      } else {
        authError.textContent = 'Неверный пароль.';
        return;
      }
      localStorage.setItem(ACCESS_KEY, accessLevel);
      localStorage.setItem(GUEST_SLOT_KEY, String(guestSlot || 0));
      localStorage.setItem(ADMIN_UNLOCKED_KEY, adminUnlocked ? '1' : '0');
      authModal.classList.add('hidden');
      authPass.value = '';
      if (!canAccessMode(activeMode)) activeMode = defaultAccessibleMode();
      updateAccessUi();
      if ((isAdmin() || isUser() || isGuest()) && !myName) showNameModal();
      render();
      maybeShowCompletionNotice();
    }

    function showNameModal(message = '') {
      modalName.value = myName || '';
      if (modalAccountEmail) modalAccountEmail.value = '';
      if (modalAccountPass) modalAccountPass.value = '';
      nameError.textContent = message;
      nameModal.classList.remove('hidden');
      setTimeout(() => modalName.focus(), 50);
    }

    async function handleNameSave() {
      const name = String(modalName.value || '').trim();
      if (!name) {
        nameError.textContent = 'Никнейм обязателен.';
        return;
      }
      if (accessLevel === 'admin' && !isAdminNickname(name)) {
        nameError.textContent = 'Админский вход разрешён только аккаунтам: Пёс кошачий, Toxexex, Egortos и Кофа.';
        return;
      }
      const profile = protectedProfile(name);
      if (inviteLoginPending && !hasPersonalEventLogin()) {
        const email = String(modalAccountEmail?.value || '').trim();
        const password = String(modalAccountPass?.value || '');
        if (!email || !password) {
          nameError.textContent = 'Для комнаты нужны email и личный пароль.';
          return;
        }
        try {
          await setPersistence(auth, rememberAccountInput?.checked ? browserLocalPersistence : browserSessionPersistence);
          const credential = await signInWithEmailAndPassword(auth, email.toLowerCase(), password);
          const accountName = String(credential.user.displayName || name).trim();
          myName = accountName;
          accessLevel = isAdminUid(credential.user.uid) ? 'admin' : 'user';
          guestSlot = 0;
          adminUnlocked = accessLevel === 'admin';
          localStorage.setItem(ACCESS_KEY, accessLevel);
          localStorage.setItem(GUEST_SLOT_KEY, '0');
          localStorage.setItem(ADMIN_UNLOCKED_KEY, adminUnlocked ? '1' : '0');
        } catch (error) {
          nameError.textContent = error?.code === 'auth/invalid-credential' ? 'Неверный email или личный пароль.' : ('Не удалось войти: ' + (error?.message || error));
          return;
        }
      } else if (profile && auth.currentUser?.uid !== profile.authUid) {
        if (!PERSONAL_ACCOUNT_AUTH_ENABLED) {
          nameError.textContent = PERSONAL_ACCOUNT_DISABLED_MESSAGE;
          return;
        }
        const email = String(modalAccountEmail?.value || '').trim();
        const password = String(modalAccountPass?.value || '');
        if (!email || !password) {
          nameError.textContent = 'Для этого аккаунта нужны email и личный пароль.';
          return;
        }
        try {
          await setPersistence(auth, rememberAccountInput?.checked ? browserLocalPersistence : browserSessionPersistence);
          const credential = await signInWithEmailAndPassword(auth, email.toLowerCase(), password);
          if (credential.user.uid !== profile.authUid) throw new Error('Пароль относится к другому аккаунту.');
        } catch (error) {
          nameError.textContent = error?.code === 'auth/invalid-credential' ? 'Неверный личный пароль.' : ('Не удалось войти: ' + (error?.message || error));
          return;
        }
      } else if (!INITIAL_EVENT_ROOM_INVITE && !profile && !knownEventAccount(name) && normalizeNickname(name) !== normalizeNickname(myName)) {
        nameError.textContent = 'Такого аккаунта нет. Сначала зарегистрируй его на странице профиля основного сайта.';
        return;
      }
      myName = inviteLoginPending ? (myName || name) : name;
      localStorage.setItem(NAME_KEY, myName);
      nameModal.classList.add('hidden');
      if (modalAccountEmail) modalAccountEmail.value = '';
      if (modalAccountPass) modalAccountPass.value = '';
      updateAccessUi();
      if (inviteLoginPending && hasPersonalEventLogin()) {
        inviteLoginPending = false;
        location.reload();
        return;
      }
      render();
      maybeShowCompletionNotice();
    }

    function applyOpeningRows(rows, source = 'openings') {
      const firstOpeningLoad = openings.length === 0;
      const nextOpenings = (Array.isArray(rows) ? rows : []).map(row => normalizeOpening(row));
      const previousSignatures = new Map(openings.map(opening => [String(opening.id), openingGameSignature(opening)]));
      const gameDataChanged = nextOpenings.length !== openings.length || nextOpenings.some(opening =>
        previousSignatures.get(String(opening.id)) !== openingGameSignature(opening)
      );
      openings = nextOpenings;
      gameNameCache.clear();
      openingsById = new Map(openings.map(opening => [String(opening.id), opening]));
      if (gameDataChanged) scheduleFirebaseRender(firstOpeningLoad ? `${source}-initial` : source);
    }

    async function loadInviteCatalogSnapshot() {
      try {
        const response = await fetch('./catalog.snapshot.json', { cache: 'force-cache' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const snapshot = await response.json();
        const rows = Array.isArray(snapshot) ? snapshot : snapshot.rows;
        if (!Array.isArray(rows) || !rows.length) throw new Error('Пустой снимок каталога');
        applyOpeningRows(rows, 'invite-catalog');
      } catch (error) {
        console.warn('Invite catalog snapshot failed', error);
        // Сама комната всё равно может открыться: неизвестные названия будут
        // показаны заглушками, без дорогостоящего чтения всей коллекции.
      }
    }

    // A subscription exists only while its screen needs it. Generation guards
    // discard late callbacks after navigation or after the selection changes.
    let eventDataReady = false;
    const eventDataSubscriptions = new Map();
    function demandEventData(key, signature, start) {
      const previous = eventDataSubscriptions.get(key);
      if (previous?.signature === signature) return;
      previous?.stop();
      const token = { signature, ready: false, error: false, stop: () => {} };
      eventDataSubscriptions.set(key, token);
      const current = callback => (...args) => {
        if (eventDataSubscriptions.get(key) !== token) return;
        const becameReady = !token.ready || token.error;
        token.ready = true; token.error = false;
        callback(...args);
        if (becameReady) scheduleFirebaseRender('other');
      };
      current.guard = callback => (...args) => { if (eventDataSubscriptions.get(key) === token) callback(...args); };
      current.fail = callback => (...args) => {
        if (eventDataSubscriptions.get(key) !== token) return;
        token.error = true; token.ready = false; callback(...args); scheduleFirebaseRender('other');
      };
      token.stop = start(current) || (() => {});
    }
    function dropEventData(key) {
      const item = eventDataSubscriptions.get(key);
      eventDataSubscriptions.delete(key);
      item?.stop();
      if (eventRoomSubscriptions[key]) {
        eventRoomSubscriptions[key].forEach(stop => stop());
        eventRoomSubscriptions[key].clear();
      }
    }
    function watchEventRows(name, constraints, callback, current) {
      const target = constraints.length ? query(collection(db, name), ...constraints) : collection(db, name);
      return onSnapshot(target, current(snapshot => callback(snapshot.docs.map(d => ({ id: d.id, ...d.data() })))), current.fail(error => {
        console.error(`${name} snapshot error`, error);
      }));
    }
    function watchEventIds(name, field, ids, callback, current) {
      const unique = [...new Set(ids.map(String).filter(Boolean))].sort();
      if (!unique.length) { current(callback)([]); return () => {}; }
      const batches = [];
      for (let i = 0; i < unique.length; i += 30) batches.push(unique.slice(i, i + 30));
      const results = new Map();
      const stops = batches.map((batch, i) => onSnapshot(query(collection(db, name), where(field, 'in', batch)), current.guard(snapshot => {
        results.set(i, snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
        // Publish only a complete set, including ratings and alternative links.
        if (results.size === batches.length) current(callback)([...results.values()].flat());
      }), current.fail(error => console.error(`${name} snapshot error`, error))));
      return () => stops.forEach(stop => stop());
    }
    function neededEventSeasons() {
      return [...seasonDocs.values()].filter(row => {
        if (activeMode === 'endingrating') {
          if (!String(row.id).startsWith(`ending_${CURRENT_EVENT_YEAR}_`)) return false;
          if (row.id === endingPeriodKey('final')) return activeStage === 'final' &&
            (isAdmin() || row.participantBindings?.some(p => p.authUid === personalEventUid()));
          if (!isGuest()) return true;
          if (String(row.id) === endingPeriodKey('h1') && CURRENT_EVENT_YEAR === 2026) return false;
          return !row.closed && Boolean(getGuestNicknameForSeason(row)) &&
            (isAdminGuestPreview() || normalizeNickname(getGuestNicknameForSeason(row)) === normalizeNickname(myName));
        }
        if (!SEASONS.some(season => row.id === seasonKey(season))) return false;
        return !isGuest() || (!row.closed && Boolean(getGuestNicknameForSeason(row)));
      });
    }
    function watchEventCatalogYear(year, current) {
      return watchEventRows('openings', [where('year', 'in', [year, String(year)])], rows => applyOpeningRows(rows), current);
    }
    function syncEventData() {
      if (!eventDataReady || INITIAL_EVENT_ROOM_INVITE) return;
      const rating = activeMode === 'rating' || activeMode === 'endingrating';
      const predictions = activeMode === 'predictions';
      const wanted = new Set();
      const use = (key, signature, start) => { wanted.add(key); demandEventData(key, signature, start); };
      if (rating) {
        if (LOCAL_EVENTS_MODE) loadLocalEventData();
        else {
          const seasonIds = [...SEASONS.map(seasonKey), SEMIFINAL_META_KEY, ...['h1','h2','final'].map(endingPeriodKey)];
          use('seasons', 'year', current => watchEventIds('eventSeasons', documentId(), seasonIds, rows => {
            seasonDocs = new Map(rows.map(row => [row.id, row]));
            syncEventData();
            scheduleFirebaseRender('other');
          }, current));
          const states = neededEventSeasons();
          const annual = activeMode === 'endingrating' && activeStage === 'final'
            && (isAdmin() || states.some(row => row.id === endingPeriodKey('final')));
          const keys = states.filter(row => !annual || row.id === endingPeriodKey('final')).map(row => row.id).sort();
          const ids = [...new Set(states.flatMap(row => {
            if (annual && row.id !== endingPeriodKey('final')) return isAdmin() ? row.semifinalOpeningIds || [] : [];
            if (isGuest()) return row.selectedOpeningIds || [];
            return [...(row.selectedOpeningIds || []), ...(row.semifinalOpeningIds || [])];
          }).map(String))].sort();
          const catalogSignature = isAdmin() && activeStage === 'basket' ? 'current-year' : JSON.stringify(ids);
          use('catalog', catalogSignature, current => {
            return catalogSignature === 'current-year'
              ? watchEventCatalogYear(CURRENT_EVENT_YEAR, current)
              : watchEventIds('openings', documentId(), ids, rows => applyOpeningRows(rows), current);
          });
          const ownFinal = annual && !isAdmin();
          // Guests see only their own checkmarks and comments. Admin standings need the whole season.
          const personal = ownFinal || isGuest();
          const voteKeys = ownFinal ? [endingPeriodKey('final') + '__' + personalEventUid()]
            : isGuest() ? states.flatMap(row => {
              const name = normalizeNickname(getGuestNicknameForSeason(row));
              return (row.selectedOpeningIds || []).map(id => row.id + '__' + name + '__' + id);
            }).sort() : keys;
          use('event-ratings', JSON.stringify([personal, voteKeys]), current => watchEventIds('eventRatings', personal ? documentId() : 'seasonKey', voteKeys, rows => {
            eventRatings = rows; scheduleFirebaseRender('other');
          }, current));
          use('alt-links', JSON.stringify(ids), current => watchEventIds('eventAltLinks', documentId(), ids, rows => {
            eventAltLinks = new Map(rows.map(row => [row.id, row])); scheduleFirebaseRender('other');
          }, current));
          if (isAdmin() && !(activeMode === 'endingrating' && activeStage === 'final')) {
            use('basket', 'year', current => watchEventIds('eventBasket', documentId(), seasonIds, rows => {
              eventBasket = Object.fromEntries(rows.map(row => [row.id, row]));
              eventBasketError = ''; scheduleFirebaseRender('other');
            }, current));
            use('notifications', 'year', current => watchEventRows('eventNotifications', [where('year', '==', CURRENT_EVENT_YEAR)], rows => {
              eventNotifications = new Map(rows.map(row => [row.id, row])); maybeShowCompletionNotice();
            }, current));
          }
        }
      } else if (window.OC_CATALOG_STORE && !predictions && activeMode !== 'tournaments') {
        use('catalog', 'published-games', current => {
          void window.OC_CATALOG_STORE.read().then(current(snapshot => {
            if (snapshot?.rows?.length) applyOpeningRows(snapshot.rows);
            else current.fail(() => {})();
          })).catch(current.fail(error => console.error('Quiz catalog unavailable', error)));
        });
      } else if (activeMode === 'tournaments') {
        use('catalog', 'tournaments', current => {
          void window.OC_CATALOG_STORE.read().then(current(snapshot => {
            if (snapshot?.rows?.length) tournamentEntries = snapshot.rows;
            else current.fail(() => {})();
          })).catch(current.fail(error => console.error('Tournament catalog could not be loaded', error)));
        });
      } else if (predictions) {
        const year = predictionYear;
        use('catalog', `prediction-year:${year}`, current => watchEventCatalogYear(year, current));
      } else {
        // A failed store script must never cause a live scan of the entire catalog.
        use('catalog', 'static-fallback', current => {
          void fetch('./catalog.snapshot.json', { cache: 'no-cache' })
            .then(response => response.json())
            .then(snapshot => {
              if (!snapshot?.rows?.length) throw Error('Empty catalog');
              current(applyOpeningRows)(snapshot.rows);
            }).catch(current.fail(error => console.error('Game catalog unavailable', error)));
        });
      }
      const games = activeMode === 'tournaments' ? ['profiles']
        : predictions ? ['profiles', 'predictions']
        : rating ? (isAdmin() && !(activeMode === 'endingrating' && activeStage === 'final') ? ['profiles'] : [])
        : [...((activeMode === 'bestworst' && eventRoomId('bestworst'))
            || (activeMode === 'guess' && guessFilters.source === 'ratings')
            || (activeMode === 'blindtier' && blindTierFilters.source === 'ratings') ? ['ratings'] : []),
           'profiles', ...(activeMode === 'guess' ? ['guess'] : []),
           ...(['bestworst','codenames','whoami'].includes(activeMode) ? [activeMode] : []),
           ...(activeMode === 'bestworst' ? ['submissions'] : [])];
      for (const key of games) use(key, key, current => startEventModeData(key, current));
      for (const key of eventDataSubscriptions.keys()) if (!wanted.has(key)) dropEventData(key);
    }
    window.addEventListener('pagehide', () => {
      for (const key of eventDataSubscriptions.keys()) dropEventData(key);
    });
    window.addEventListener('pageshow', event => { if (event.persisted) { syncEventData(); scheduleRender(); } });

    function startEventModeData(key, current) {
      const subscribe = (target, receive, fail) => onSnapshot(target, current(receive), current.fail(fail));
      if (key === 'ratings') {
        return watchPublicScores({
          db, doc, getDocFromServer, collection, query, where, Timestamp, onSnapshot, setDoc,
          store: window.OC_CATALOG_STORE, isAdmin
        }, current(rows => { mainRatings = rows; scheduleFirebaseRender('other'); }),
        current.fail(error => console.error('Game ratings unavailable', error)));
      }
      if (key === 'profiles') {
        return subscribe(collection(db, 'userProfiles'), snapshot => {
        userProfiles = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        scheduleFirebaseRender('other');
      }, error => {
        console.error('userProfiles snapshot error', error);
        userProfiles = [];
        scheduleFirebaseRender('other');
      });
      }
      if (key === 'guess') {
        return subscribe(collection(db, 'guessCollections'), snapshot => {
        guessCollections = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        scheduleFirebaseRender('other');
      }, error => {
        console.error('guessCollections snapshot error', error);
        guessCollections = [];
        guessCollectionStatus = 'Не удалось загрузить подборки.';
        scheduleFirebaseRender('other');
      });
      }
      if (key === 'bestworst') {
        return subscribe(eventRoomRegistryRef('bestworst'), snapshot => {
        const data = snapshot.exists() ? snapshot.data() : {};
        if (snapshot.exists() && data.status) eventRoomCache.bestworst.set(BW_ROOM_ID, { id:BW_ROOM_ID, ...data });
        else eventRoomCache.bestworst.delete(BW_ROOM_ID);
        syncEventRoomSubscriptions('bestworst', data.roomIds || []);
      }, error => {
        console.error('bestWorstRooms registry snapshot error', error);
        bestWorstRoom = null;
        bestWorstStatus = 'Не удалось загрузить лобби.';
        scheduleFirebaseRender('other');
      });
      }
      if (key === 'submissions') {
        return subscribe(collection(db, BW_SUBMISSION_COLLECTION), snapshot => {
        bestWorstSubmissions = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
        void bwMaybeAutoReveal();
        scheduleFirebaseRender('other');
      }, error => {
        console.error('bestWorstSubmissions snapshot error', error);
        bestWorstSubmissions = [];
        bestWorstStatus = 'Не удалось прочитать ответы bestWorstSubmissions.';
        scheduleFirebaseRender('other');
      });
      }
      if (key === 'codenames') {
        return subscribe(eventRoomRegistryRef('codenames'), snapshot => {
        const data = snapshot.exists() ? snapshot.data() : {};
        if (snapshot.exists() && data.status) eventRoomCache.codenames.set(CODENAMES_ROOM_ID, { id:CODENAMES_ROOM_ID, ...data });
        else eventRoomCache.codenames.delete(CODENAMES_ROOM_ID);
        syncEventRoomSubscriptions('codenames', data.roomIds || []);
      }, error => {
        console.error('codenames registry snapshot error', error);
        codenamesRooms = [];
        codenamesRoom = null;
        codenamesStatus = 'Не удалось загрузить игру.';
        if (activeMode === 'codenames') scheduleFirebaseRender('other');
      });
      }
      if (key === 'whoami') {
        return subscribe(eventRoomRegistryRef('whoami'), snapshot => {
        const data = snapshot.exists() ? snapshot.data() : {};
        if (snapshot.exists() && data.status) eventRoomCache.whoami.set(WHO_AM_I_ROOM_ID, { id:WHO_AM_I_ROOM_ID, ...data });
        else eventRoomCache.whoami.delete(WHO_AM_I_ROOM_ID);
        syncEventRoomSubscriptions('whoami', data.roomIds || []);
      }, error => {
        console.error('whoami registry snapshot error', error);
        whoAmIRooms = [];
        whoAmIRoom = null;
        whoAmIStatus = 'Не удалось загрузить комнаты «Кто я?».';
        if (activeMode === 'whoami') scheduleFirebaseRender('whoami');
      });
      }
      if (key === 'predictions') {
        return subscribe(collection(db, PREDICTION_COLLECTION), snapshot => {
        const currentKey = predictionDocKey();
        const ownDocumentChanged = snapshot.docChanges().some(change => change.doc.id === currentKey);
        predictionDocs = new Map(snapshot.docs.map(d => [d.id, { id: d.id, ...d.data() }]));
        if (ownDocumentChanged && !predictionDraftDirty) {
          predictionDraft = null;
          predictionDraftKey = '';
          if (activeMode === 'predictions') scheduleFirebaseRender('other');
        }
      }, error => {
        console.error('eventPredictions snapshot error', error);
        predictionDocs = new Map();
        predictionStatus = 'Не удалось загрузить предикты.';
        if (activeMode === 'predictions') scheduleFirebaseRender('other');
      });
      }
    }

    async function init() {
      if (!['user', 'admin', 'guest'].includes(accessLevel)) accessLevel = '';
      if (accessLevel === 'admin') accessLevel = '';
      if (accessLevel === 'guest' && !guestSlot) accessLevel = '';
      bindShell();
      updateAccessUi();
      try {
        const restoredFromMain = await restoreMainSiteLogin();
        if (!auth.currentUser) await signInAnonymously(auth);
        if (restoredFromMain) updateAccessUi();
      } catch (e) {
        console.error('anonymous auth failed', e);
      }
      if (INITIAL_EVENT_ROOM_INVITE) {
        await loadInviteCatalogSnapshot();
        subscribeInitialEventRoomInvite(INITIAL_EVENT_ROOM_INVITE);
      } else {
        if (!canAccessMode(activeMode)) activeMode = defaultAccessibleMode();
        await restoreEventActivity();
        eventDataReady = true;
        syncEventData();
      }
      if (LOCAL_EVENTS_MODE) {
        window.addEventListener('storage', (e) => {
          if (e.key === EVENT_BASKET_KEY) {
            loadEventBasket();
            scheduleFirebaseRender('other');
          }
        });
      }
      setInterval(() => {
        [['bestworst',bestWorstRoom],['codenames',codenamesRoom],['whoami',whoAmIRoom]].forEach(([mode,room]) => {
          if (room && eventRoomId(mode) === room.id && !eventRoomPlayers(room).some(player => player.key === eventRoomPlayerKey(mode))) {
            void updateEventRoomSpectator(mode, room, true).catch(() => {});
          }
        });
      }, 10 * 60 * 1000);
      if (!hasAccess() && !INITIAL_EVENT_ROOM_INVITE) showAuthModal('Введите пароль для входа.');
      else if (isAdmin() && !myName) showNameModal();
      render();
    }

    init();

