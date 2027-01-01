import { mountRankings } from './album-rankings.js?v=year3';
import { bindPicker } from './filter-picker.js?v=1';
import { attachMatcher, startLinkRepair } from './anime-match.js?v=3';
import { difficulty, levels, statistics, weekInfo } from './weekly-quiz.js?v=2';
import { animeLinks, linksReady, popularity } from './anime-links.js?v=3';
  import { adminUids } from './firebase-config.js';
  import { renderProfileAppearance, profileImage } from './profile-appearance.js?v=20261226-banner-cover';
  import { downloadTierImage } from './tier-image-export.js?v=5';
  import { readGameActivity, resumableGames } from './resume-activity.js?v=2';
  import { normalizeCoverPosition, coverPositionAttribute, coverFrameSize, paintTrackCover } from './track-cover-position.js?v=2';
  import { getSiteFirestore, awaitWriteConfirmation } from './firestore-local-cache.js?v=1';

  (function() {
    if (!window.storage) {
      window.storage = {
        async get(key, shared) {
          const value = localStorage.getItem(key);
          return value === null ? null : { value };
        },
        async set(key, value, shared) {
          localStorage.setItem(key, value);
          return true;
        }
      };
    }

    const KEY = 'op-ed-entries';
    const NAME_KEY = 'my-display-name';
    const AVATAR_KEY = 'my-avatar';
    const AVATARS_MAP_KEY = 'avatars-map';
    const DEMO_KEY = 'op-ed-demo-loaded';
    const MANUAL_RANKS_KEY = 'manual-ranks';
    const SCALE_KEY = 'rating-scale';
    const CONTENT_FILTER_KEY = 'content-filter-mode';
    const TIER_ORDERS_KEY = 'tier-orders';
    const TIER_LABELS_KEY = 'tier-labels';
    const TIER_PLACEMENTS_KEY = 'tier-placements';
    const ACCESS_KEY = 'op-ed-access-level';
    const PRIMARY_NAME_KEY = 'op-ed-primary-account-name';
    const PERSONAL_ACCOUNT_AUTH_ENABLED = true;
    const PERSONAL_ACCOUNT_DISABLED_MESSAGE = 'Регистрация сейчас недоступна. Попробуйте позже.';
    const ADMIN_NICKNAMES = new Set(['пес_кошачий', 'пёс_кошачий', 'toxexex', 'egortos', 'кофа']);
    const ADMIN_UIDS = new Set(adminUids);
    const CONFIRMED_LEGACY_MANUAL_TOP_KEYS = new Set(['пёс_кошачий', 'пес_кошачий', 'egortos', 'кофа', 'holdes']);
    const EVENT_BASKET_KEY = 'aboba-events-basket-v1';
    const IMAGE_UPLOAD_WORKER = 'https://oped-image-upload.keeperkeeper2003-01e.workers.dev';
    const IMAGE_UPLOAD_SECRET_KEY = 'op-ed-image-upload-secret';
    const DAILY_DISMISSED_KEY = 'op-ed-daily-dismissed-v1';
    const CATALOG_VIEW_KEY = 'op-ed-catalog-view-v1';
    const WELCOME_ACK_KEY = 'op-ed-welcome-ack-v1';
    const CATALOG_ADMIN_WORKSPACE = window.OC_CATALOG_ADMIN_WORKSPACE === true;
    const DAILY_MSK_OFFSET_HOURS = 3;
    const DAILY_RELEASE_HOUR = 18;
    const NATURAL_COLLATOR = new Intl.Collator(['ru', 'en'], { numeric: true, sensitivity: 'base' });
    const compareNatural = (left, right) => NATURAL_COLLATOR.compare(String(left ?? ''), String(right ?? ''));

    const EVENT_BASKET_ALLOWED = new Set(['пескошачий', 'egortos']);
    const MIN_PUBLIC_VOTES = 3;
    const FIVE_SCORE_LABELS = { 1: 'залупа', 2: 'не очень', 3: '50/50', 4: 'норм', 5: 'заебись' };
    const AVATAR_OPTIONS = ['🙂','😎','🦊','🐱','🐧','🐉','👹','🌸','🎧','🎤','🎵','🔥','💿','📼','🌙','⭐','📺','🎬','🍥','⚔️','👾','🦄','🐺','🍜'];
    let entries = [];
    let myName = '';
    let myAvatar = '🙂';
    let authenticatedUid = '';
    let avatarsMap = {};
    let ratingScale = 'int'; // 'int', 'half' or personal 'five'
    let accessLevel = '';
    let catalogView = 'detailed';
    try {
      accessLevel = sessionStorage.getItem(ACCESS_KEY) || '';
      if (localStorage.getItem(CATALOG_VIEW_KEY) === 'compact') catalogView = 'compact';
    } catch (_) {}
    const FILTER_DEFAULTS = { search: '', type: '', fromYear: '', fromSeason: 'winter', toYear: '', toSeason: 'fall', scoreCmp: '', scoreValue: '', myScoreCmp: '', myScoreValue: '', missingOnly: false, hideChinese: true, hideMovie: true, hideShortened: true, studios: [], directors: [], performers: [], franchises: [] };
    const cloneFilterState = source => ({ ...source, studios: [...(source.studios || [])], directors: [...(source.directors || [])], performers: [...(source.performers || [])], franchises: [...(source.franchises || [])] });
    function loadFilterState(key) {
      try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null');
        return cloneFilterState(saved && typeof saved === 'object' ? { ...FILTER_DEFAULTS, ...saved } : FILTER_DEFAULTS);
      } catch (_) {
        return cloneFilterState(FILTER_DEFAULTS);
      }
    }
    const catalogFilters = loadFilterState('op-ed-catalog-filters-v1');
    const profileFilters = loadFilterState('op-ed-profile-filters-v1');
    function persistFilterStates() {
      try {
        localStorage.setItem('op-ed-catalog-filters-v1', JSON.stringify(catalogFilters));
        localStorage.setItem('op-ed-profile-filters-v1', JSON.stringify(profileFilters));
        localStorage.setItem('op-ed-catalog-sort-v1', sortMode);
      } catch (_) {}
    }
    let filters = catalogFilters;
    const catalogSortModes = new Set(['added_desc', 'score', 'score_asc', 'year_desc', 'year_asc', 'title']);
    let sortMode = 'added_desc';
    const catalogPositionKey = 'op-ed-catalog-position-v1';
    let catalogPosition = { page: 1, y: 0 };
    try {
      const savedSort = localStorage.getItem('op-ed-catalog-sort-v1');
      if (catalogSortModes.has(savedSort)) sortMode = savedSort;
      const saved = JSON.parse(sessionStorage.getItem(catalogPositionKey) || 'null');
      if (Number.isInteger(saved?.page) && saved.page >= 1 && Number.isFinite(saved.y) && saved.y >= 0) {
        catalogPosition = saved;
      }
    } catch (_) {}
    let catalogRestorePending = true;
    let editingId = null;
    let manualRanks = {};
    let topMode = 'manual'; // manual top is the main profile mode
    let arScoreFilter = '';
    let arScoreMetric = 'total';
    let arSortMode = 'score';
    let arSortDir = 'desc';
    let profileUser = '';
    let globalTopType = 'OP';
    let globalTopScope = 'all';
    let globalTopRenderLimit = 30;
    let PAGE_SIZE = catalogView === 'compact' ? 60 : 48;
    let chartPage = catalogPosition.page;
    let profileTopPage = { OP: 1, ED: 1 };
    let allRatingsPage = 1;
    let profileTopExpanded = { OP: false, ED: false };
    let manualEditMode = false;
    let manualDirty = false;
    let manualShowHidden = false;
    let manualHiddenForEdit = {};

    const SEASON_LABEL = { winter: 'Зима', spring: 'Весна', summer: 'Лето', fall: 'Осень' };
    const $ = (sel) => document.querySelector(sel);

    const listContainer = $('#oc-list-container');
    const statusEl = $('#oc-status');
    const resultCountEl = $('#oc-resultcount');
    const nameInput = $('#oc-myname');
    const avatarBtn = $('#oc-avatar-btn');
    const avatarPicker = $('#oc-avatar-picker');
    const dailyBell = $('#oc-daily-bell');
    const dailyBellDot = $('#oc-daily-bell-dot');
    const accountWelcome = $('#oc-account-welcome');
    const welcomeAck = $('#oc-welcome-ack');
    const catalogProgress = $('#oc-catalog-progress');
    const detailedViewBtn = $('#oc-view-detailed');
    const compactViewBtn = $('#oc-view-compact');
    const dailyPanel = $('#oc-daily-panel');
    const dailyToast = $('#oc-daily-toast');
    const scaleSelect = $('#oc-scale-select');
    const contentFilterSelect = $('#oc-content-filter-select');
    const filterStatEl = $('#oc-filterstat');
    const mainPanel = $('#oc-main-panel');
    const profilePanel = $('#oc-profile-panel');
    const reratingPanel = $('#oc-rerating-panel');
    const discoveryPanel = $('#oc-discovery-panel');
    const top100Panel = $('#oc-top100-panel');
    const seasonPanel = $('#oc-season-panel');
    const tierPanel = $('#oc-tier-panel');
    const statsPanel = $('#oc-stats-panel');
    const entityPanel = $('#oc-entity-panel');
    const entityTitleEl = $('#oc-entity-title');
    const entitySubtitleEl = $('#oc-entity-subtitle');
    const entityBackBtn = $('#oc-entity-back');
    const entityCreateForm = $('#oc-entity-create');
    const entityValueSelect = $('#oc-entity-value');
    const entityImageInput = $('#oc-entity-image');
    const entityFiltersEl = $('#oc-entity-filters');
    const entityFiltersToggle = $('#oc-entity-filters-toggle');
    const entityAlbumTools = $('#oc-entity-album-tools');
    const entityAlbumSearchInput = $('#oc-entity-album-search');
    const entityAlbumSortSelect = $('#oc-entity-album-sort');
    const entityTrackSortSelect = $('#oc-entity-track-sort');
    const entitySearchInput = $('#oc-entity-search');
    const entityTrackTypeSelect = $('#oc-entity-track-type');
    const entityFromYearSelect = $('#oc-entity-from-year');
    const entityFromSeasonSelect = $('#oc-entity-from-season');
    const entityToYearSelect = $('#oc-entity-to-year');
    const entityToSeasonSelect = $('#oc-entity-to-season');
    const entityProgressSelect = $('#oc-entity-progress');
    const entityRateAllBtn = $('#oc-entity-rate-all');
    const entityGridEl = $('#oc-entity-grid');
    const entityTracksEl = $('#oc-entity-tracks');
    const openingModal = $('#oc-opening-modal');
    const confirmModal = $('#oc-confirm-modal');
    const franchiseRepairModal = $('#oc-franchise-repair-modal');
    const imageMigrationBtn = $('#oc-image-migration-btn');
    const imageMigrationInlineBtn = $('#oc-image-migration-inline-btn');
    const imageMigrationModal = $('#oc-image-migration-modal');
    let imageMigrationRunning = false;
    let imageMigrationStopRequested = false;


    const authModal = $('#oc-auth-modal');
    const authIdentifierInput = $('#oc-auth-identifier');
    const authPassInput = $('#oc-auth-pass');
    const authRememberInput = $('#oc-auth-remember');
    const authSaveBtn = $('#oc-auth-save');
    const authForgotBtn = $('#oc-auth-forgot');
    const authLogoutBtn = $('#oc-auth-logout');
    const authRegisterOpenBtn = $('#oc-auth-register-open');
    const registerModal = $('#oc-register-modal');
    const registerCloseBtn = $('#oc-register-close');
    const authError = $('#oc-auth-error');
    const authCloseBtn = $('#oc-auth-close');
    const accessBadge = $('#oc-access-badge');
    const franchiseRepairBtn = $('#oc-franchise-repair-btn');
    const profileUserSelect = $('#oc-profile-user');
    const profileReratePanel = $('#oc-profile-rerate');
    const manualHiddenToggleBtn = $('#oc-manual-hidden-toggle-btn');
    const seasonYearsEl = $('#oc-season-years');
    const seasonTitleEl = $('#oc-season-title');
    const seasonSubtitleEl = $('#oc-season-subtitle');
    const seasonListEl = $('#oc-season-list');
    const seasonRateBtn = $('#oc-season-rate-btn');
    const seasonRateAllBtn = $('#oc-season-rate-all-btn');
    const seasonPrevBtn = $('#oc-season-prev-btn');
    const seasonTierBtn = $('#oc-season-tier-btn');
    const evaluatorEl = $('#oc-season-evaluator');
    const nameModal = $('#oc-name-modal');
    const modalNameInput = $('#oc-modal-name');
    const modalNameSave = $('#oc-modal-name-save');
    const modalNameClose = $('#oc-modal-name-close');
    const modalAccountEmail = $('#oc-modal-account-email');
    const modalAccountPass = $('#oc-modal-account-pass');
    const forgotPasswordBtn = $('#oc-forgot-password');
    const rememberAccountInput = $('#oc-remember-account');
    const modalNameError = $('#oc-modal-name-error');
    const registerNameInput = $('#oc-register-name');
    const registerEmailInput = $('#oc-register-email');
    const registerPassInput = $('#oc-register-pass');
    const registerPassConfirmInput = $('#oc-register-pass-confirm');
    const registerRememberInput = $('#oc-register-remember');
    const registerSaveBtn = $('#oc-register-save');
    const registerError = $('#oc-register-error');

    const SEASON_ORDER = ['winter', 'spring', 'summer', 'fall'];
    const SEASON_START_MONTH = { winter: 0, spring: 3, summer: 6, fall: 9 };
    let activeTab = 'chart';
    let expandedYear = new Date().getFullYear();
    let selectedSeason = null;
    let seasonType = 'OP';
    let seasonHideChinese = true;
    let seasonHideMovie = true;
    let seasonHideShortened = true;
    let seasonQueue = [];
    let seasonQueueIndex = 0;
    let evaluatorMode = 'season';
    let blindPendingRating = null;
    let blindSessionStats = null;
    let dailyActiveKey = '';
    let dailyCalendarMonth = null;
    let dailyRefreshTimer = null;
    let firebaseOpenings = [];
    let firebaseRatings = [];
    let firebaseRatingsScope = 'none';
    let firebaseManualRanks = [];
    let firebaseUserProfiles = [];
    let firebaseEntityCards = [];
    let firebaseUnsubEntityCards = null;
    let activeEntityType = 'studios';
    let activeEntityCardId = '';
    let entityFiltersExpanded = false;
    let activeEntityQueueLabel = '';
    let activeRatingQueueContext = {};
    let activeEntityFilteredEntries = [];
    let entityCardRenderLimit = 40;
    let entityTrackRenderLimit = 30;
    let firebaseUnsubOpenings = null;
    let firebaseUnsubRatings = null;
    let firebaseUnsubManualRanks = null;
    let firebaseUnsubUserProfiles = null;
    let firebaseUnsubTierOrders = null;
    let firebaseUnsubEventBasket = null;
    let firebaseEventBasket = {};
    let firebaseEventBasketLoaded = false;
    let firebaseDbInstance = null;
    const remoteDataState = {
      openings: { started: false, ready: false, promise: null, resolve: null },
      ratings: { started: false, ready: false, promise: null, resolve: null },
      manualRanks: { started: false, ready: false, promise: null, resolve: null },
      userProfiles: { started: false, ready: false, promise: null, resolve: null },
      entityCards: { started: false, ready: false, promise: null, resolve: null },
      tier: { started: false, ready: false, promise: null, resolve: null },
      eventBasket: { started: false, ready: false, promise: null, resolve: null }
    };
    let routeDataSyncId = 0;
    let tierOrders = {};
    let tierLabels = {};
    let tierPlacements = {};
    let statsTypeFilter = '';
    let tierSelection = { type: 'OP', year: new Date().getFullYear(), season: 'winter' };
    let extendedDbCache = null;

    // ---------- performance layer for large catalogs ----------
    // UI shows only paginated cards, but with thousands of tracks the expensive part is
    // repeated filtering/statistics over the whole in-memory catalog. These counters and
    // caches keep repeated renders cheap and coalesce several Firestore snapshots into one UI refresh.
    let dataVersion = 0;
    let catalogVersion = 0;
    let manualRanksVersion = 0;
    let avatarsVersion = 0;
    let entriesById = new Map();
    let entrySearchIndexes = new WeakMap();
    let searchRelevanceCache = new WeakMap();
    let filterOptionsVersion = -1;
    let categoryCacheVersion = -1;
    let categoryCache = {};
    const filterPickers = new Map();
    let profileUsersCache = { key: '', names: [] };
    let filteredCache = { key: '', value: null };
    let sortedCache = { key: '', input: null, value: null };
    let globalTopCache = new Map();
    let uiRefreshTimer = null;
    let uiRefreshNeedsFilterOptions = false;
    let suppressChartRatingRefreshUntil = 0;
    let lastOpeningsSnapshotKey = '';

    function dispatchAppEvent(name, detail = {}) {
      const payload = { activeTab, ...detail };
      window.dispatchEvent(new CustomEvent(name, { detail: payload }));
      document.dispatchEvent(new CustomEvent(name, { detail: payload }));
    }

    function appDataSnapshot() {
      return {
        entries,
        coverageCatalogRequested: Boolean(coverageRequestedOwner && manualSameUser(coverageRequestedOwner, myName)),
        coverageCatalogReady: openingsScopeKey === 'all' && remoteDataState.openings.ready && !coverageCatalogError,
        ratings: firebaseRatings,
        ratingsUsers: remoteDataState.ratings.ready && firebaseRatingsScope === 'user'
          ? JSON.parse(ratingsUserKey)[0] : [],
        manualRanks,
        userProfiles: firebaseUserProfiles,
        currentUser: {
          nickname: myName,
          uid: currentPersonalUid(),
          avatar: myAvatar,
          accessLevel,
          authenticated: Boolean(accessLevel && currentPersonalUid() && myName)
        },
        activeTab
      };
    }

    function publishAppData(reason = 'update') {
      const snapshot = appDataSnapshot();
      window.OC_APP_DATA = window.OC_APP_DATA || {};
      Object.assign(window.OC_APP_DATA, snapshot);
      dispatchAppEvent('oped:app-data-updated', { reason, snapshot });
      return snapshot;
    }

    window.OC_APP_BRIDGE = {
      snapshot: appDataSnapshot,
      canSaveCover: id => isAdmin() && entriesById.has(String(id)),
      saveTrackCover,
      managedCover: row => managedFallbackImagePath(row?.image) ? normalizeUrl(row.image) : '',
      profileEmoji: avatarFor,
      coverPosition: normalizeCoverPosition,
      async listManagedProfiles() {
        if (!isCatalogAdmin()) throw new Error('Открой админ-панель под личным аккаунтом администратора.');
        const db = await waitForFirebaseDb();
        return db.listProfileNicknames();
      },
      removeManagedProfile(name) {
        if (!isCatalogAdmin()) throw new Error('Удаление доступно в админ-панели.');
        return deleteProfileFully(name);
      },
      async loadCoverageCatalog() {
        if (!myName || activeTab !== 'profile') throw new Error('Открой свой профиль для загрузки карты.');
        coverageRequestedOwner = myName;
        if (coverageCatalogError) remoteDataState.openings.started = false;
        await syncRouteDataSubscriptions(activeTab);
        if (!appDataSnapshot().coverageCatalogReady) throw new Error('Не удалось загрузить карту. Попробуй ещё раз.');
        publishAppData('coverage-catalog-loaded');
      },
      refreshRouteSubscriptions: () => syncRouteDataSubscriptions(activeTab),
      requestLogin: message => showAuthModal(message || 'Войди в личный аккаунт.'),
      openTrack: id => openCardModal(String(id || '')),
      rateTrack: id => startOpeningRating(String(id || '')),
      top100Meta(type) {
        const cleanType = type === 'ED' ? 'ED' : 'OP';
        const row = getManualRanksForUser(myName) || {};
        return {
          candidates: Array.from(new Set((row[`candidates${cleanType}`] || []).map(String).filter(Boolean))),
          pins: sanitizeTopPins(row[`pins${cleanType}`])
        };
      },
      isTopCandidate(id, type) {
        const cleanType = type === 'ED' ? 'ED' : 'OP';
        const row = getManualRanksForUser(myName) || {};
        return (row[`candidates${cleanType}`] || []).map(String).includes(String(id));
      },
      async toggleTopCandidate(id, type) {
        if (!myName || !currentPersonalUid()) throw new Error('Для кандидатов войди в личный аккаунт.');
        const cleanType = type === 'ED' ? 'ED' : 'OP';
        const openingId = String(id || '');
        const current = getManualRanksForUser(myName) || {};
        const field = `candidates${cleanType}`;
        const candidates = new Set((current[field] || []).map(String));
        if (candidates.has(openingId)) candidates.delete(openingId);
        else candidates.add(openingId);
        const next = { ...current, [field]: [...candidates] };
        rememberManualRanksForUser(myName, next);
        await saveManualRanks();
        publishAppData('top100-candidates-saved');
        return candidates.has(openingId);
      },
      async addTenRatedCandidates(type = 'OP') {
        const candidateType = type === 'ED' ? 'ED' : 'OP';
        const field = `candidates${candidateType}`;
        const owner = myName;
        const uid = currentPersonalUid();
        if (!owner || !uid) throw new Error('Для кандидатов войди в личный аккаунт.');
        if (activeTab !== 'profile' || !manualSameUser(profileUserSelect?.value || profileUser || owner, owner)) {
          throw new Error('Открой свой профиль.');
        }
        await syncRouteDataSubscriptions(activeTab);
        if (myName !== owner || currentPersonalUid() !== uid) throw new Error('Аккаунт изменился. Повтори добавление.');
        if (!remoteDataState.ratings.ready || !remoteDataState.openings.ready || !remoteDataState.manualRanks.ready) {
          throw new Error('Не удалось загрузить все оценки и кандидатов. Попробуй ещё раз.');
        }
        const current = getManualRanksForUser(owner) || {};
        const candidates = new Set((current[field] || []).map(String).filter(Boolean));
        const tens = entries.filter(entry => entry.type === candidateType && scoreFor(entry, owner) === 10);
        const missing = [...new Set(tens.map(entry => String(entry.id)).filter(Boolean))].filter(id => !candidates.has(id));
        if (!missing.length) return { added: 0, total: tens.length };
        const next = { ...current, [field]: [...candidates, ...missing] };
        rememberManualRanksForUser(owner, next);
        try {
          await saveManualRanks();
        } catch (error) {
          rememberManualRanksForUser(owner, current);
          try { await window.storage.set(MANUAL_RANKS_KEY, JSON.stringify(manualRanks), true); } catch (_) {}
          publishAppData('top100-candidates-failed');
          throw error;
        }
        publishAppData('top100-tens-added');
        return { added: missing.length, total: tens.length };
      },
      async addTopCandidates(type) {
        if (!myName || !currentPersonalUid()) throw new Error('Для изменения топа войди в личный аккаунт.');
        const cleanType = type === 'ED' ? 'ED' : 'OP';
        const current = getManualRanksForUser(myName) || {};
        const candidates = (current[`candidates${cleanType}`] || []).map(String);
        const order = applyTopPins(
          Array.from(new Set([...candidates, ...savedManualOrderFor(myName, cleanType)])),
          current[`pins${cleanType}`]
        );
        const next = { ...current, manualCreated: true, [cleanType]: order };
        rememberManualRanksForUser(myName, next);
        await saveManualRanks(true);
        publishAppData('top100-candidates-added');
        return next;
      },
      async saveTopPins(type, pins) {
        if (!myName || !currentPersonalUid()) throw new Error('Для закрепления войди в личный аккаунт.');
        const cleanType = type === 'ED' ? 'ED' : 'OP';
        const current = getManualRanksForUser(myName) || {};
        const cleanPins = sanitizeTopPins(pins);
        const next = {
          ...current,
          manualCreated: true,
          [cleanType]: applyTopPins(savedManualOrderFor(myName, cleanType), cleanPins),
          [`pins${cleanType}`]: cleanPins
        };
        rememberManualRanksForUser(myName, next);
        await saveManualRanks(true);
        publishAppData('top100-pins-saved');
        return next;
      },
      async saveDuelRanks(type, order) {
        if (!myName || !currentPersonalUid()) throw new Error('Для сохранения войди в личный аккаунт.');
        const cleanType = type === 'ED' ? 'ED' : 'OP';
        const current = getManualRanksForUser(myName) || {};
        const next = {
          ...current,
          manualCreated: true,
          [cleanType]: Array.from(new Set((order || []).map(String).filter(Boolean))).slice(0, 100)
        };
        rememberManualRanksForUser(myName, next);
        await saveManualRanks(true);
        manualDirty = false;
        publishAppData('manual-ranks-saved');
        return next;
      },
      async saveCollections(collections, baseline = dailyProfileFor(myName)?.collections || []) {
        if (!window.OPED_DB?.saveUserCollections) throw new Error('Хранилище подборок ещё не подключено.');
        const name = myName, uid = currentPersonalUid();
        const rows = await window.OPED_DB.saveUserCollections(name, collections, structuredClone(baseline));
        if (myName !== name || uid !== currentPersonalUid()) throw Error('Аккаунт изменился.');
        const profileIndex = firebaseUserProfiles.findIndex(row => normalizedAccountName(row.nicknameKey || row.nickname || row.id) === normalizedAccountName(myName));
        if (profileIndex >= 0) firebaseUserProfiles[profileIndex] = { ...firebaseUserProfiles[profileIndex], collections: rows };
        publishAppData('collections-saved');
        return rows;
      },
      profileData(name = myName) {
        return dailyProfileFor(name) || null;
      },
      userScore(id, name = myName) {
        const entry = entriesById.get(String(id || ''));
        if (!entry) return null;
        const publicScore = scoreFor(entry, name);
        return publicScore !== null ? publicScore : personalScoreFor(entry, name);
      },
      ratingConfig() {
        return {
          min: ratingMin(),
          max: ratingMax(),
          step: scaleStep(),
          defaultScore: defaultScore(),
          personal: isPersonalScale()
        };
      },
      async saveTrackScore(id, value) {
        if (!myName || !currentPersonalUid()) throw new Error('Для сохранения войди в личный аккаунт.');
        const entry = entriesById.get(String(id || ''));
        const score = clampScore(value);
        if (!entry || score === null) throw new Error('Некорректная оценка.');
        let result;
        if (isPersonalScale()) {
          entry.personalScores = entry.personalScores || {};
          entry.personalScores[myName] = score;
          result = await saveRatingExtras(entry.id, myName, { personalScore: score });
          await removeRateLaterEntry(entry.id);
          touchEntryCache(entry);
          markRatingDataChanged();
        } else {
          result = await persistCompleteRating(entry, {
            score,
            songScore: songScoreFor(entry, myName),
            visualScore: visualScoreFor(entry, myName),
            customScores: customScoresFor(entry, myName)
          });
        }
        if (result.pending) setStatus('Оценка ждёт отправки в Firebase.');
        publishAppData('shared-rating-saved');
        return score;
      },
      isRateLater(id) {
        return rateLaterIdsFor(myName).includes(String(id || ''));
      },
      async toggleRateLater(id) {
        return toggleRateLaterEntry(String(id || ''));
      },
      isRerate(id) {
        return rerateIdsFor(myName).includes(String(id || ''));
      },
      async toggleRerate(id) {
        return toggleRerateEntry(String(id || ''));
      },
      async saveProfilePatch(patch) {
        if (!myName || !currentPersonalUid()) throw new Error('Для сохранения войди в личный аккаунт.');
        await saveDailyProfilePatch(patch && typeof patch === 'object' ? patch : {});
        publishAppData('profile-settings-saved');
        return dailyProfileFor(myName);
      },
      startRatingQueue(ids, options = {}) {
        if (!ensureNickname()) return false;
        const mode = String(options.mode || 'collection');
        const label = String(options.label || 'Очередь оценки');
        const context = options.context && typeof options.context === 'object' ? options.context : {};
        const rows = Array.from(new Set((ids || []).map(String))).map(id => entriesById.get(id)).filter(Boolean);
        if (!rows.length) {
          setStatus('В этой очереди не осталось неоценённых треков.', true);
          return false;
        }
        startPersistentRatingQueue(rows, mode, label, context);
        return true;
      },
      renderCatalogEditor(id) {
        if (!isCatalogAdmin()) return '';
        const entry = entriesById.get(String(id || ''));
        return entry ? renderEditCard(entry) : '';
      },
      async saveCatalogEditor(id, card) {
        return saveExternalTrackEditor(String(id || ''), card);
      },
      watchJournal(callback) {
        if (!window.OPED_DB?.watchCatalogJournal) {
          callback([]);
          return null;
        }
        return window.OPED_DB.watchCatalogJournal(callback);
      }
    };

    function markRemoteDataReady(name, detail = {}) {
      const state = remoteDataState[name];
      if (!state) return;
      const firstReady = !state.ready;
      state.ready = true;
      if (state.resolve) {
        state.resolve();
        state.resolve = null;
      }
      dispatchAppEvent('oped:data-ready', { source: name, firstReady, ...detail });
      if (name === 'openings') dispatchAppEvent('oped:catalog-ready', { firstReady, ...detail });
    }

    function createRemoteDataPromise(name) {
      const state = remoteDataState[name];
      if (!state) return Promise.resolve();
      if (state.ready) return Promise.resolve();
      if (!state.promise) {
        state.promise = new Promise(resolve => {
          state.resolve = resolve;
        });
      }
      return state.promise;
    }

    function resetRemoteDataSubscription(name) {
      const state = remoteDataState[name];
      if (!state) return;
      state.resolve?.();
      state.started = false;
      state.ready = false;
      state.promise = null;
      state.resolve = null;
    }

    function runWhenBrowserIsIdle(callback, timeout = 1200) {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => callback(), { timeout });
        return;
      }
      window.setTimeout(callback, Math.min(timeout, 250));
    }

    function progressiveMoreMarkup(scope, shown, total) {
      if (shown >= total) return '';
      return `<button type="button" class="oc-progressive-more" data-progressive-more="${scope}">Показано ${shown} из ${total} · загрузить ещё</button>`;
    }

    const progressiveAutoloadObservers = new WeakMap();

    function installProgressiveAutoload(container, scope, callback) {
      progressiveAutoloadObservers.get(container)?.disconnect();
      progressiveAutoloadObservers.delete(container);
      const button = container?.querySelector?.(`[data-progressive-more="${scope}"]`);
      if (!button) return;
      let observer = null;
      const activate = () => {
        observer?.disconnect();
        progressiveAutoloadObservers.delete(container);
        callback();
      };
      button.addEventListener('click', activate, { once: true });
      if (!('IntersectionObserver' in window)) return;
      observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        button.click();
      }, { rootMargin: '500px 0px' });
      progressiveAutoloadObservers.set(container, observer);
      observer.observe(button);
    }

    function waitForFirebaseDb() {
      if (window.OPED_DB) return Promise.resolve(window.OPED_DB);

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Не удалось подключиться. Проверьте интернет и попробуйте ещё раз.'));
        }, 10000);

        window.addEventListener('oped-db-ready', () => {
          clearTimeout(timer);
          resolve(window.OPED_DB);
        }, { once: true });
      });
    }

    async function getExtendedDb() {
      if (extendedDbCache) return extendedDbCache;
      const appMod = await import('https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js');
      const fsMod = await import('https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js');
      const authMod = await import('https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js');
      const firebaseConfig = {
        apiKey: "AIzaSyB-twjseziMOfViTBjXErqlXkSIorlAUXE",
        authDomain: "op-ed-orden-eed04.firebaseapp.com",
        projectId: "op-ed-orden-eed04",
        storageBucket: "op-ed-orden-eed04.firebasestorage.app",
        messagingSenderId: "821108008660",
        appId: "1:821108008660:web:bab171d225e5c8cde2fd41"
      };
      const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
      try {
        const auth = authMod.getAuth(app);
        if (typeof auth.authStateReady === 'function') await auth.authStateReady();
        if (!auth.currentUser) await authMod.signInAnonymously(auth);
      } catch (e) {
        console.warn('anonymous auth for event basket failed', e);
      }
      extendedDbCache = { db: getSiteFirestore(app, fsMod), ...fsMod };
      return extendedDbCache;
    }


    function makeDebounced(fn, delay = 250) {
      let timer = null;
      return function debounced(...args) {
        clearTimeout(timer);
        timer = setTimeout(() => fn.apply(this, args), delay);
      };
    }

    function clearDerivedCaches() {
      filteredCache = { key: '', value: null };
      sortedCache = { key: '', input: null, value: null };
      globalTopCache.clear();
    }

    function touchEntryCache(entry) {
      if (!entry) return entry;
      ['scores', 'songScores', 'visualScores', 'customScores', 'personalScores', 'comments'].forEach(key => {
        if (entry[key] && typeof entry[key] === 'object') {
          try { delete entry[key].__oc_stats; } catch (e) {}
        }
      });
      delete entry.__ocSearchText;
      entrySearchIndexes.delete(entry);
      searchRelevanceCache.delete(entry);
      return entry;
    }

    function rebuildFastIndexes({ catalogChanged = true } = {}) {
      entriesById = new Map(entries.map(e => [String(e.id), e]));
      dataVersion += 1;
      if (catalogChanged) {
        catalogVersion += 1;
        filterOptionsVersion = -1;
        categoryCacheVersion = -1;
        entrySearchIndexes = new WeakMap();
        searchRelevanceCache = new WeakMap();
      }
      profileUsersCache.key = '';
      clearDerivedCaches();
    }

    function markRatingDataChanged() {
      dataVersion += 1;
      profileUsersCache.key = '';
      clearDerivedCaches();
    }

    function markManualRanksChanged() {
      manualRanksVersion += 1;
      profileUsersCache.key = '';
      globalTopCache.clear();
      clearDerivedCaches();
    }

    function markAvatarsChanged() {
      avatarsVersion += 1;
      profileUsersCache.key = '';
    }

    function refreshVisiblePanels({ forceFilters = false } = {}) {
      if (forceFilters) populateFilterOptions(true);
      else syncFilterControls();
      populateProfileUsers();
      if (activeTab === 'chart') render();
      else if (activeTab === 'profile') renderProfile();
      else if (activeTab === 'top100') renderGlobalTop100();
      else if (activeTab === 'season') renderSeasonViews();
      else if (activeTab === 'tier') renderTierList();
      else if (activeTab === 'stats') renderStatsPage();
      else if (activeTab === 'discovery') publishAppData('visible-refresh');
      else if (activeTab.startsWith('entity-')) renderEntityAlbums();
    }

    function scheduleVisibleRefresh(options = {}) {
      uiRefreshNeedsFilterOptions = uiRefreshNeedsFilterOptions || Boolean(options.forceFilters);
      clearTimeout(uiRefreshTimer);
      uiRefreshTimer = setTimeout(() => {
        uiRefreshTimer = null;
        const forceFilters = uiRefreshNeedsFilterOptions;
        uiRefreshNeedsFilterOptions = false;
        refreshVisiblePanels({ forceFilters });
      }, 50);
    }


    function firestoreTimeKey(value) {
      if (!value) return '';
      if (typeof value.toMillis === 'function') return String(value.toMillis());
      if (typeof value.seconds === 'number') return `${value.seconds}:${value.nanoseconds || 0}`;
      if (value instanceof Date) return String(value.getTime());
      return String(value);
    }

    function currentPersonalUid() {
      return String(window.OPED_DB?.currentUserUid?.() || authenticatedUid || '');
    }

    function requirePersonalUid() {
      const uid = currentPersonalUid();
      if (!uid) throw new Error('Для сохранения нужен личный аккаунт.');
      return uid;
    }

    function openingsSnapshotKey(rows) {
      return (rows || []).map(row => `${row.id || ''}:${firestoreTimeKey(row.updatedAt || row.createdAt || '')}`).join('|');
    }

    async function saveOpeningExtras(openingId, extras) {
      if (!openingId || !extras) return;
      const ext = await getExtendedDb();
      const payload = { updatedAt: ext.serverTimestamp() };
      if (Object.prototype.hasOwnProperty.call(extras, 'franchises')) payload.franchises = cleanFranchiseList(extras.franchises);
      if (Object.prototype.hasOwnProperty.call(extras, 'alternativeTitles')) payload.alternativeTitles = cleanAliasList(extras.alternativeTitles);
      if (Object.prototype.hasOwnProperty.call(extras, 'isChinese')) payload.isChinese = Boolean(extras.isChinese);
      if (Object.prototype.hasOwnProperty.call(extras, 'isMovie')) payload.isMovie = Boolean(extras.isMovie);
      if (Object.prototype.hasOwnProperty.call(extras, 'isShortened')) payload.isShortened = Boolean(extras.isShortened);
      if (Object.prototype.hasOwnProperty.call(extras, 'sameSongGroupId')) payload.sameSongGroupId = String(extras.sameSongGroupId || '').trim();
      if (Object.prototype.hasOwnProperty.call(extras, 'sameSongTitle')) payload.sameSongTitle = String(extras.sameSongTitle || '').trim();
      if (Object.prototype.hasOwnProperty.call(extras, 'uncertainPerformer')) payload.uncertainPerformer = Boolean(extras.uncertainPerformer);
      if (Object.prototype.hasOwnProperty.call(extras, 'uncertainDirector')) payload.uncertainDirector = Boolean(extras.uncertainDirector);
      if (Object.prototype.hasOwnProperty.call(extras, 'uncertainImage')) payload.uncertainImage = Boolean(extras.uncertainImage);
      await ext.setDoc(ext.doc(ext.db, 'openings', String(openingId)), payload, { merge: true });
    }

    async function saveRatingExtras(openingId, nickname, extras) {
      if (!window.OPED_DB?.normalizeNickname) throw new Error('База оценок пока недоступна.');
      const safeName = window.OPED_DB.normalizeNickname(nickname);
      const safeOpeningId = String(openingId || '').trim();
      if (!safeName || !safeOpeningId) throw new Error('Не найден пользователь или трек.');
      const ownerUid = requirePersonalUid();
      const ext = await getExtendedDb();
      const payload = {
        openingId: safeOpeningId,
        nickname: String(nickname || '').trim(),
        nicknameKey: safeName,
        ownerUid,
        avatar: myAvatar,
        updatedAt: ext.serverTimestamp()
      };
      ['score', 'songScore', 'visualScore', 'personalScore'].forEach(key => {
        if (!Object.prototype.hasOwnProperty.call(extras, key)) return;
        const val = extras[key];
        payload[key] = (val === null || val === undefined || val === '') ? ext.deleteField() : Number(val);
      });
      const editsComment = Object.hasOwn(extras, 'comment');
      const comment = editsComment ? String(extras.comment || '').trim().slice(0, 1000) : '';
      if (editsComment) {
        payload.comment = comment ? comment : ext.deleteField();
        if (!comment) payload.commentCreatedAt = ext.deleteField();
      }
      if (Object.prototype.hasOwnProperty.call(extras, 'customScores')) {
        const customScores = normalizeCustomRatingScores(extras.customScores);
        payload.customScores = Object.keys(customScores).length ? customScores : ext.deleteField();
      }
      const ratingId = `${safeName}__${safeOpeningId}`;
      const ref = ext.doc(ext.db, 'ratings', ratingId);
      if (Number.isFinite(extras.score)) {
        // Metadata comes from ratings already loaded by the UI. Saving must
        // still work when Firestore's separate read quota is exhausted.
        let previous;
        try {
          previous = (await ext.getDocFromCache(ref)).data({ serverTimestamps: 'estimate' });
        } catch (_) {
          previous = firebaseRatings.find(row => row.id === ratingId);
        }
        previous ||= {};
        const hadComment = Boolean(String(previous.comment || '').trim());
        const hasComment = editsComment ? Boolean(comment) : hadComment;
        if (hasComment && (!hadComment || !previous.commentCreatedAt)) {
          payload.commentCreatedAt = (hadComment && (previous.updatedAt || previous.createdAt)) || ext.serverTimestamp();
        }
        const changedScore = ['score', 'songScore', 'visualScore'].some(key => Object.hasOwn(extras, key)
          && normalizeOptionalNumber(previous[key]) !== normalizeOptionalNumber(extras[key]));
        if (normalizeOptionalNumber(previous.score) !== null && (extras.rerating || changedScore)) payload.wasRerated = true;
      }
      if (currentPersonalUid() !== ownerUid) throw new Error('Аккаунт изменился. Открой карточку ещё раз.');
      const write = ext.setDoc(ref, payload, { merge: true });
      if (['score', 'songScore', 'visualScore'].some(key => Object.hasOwn(extras, key))) {
        window.OPED_DB?.mirrorRating?.(write, safeOpeningId, safeName);
      }
      window.OPED_DB?.invalidateVotes?.(openingId);
      const result = await awaitWriteConfirmation(write);
      if (result.pending) {
        void write.catch(error => {
          if (currentPersonalUid() === ownerUid) setStatus(ratingSaveErrorMessage(error), true);
        });
      }
      return result;
    }

    function ratingSaveErrorMessage(error) {
      if (error?.code === 'resource-exhausted') return 'Исчерпан лимит базы данных. Оценка пока не сохранена.';
      if (error?.code === 'permission-denied') return 'База не разрешила запись. Проверь вход в свой аккаунт.';
      if (['unavailable', 'deadline-exceeded'].includes(error?.code)) return 'База не подтвердила сохранение оценки. Попробуй позже.';
      return 'Не удалось сохранить оценку.';
    }

    async function persistCompleteRating(entry, values) {
      if (!entry || !myName) throw new Error('Не найден пользователь или трек.');
      const score = Number(values.score);
      if (!Number.isFinite(score)) throw new Error('Некорректная оценка.');
      const songScore = values.songScore === null || values.songScore === undefined ? null : Number(values.songScore);
      const visualScore = values.visualScore === null || values.visualScore === undefined ? null : Number(values.visualScore);
      const customScores = normalizeCustomRatingScores(values.customScores);
      const editsComment = Object.hasOwn(values, 'comment');
      const comment = editsComment ? String(values.comment || '').trim().slice(0, 1000) : '';
      const privateComment = Boolean(values.privateComment && comment);
      const owner = myName;
      const uid = requirePersonalUid();
      const publicComment = privateComment ? '' : comment;
      const extras = { score, songScore, visualScore, customScores, rerating: values.rerating === true };
      let save;
      if (editsComment) extras.comment = publicComment;
      if (privateComment) {
        const key = privateRatingCommentKey(entry.id, uid);
        const previous = localStorage.getItem(key);
        localStorage.setItem(key, comment);
        try {
          save = await saveRatingExtras(entry.id, owner, extras);
        } catch (error) {
          if (localStorage.getItem(key) === comment) {
            if (previous === null) localStorage.removeItem(key);
            else localStorage.setItem(key, previous);
          }
          throw error;
        }
      } else {
        save = await saveRatingExtras(entry.id, owner, extras);
        if (editsComment) removePrivateRatingComment(entry.id, uid);
      }
      const pending = Boolean(save?.pending);
      if (currentPersonalUid() !== uid) return { score, songScore, visualScore, customScores, pending };
      entry.scores = entry.scores || {};
      entry.songScores = entry.songScores || {};
      entry.visualScores = entry.visualScores || {};
      entry.customScores = entry.customScores || {};
      entry.comments = entry.comments || {};
      entry.ratingUpdatedAt = entry.ratingUpdatedAt || {};
      entry.scores[owner] = score;
      entry.ratingUpdatedAt[owner] = new Date();
      if (songScore === null || !Number.isFinite(songScore)) delete entry.songScores[owner]; else entry.songScores[owner] = songScore;
      if (visualScore === null || !Number.isFinite(visualScore)) delete entry.visualScores[owner]; else entry.visualScores[owner] = visualScore;
      if (Object.keys(customScores).length) entry.customScores[owner] = customScores; else delete entry.customScores[owner];
      if (editsComment) {
        if (publicComment) entry.comments[owner] = publicComment;
        else delete entry.comments[owner];
      }
      touchEntryCache(entry);
      markRatingDataChanged();
      void removeRateLaterEntry(entry.id).catch(error => console.warn('Could not clear the rate-later entry after saving', error));
      return { score, songScore, visualScore, customScores, pending };
    }

    async function deleteCurrentRating(openingId, nickname, forceMode) {
      const entry = entriesById.get(String(openingId));
      const name = String(nickname || '').trim();
      if (!entry || !name) return;
      const mode = forceMode || (isPersonalScale() ? 'personal' : 'public');
      try {
        if (mode === 'personal') {
          if (entry.personalScores) delete entry.personalScores[name];
          await saveRatingExtras(entry.id, name, { personalScore: null });
        } else {
          if (entry.scores) delete entry.scores[name];
          if (entry.songScores) delete entry.songScores[name];
          if (entry.visualScores) delete entry.visualScores[name];
          if (entry.comments) delete entry.comments[name];
          if (entry.ratingUpdatedAt) delete entry.ratingUpdatedAt[name];
          if (window.OPED_DB && typeof window.OPED_DB.deleteRating === 'function') {
            await window.OPED_DB.deleteRating(entry.id, name, ['score', 'songScore', 'visualScore', 'comment', 'commentCreatedAt', 'wasRerated']);
          } else {
            await saveRatingExtras(entry.id, name, { score: null, songScore: null, visualScore: null, comment: null });
          }
          if (manualSameUser(name, myName)) removePrivateRatingComment(entry.id, currentPersonalUid());
        }
        if (manualSameUser(name, myName)) await removeRerateEntry(entry.id);
        touchEntryCache(entry);
        markRatingDataChanged();
        render();
        renderSeasonViews();
        if (activeTab === 'profile') renderProfile();
        if (activeTab === 'tier') renderTierList();
        if (activeTab === 'stats') renderStatsPage();
      if (activeTab === 'top100') renderGlobalTop100();
      if (activeTab.startsWith('entity-')) renderEntityAlbums();
        setStatus(mode === 'personal' ? 'Отметка удалена ✓' : 'Оценка удалена ✓');
      } catch (err) {
        console.error(err);
        setStatus('Не удалось удалить оценку.', true);
      }
    }

    function profileNameMatchesTarget(name, target, targetSafe, targetKeys) {
      const raw = String(name || '').trim();
      if (!raw) return false;
      const lower = raw.toLowerCase();
      if (targetKeys && (targetKeys.has(raw) || targetKeys.has(lower))) return true;
      if (lower === String(target || '').trim().toLowerCase()) return true;
      return manualUserSafeKey(raw) === targetSafe;
    }

    function deleteMatchingKeysFromMap(map, target, targetSafe, targetKeys) {
      if (!map) return;
      Object.keys(map).forEach(key => {
        if (profileNameMatchesTarget(key, target, targetSafe, targetKeys)) delete map[key];
      });
    }

    async function deleteProfileFully(targetUser) {
      if (!isCatalogAdmin()) throw new Error('Удаление доступно в админ-панели.');
      const target = String(targetUser || '').trim();
      if (!target) { setStatus('Выбери профиль для удаления.', true); return; }
      if (!window.confirm(`Удалить профиль «${target}» полностью? Удалятся оценки, ручной топ-100, тир-листы и аватар. Это действие нельзя отменить.`)) return;
      const targetSafe = manualUserSafeKey(target);
      const targetKeys = new Set(manualCandidateKeys(target).flatMap(v => [String(v), String(v).toLowerCase()]));
      targetKeys.add(target);
      targetKeys.add(target.toLowerCase());
      targetKeys.add(targetSafe);

      entries.forEach(entry => {
        deleteMatchingKeysFromMap(entry.scores, target, targetSafe, targetKeys);
        deleteMatchingKeysFromMap(entry.songScores, target, targetSafe, targetKeys);
        deleteMatchingKeysFromMap(entry.visualScores, target, targetSafe, targetKeys);
        deleteMatchingKeysFromMap(entry.personalScores, target, targetSafe, targetKeys);
        touchEntryCache(entry);
      });
      deleteMatchingKeysFromMap(avatarsMap, target, targetSafe, targetKeys);
      Object.keys(manualRanks || {}).forEach(key => {
        const row = manualRanks[key] || {};
        if (profileNameMatchesTarget(key, target, targetSafe, targetKeys) ||
            profileNameMatchesTarget(row.nickname, target, targetSafe, targetKeys) ||
            profileNameMatchesTarget(row.nicknameKey, target, targetSafe, targetKeys)) {
          delete manualRanks[key];
        }
      });
      [tierOrders, tierLabels, tierPlacements].forEach(map => {
        Object.keys(map || {}).forEach(key => {
          const owner = String(key).split('|')[0] || '';
          if (profileNameMatchesTarget(owner, target, targetSafe, targetKeys)) delete map[key];
        });
      });

      persistManualRanksCache();
      try { window.storage && window.storage.set(AVATARS_MAP_KEY, JSON.stringify(avatarsMap), true); } catch (e) {}
      markRatingDataChanged();
      markManualRanksChanged();
      markAvatarsChanged();
      profileUsersCache = { key: '', names: [] };

      const errors = [];
      try {
        const ext = await getExtendedDb();
        const collectionsToScan = ['ratings', 'manualRanks', 'userProfiles', 'tierOrders', 'tierLabels', 'tierPlacements'];
        const deletes = [];
        for (const collectionName of collectionsToScan) {
          const snapshot = await ext.getDocs(ext.collection(ext.db, collectionName));
          snapshot.docs.forEach(d => {
            const row = { id: d.id, ...d.data() };
            const shouldDelete =
              profileNameMatchesTarget(row.nickname, target, targetSafe, targetKeys) ||
              profileNameMatchesTarget(row.displayName, target, targetSafe, targetKeys) ||
              profileNameMatchesTarget(row.name, target, targetSafe, targetKeys) ||
              profileNameMatchesTarget(row.nicknameKey, target, targetSafe, targetKeys) ||
              profileNameMatchesTarget(row.id, target, targetSafe, targetKeys) ||
              String(row.id || '').startsWith(`${targetSafe}__`);
            if (shouldDelete) deletes.push(ext.deleteDoc(ext.doc(ext.db, collectionName, d.id)));
          });
        }
        await Promise.allSettled(deletes).then(results => {
          results.filter(r => r.status === 'rejected').forEach(r => { console.error('Profile delete failed', r.reason); errors.push(r.reason); });
        });
        // Hard deletion has no updatedAt delta. Invalidate all previous score baselines.
        const reset = ext.writeBatch(ext.db);
        reset.set(ext.doc(ext.db, 'meta', 'publicScoresV1'), {
          version: 0, invalidatedAt: ext.serverTimestamp()
        });
        reset.set(ext.doc(ext.db, 'meta', 'catalogRemovals'), {
          ratingsResetAt: ext.serverTimestamp()
        }, { merge: true });
        await reset.commit();
      } catch (e) {
        console.error('Could not delete profile from Firebase', e);
        errors.push(e);
      }

      populateProfileUsers(true);
      if (profileUserSelect && profileUserSelect.value === target) profileUserSelect.value = '';
      render();
      renderSeasonViews();
      renderProfile();
      if (activeTab === 'tier') renderTierList();
      if (activeTab === 'top100') renderGlobalTop100();
      if (errors.length) throw new Error('Не все данные профиля удалось удалить.');
      setStatus(`Профиль «${target}» удалён полностью ✓`);
      return true;
    }

    function safeDocPart(value) {
      return String(value || '').trim().toLowerCase().replace(/[^a-zа-яё0-9_-]+/gi, '_').slice(0, 80);
    }

    function tierModeKey() {
      return isPersonalScale() ? 'five' : 'public';
    }

    function tierModeValue(mode) {
      return mode || tierModeKey();
    }

    function tierOrderDocId(user, type, year, season, score, mode) {
      const scoreKey = String(score).replace('.', '_');
      return `${tierContextDocId(user, type, year, season, mode)}__${scoreKey}`;
    }

    function tierContextDocId(user, type, year, season, mode) {
      const safeName = window.OPED_DB && typeof window.OPED_DB.normalizeNickname === 'function'
        ? window.OPED_DB.normalizeNickname(user)
        : safeDocPart(user);
      return `${safeName}__${tierModeValue(mode)}__${type}__${year}__${season}`;
    }

    function tierLabelDocId(user, type, year, season, score, mode) {
      const scoreKey = String(score).replace('.', '_');
      return `${tierContextDocId(user, type, year, season, mode)}__${scoreKey}`;
    }

    function tierOrderKey(user, type, year, season, score, mode) {
      return `${user || ''}|${tierModeValue(mode)}|${type}|${year}|${season}|${score}`;
    }

    let tierOwner = '';
    let tierGeneration = 0;
    async function startTierOrderWatcher() {
      const state = remoteDataState.tier;
      const name = myName;
      const uid = currentPersonalUid();
      const owner = JSON.stringify([name, uid]);
      if (state.started && tierOwner === owner) return createRemoteDataPromise('tier');
      stopTierOrderWatcher();
      tierOwner = owner;
      const generation = ++tierGeneration;
      state.started = true;
      const readyPromise = createRemoteDataPromise('tier');
      try {
        const ext = await getExtendedDb();
        if (generation !== tierGeneration) return;
        const constraints = [];
        if (uid) constraints.push(ext.where('ownerUid', '==', uid));
        if (name) constraints.push(ext.where('nicknameKey', '==', manualUserSafeKey(name)), ext.where('nickname', '==', name));
        if (!constraints.length) { markRemoteDataReady('tier'); return; }
        const filter = constraints.length === 1 ? constraints[0] : ext.or(...constraints);
        const own = collection => ext.query(ext.collection(ext.db, collection), filter);
        const unsubs = [];
        const readyParts = new Set();
        const markPartReady = name => {
          readyParts.add(name);
          if (generation === tierGeneration && readyParts.size === 3) markRemoteDataReady('tier');
        };

        unsubs.push(ext.onSnapshot(own('tierOrders'), snapshot => {
          if (generation !== tierGeneration) return;
          const next = {};
          snapshot.docs.forEach(d => {
            const row = { id: d.id, ...d.data() };
            next[tierOrderKey(row.nickname, row.type, row.year, row.season, row.score, row.mode || 'public')] = Array.isArray(row.order) ? row.order.map(String) : [];
          });
          tierOrders = next;
          if (activeTab === 'tier') renderTierList();
          markPartReady('orders');
        }, err => {
          console.error('tierOrders watch error', err);
          markPartReady('orders');
        }));

        unsubs.push(ext.onSnapshot(own('tierLabels'), snapshot => {
          if (generation !== tierGeneration) return;
          const next = {};
          snapshot.docs.forEach(d => {
            const row = { id: d.id, ...d.data() };
            const val = String(row.label || '').trim();
            if (!val) return;
            next[tierLabelKey(row.nickname, row.type, row.year, row.season, row.score, row.mode || 'public')] = val;
          });
          tierLabels = next;
          if (activeTab === 'tier') renderTierList();
          markPartReady('labels');
        }, err => {
          console.error('tierLabels watch error', err);
          markPartReady('labels');
        }));

        unsubs.push(ext.onSnapshot(own('tierPlacements'), snapshot => {
          if (generation !== tierGeneration) return;
          const next = {};
          snapshot.docs.forEach(d => {
            const row = { id: d.id, ...d.data() };
            const placements = row.placements && typeof row.placements === 'object' ? row.placements : {};
            next[tierContextKey(row.nickname, row.type, row.year, row.season, row.mode || 'public')] = placements;
          });
          tierPlacements = next;
          if (activeTab === 'tier') renderTierList();
          markPartReady('placements');
        }, err => {
          console.error('tierPlacements watch error', err);
          markPartReady('placements');
        }));

        firebaseUnsubTierOrders = () => unsubs.forEach(unsub => { if (typeof unsub === 'function') unsub(); });
      } catch (e) {
        if (generation !== tierGeneration) return;
        console.error('Could not watch tier data', e);
        markRemoteDataReady('tier', { error: true });
      }
      return readyPromise;
    }

    function stopTierOrderWatcher() {
      ++tierGeneration;
      tierOwner = '';
      tierOrders = {}; tierLabels = {}; tierPlacements = {};
      if (firebaseUnsubTierOrders) firebaseUnsubTierOrders();
      firebaseUnsubTierOrders = null;
      resetRemoteDataSubscription('tier');
    }

    async function saveTierOrder(user, type, year, season, score, order) {
      const ext = await getExtendedDb();
      const mode = tierModeKey();
      const id = tierOrderDocId(user, type, year, season, score, mode);
      tierOrders[tierOrderKey(user, type, year, season, score, mode)] = order.slice().map(String);
      await ext.setDoc(ext.doc(ext.db, 'tierOrders', id), {
        nickname: user,
        nicknameKey: manualUserSafeKey(user),
        ownerUid: requirePersonalUid(),
        type,
        year: Number(year),
        season,
        score: Number(score),
        mode,
        order: order.map(String),
        updatedAt: ext.serverTimestamp()
      }, { merge: true });
    }

    async function loadTierOrders() {
      // Тир-лист загружается через Firestore watcher в startTierOrderWatcher().
    }


    function tierContextKey(user, type, year, season, mode) {
      return `${user || ''}|${tierModeValue(mode)}|${type}|${year}|${season}`;
    }

    function tierLabelKey(user, type, year, season, score, mode) {
      return `${tierContextKey(user, type, year, season, mode)}|${score}`;
    }

    async function loadTierLabels() {
      // Названия тиров загружаются через Firestore watcher в startTierOrderWatcher().
    }

    async function saveTierLabel(user, type, year, season, score, label) {
      const ext = await getExtendedDb();
      const mode = tierModeKey();
      const key = tierLabelKey(user, type, year, season, score, mode);
      const val = String(label || '').trim();
      if (val) tierLabels[key] = val;
      else delete tierLabels[key];
      const id = tierLabelDocId(user, type, year, season, score, mode);
      const payload = {
        nickname: user,
        nicknameKey: manualUserSafeKey(user),
        ownerUid: requirePersonalUid(),
        type,
        year: Number(year),
        season,
        score: Number(score),
        mode,
        updatedAt: ext.serverTimestamp()
      };
      if (val) payload.label = val;
      else payload.label = ext.deleteField();
      await ext.setDoc(ext.doc(ext.db, 'tierLabels', id), payload, { merge: true });
    }

    function tierDefaultLabel(score) {
      return isPersonalScale() ? formatFiveScore(score) : formatScore(score);
    }

    function tierLabelFor(user, type, year, season, score) {
      const keys = manualCandidateKeys(user);
      for (const candidate of keys) {
        const val = tierLabels[tierLabelKey(candidate, type, year, season, score)];
        if (val) return val;
      }
      return tierLabels[tierLabelKey(user, type, year, season, score)] || tierDefaultLabel(score);
    }

    async function loadTierPlacements() {
      // Переносы между допустимыми тирами загружаются через Firestore watcher в startTierOrderWatcher().
    }

    async function saveTierPlacements(user, type, year, season) {
      try {
        const ext = await getExtendedDb();
        const mode = tierModeKey();
        const ctx = tierContextKey(user, type, year, season, mode);
        const placements = tierPlacements[ctx] || {};
        await ext.setDoc(ext.doc(ext.db, 'tierPlacements', tierContextDocId(user, type, year, season, mode)), {
          nickname: user,
          nicknameKey: manualUserSafeKey(user),
          ownerUid: requirePersonalUid(),
          type,
          year: Number(year),
          season,
          mode,
          placements,
          updatedAt: ext.serverTimestamp()
        }, { merge: true });
      } catch (e) {
        console.error('Could not save tier placements to Firebase', e);
        throw e;
      }
    }

    function aggregateScoreMap(row, prefix = '') {
      const scores = {};
      const capitalized = prefix ? prefix[0].toUpperCase() + prefix.slice(1) : '';
      const countKey = prefix ? `${prefix}RatingCount` : 'ratingCount';
      const sumKey = prefix ? `${prefix}RatingSum` : 'ratingSum';
      const averageKey = prefix ? `${prefix}RatingAverage` : 'ratingAverage';
      const count = Number(row?.[countKey]);
      const average = Number(row?.[averageKey]);
      const rawSum = Number(row?.[sumKey]);
      const sum = Number.isFinite(rawSum) ? rawSum : (Number.isFinite(count) && Number.isFinite(average) ? count * average : 0);
      const aggregateReady = Number(row?.ratingAggregateVersion) >= 1;
      if (aggregateReady && Number.isFinite(count) && count >= 0 && Number.isFinite(sum)) {
        Object.defineProperty(scores, '__oc_aggregate_stats', {
          value: { keyCount: 0, count, avgAny: count ? sum / count : null, sum, aggregate: true, prefix: capitalized },
          configurable: true,
          enumerable: false
        });
      }
      const adminCount = Number(row?.[prefix ? `${prefix}AdminRatingCount` : 'adminRatingCount']);
      const adminAverage = Number(row?.[prefix ? `${prefix}AdminRatingAverage` : 'adminRatingAverage']);
      const adminRawSum = Number(row?.[prefix ? `${prefix}AdminRatingSum` : 'adminRatingSum']);
      const adminSum = Number.isFinite(adminRawSum)
        ? adminRawSum
        : (Number.isFinite(adminCount) && Number.isFinite(adminAverage) ? adminCount * adminAverage : 0);
      if (aggregateReady && Number.isFinite(adminCount) && adminCount >= 0 && Number.isFinite(adminSum)) {
        Object.defineProperty(scores, '__oc_admin_aggregate_stats', {
          value: { count: adminCount, avgAny: adminCount ? adminSum / adminCount : null, sum: adminSum, aggregate: true },
          configurable: true,
          enumerable: false
        });
      }
      if (aggregateReady && firebaseRatingsScope !== 'all') {
        Object.defineProperty(scores, '__oc_prefer_aggregate', { value: true, configurable: true, enumerable: false });
      }
      return scores;
    }

    function normalizeEntryFromFirebase(row) {
      return {
        id: row.id,
        title: row.title || '',
        animeRefs: row.animeRefs, skipAnimeMatch: row.skipAnimeMatch,
        quizDifficulty: row.quizDifficulty,
        alternativeTitles: cleanAliasList(row.alternativeTitles || row.altTitles || row.aliases || row.alternativeNames || row.altNames || []),
        type: row.type === 'ED' ? 'ED' : 'OP',
        year: row.year === null || row.year === undefined || row.year === '' ? null : Number(row.year),
        season: row.season || '',
        releaseDate: /^\d{4}-\d{2}-\d{2}$/.test(row.releaseDate) ? row.releaseDate : '',
        studios: row.studios || (row.studio ? [row.studio] : []),
        directors: row.directors || [],
        performers: row.performers || [],
        franchises: cleanFranchiseList(row.franchises || row.franchise || []),
        image: row.image || '',
        fallbackImage: row.fallbackImage || row.imageFallback || '',
        coverPositionY: normalizeCoverPosition(row.coverPositionY),
        uncertainPerformer: Boolean(row.uncertainPerformer),
        uncertainDirector: Boolean(row.uncertainDirector),
        uncertainImage: Boolean(row.uncertainImage),
        coverHasCredits: row.coverHasCredits === true,
        sameSongGroupId: String(row.sameSongGroupId || row.songGroupId || '').trim(),
        songTitleAuto: row.songTitleAuto === true,
        songTitle: String(row.songTitle || '').trim(),
        sameSongTitle: String(row.sameSongTitle || row.songGroupTitle || '').trim(),
        link: row.link || '',
        notes: row.notes || '',
        isChinese: Boolean(row.isChinese || row.chinese || row.isChina || row.chineseOpening),
        isMovie: Boolean(row.isMovie || row.movie || row.isFilm || row.filmOpening),
        isShortened: Boolean(row.isShortened || row.shortened || row.isShort || row.short || row.shortOpening || row.shortenedOpening),
        createdAt: row.createdAt || null,
        updatedAt: row.updatedAt || null,
        ratingAggregateVersion: Number(row.ratingAggregateVersion || 0),
        scores: aggregateScoreMap(row),
        songScores: aggregateScoreMap(row, 'song'),
        visualScores: aggregateScoreMap(row, 'visual'),
        customScores: {},
        comments: {},
        personalScores: {},
        ratingUpdatedAt: {}
      };
    }

    function mergeOpeningRatings(byId, onRating) {
      firebaseRatings.forEach(r => {
        const openingId = String(r.openingId || '');
        const entry = byId.get(openingId);
        const nickname = String(r.nickname || '').trim();
        const score = normalizeOptionalNumber(r.score);
        const songScore = normalizeOptionalNumber(r.songScore);
        const visualScore = normalizeOptionalNumber(r.visualScore);
        const personalScore = normalizeOptionalNumber(r.personalScore);
        const customScores = normalizeCustomRatingScores(r.customScores);
        const comment = String(r.comment || '').trim();

        if (!entry || !nickname) return;
        onRating?.(r, nickname);
        entry.ratingUpdatedAt = entry.ratingUpdatedAt || {};
        entry.ratingUpdatedAt[nickname] = r.updatedAt || r.createdAt || null;
        if (Number.isFinite(personalScore)) {
          entry.personalScores = entry.personalScores || {};
          entry.personalScores[nickname] = personalScore;
        }
        if (comment) {
          entry.comments = entry.comments || {};
          entry.comments[nickname] = comment;
        }
        if (Object.keys(customScores).length) {
          entry.customScores = entry.customScores || {};
          entry.customScores[nickname] = customScores;
        }
        if (Number.isFinite(score)) {
          entry.scores = entry.scores || {};
          entry.scores[nickname] = score;
          if (Number.isFinite(songScore)) {
            entry.songScores = entry.songScores || {};
            entry.songScores[nickname] = songScore;
          }
          if (Number.isFinite(visualScore)) {
            entry.visualScores = entry.visualScores || {};
            entry.visualScores[nickname] = visualScore;
          }
        } else {
          if (Number.isFinite(songScore)) {
            entry.songScores = entry.songScores || {};
            entry.songScores[nickname] = songScore;
          }
          if (Number.isFinite(visualScore)) {
            entry.visualScores = entry.visualScores || {};
            entry.visualScores[nickname] = visualScore;
          }
        }
      });
    }

    function rebuildEntriesFromFirebase() {
      const next = firebaseOpenings.map(normalizeEntryFromFirebase);
      const byId = new Map(next.map(e => [String(e.id), e]));
      const profileAvatarNames = new Set(
        (firebaseUserProfiles || [])
          .filter(row => String(row.avatar || '').trim())
          .flatMap(row => [
            String(row.nickname || row.displayName || row.name || row.id || '').trim(),
            String(row.nicknameKey || '').trim()
          ])
          .filter(Boolean)
          .map(normalizedAccountName)
      );
      let avatarChanged = false;

      mergeOpeningRatings(byId, (r, nickname) => {
        if (r.avatar) {
          const av = String(r.avatar).trim();
          const hasCanonicalAvatar = profileAvatarNames.has(normalizedAccountName(nickname));
          if (av && !hasCanonicalAvatar && !avatarsMap[nickname]) {
            avatarsMap[nickname] = av;
            avatarChanged = true;
          }
        }
      });

      const snapshotKey = openingsSnapshotKey(firebaseOpenings);
      const catalogChanged = snapshotKey !== lastOpeningsSnapshotKey;
      lastOpeningsSnapshotKey = snapshotKey;
      entries = next;
      rebuildFastIndexes({ catalogChanged });
      publishAppData(catalogChanged ? 'catalog-updated' : 'ratings-updated');
      if (avatarChanged) markAvatarsChanged();
      if (activeTab === 'chart' && !catalogChanged && Date.now() < suppressChartRatingRefreshUntil) {
        updateAccountDashboard();
      } else {
        scheduleVisibleRefresh({ forceFilters: catalogChanged });
      }
    }

    function rowHasManualTopData(row) {
      return !!(row && (
        Array.isArray(row.OP) || Array.isArray(row.ED) ||
        Array.isArray(row.op) || Array.isArray(row.ed) ||
        Array.isArray(row.manualOP) || Array.isArray(row.manualED) ||
        Array.isArray(row.excludedOP) || Array.isArray(row.excludedED) ||
        Array.isArray(row.candidatesOP) || Array.isArray(row.candidatesED) ||
        Array.isArray(row.pinsOP) || Array.isArray(row.pinsED)
      ));
    }

    function manualRankRowIdentity(row) {
      if (!row) return { display: '', safeKey: '' };
      const nickname = String(row.nickname || row.displayName || row.name || '').trim();
      const rawId = String(row.id || '').trim();
      const nicknameKeyRaw = String(row.nicknameKey || '').trim();
      const displayName = nickname || (rawId && rawId.indexOf('__') === -1 ? rawId : '');
      const safeKey = nicknameKeyRaw || (displayName ? manualUserSafeKey(displayName) : rawId);
      return { display: displayName || safeKey, safeKey };
    }

    function isCurrentManualRankRow(row) {
      if (!myName || !row) return false;
      const identity = manualRankRowIdentity(row);
      const raw = String(myName || '').trim();
      const safe = manualUserSafeKey(raw);
      const candidates = [identity.display, identity.safeKey, row.nickname, row.displayName, row.name, row.id]
        .map(v => String(v || '').trim())
        .filter(Boolean);
      return candidates.some(v => v.toLowerCase() === raw.toLowerCase() || manualUserSafeKey(v) === safe);
    }

    function shouldKeepLocalManualDraft(row) {
      return !!(manualDirty && manualEditMode && isCurrentManualRankRow(row));
    }

    function mergeManualRankRowInto(target, row) {
      if (!row || !rowHasManualTopData(row)) return;
      if (shouldKeepLocalManualDraft(row)) return;
      const identity = manualRankRowIdentity(row);
      const display = identity.display;
      const safeKey = identity.safeKey;
      if (!display && !safeKey) return;
      const provenanceKey = String(safeKey || manualUserSafeKey(display)).trim().toLowerCase();
      const manualCreated = row.manualCreated === true || CONFIRMED_LEGACY_MANUAL_TOP_KEYS.has(provenanceKey);
      const hasOP = Array.isArray(row.OP) || Array.isArray(row.manualOP) || Array.isArray(row.op);
      const hasED = Array.isArray(row.ED) || Array.isArray(row.manualED) || Array.isArray(row.ed);
      const hasExcludedOP = Array.isArray(row.excludedOP);
      const hasExcludedED = Array.isArray(row.excludedED);
      const op = Array.isArray(row.OP) ? row.OP.map(String) : (Array.isArray(row.manualOP) ? row.manualOP.map(String) : (Array.isArray(row.op) ? row.op.map(String) : []));
      const ed = Array.isArray(row.ED) ? row.ED.map(String) : (Array.isArray(row.manualED) ? row.manualED.map(String) : (Array.isArray(row.ed) ? row.ed.map(String) : []));
      const excludedOP = hasExcludedOP ? row.excludedOP.map(String) : [];
      const excludedED = hasExcludedED ? row.excludedED.map(String) : [];
      const candidatesOP = Array.isArray(row.candidatesOP) ? row.candidatesOP.map(String) : null;
      const candidatesED = Array.isArray(row.candidatesED) ? row.candidatesED.map(String) : null;
      const pinsOP = Array.isArray(row.pinsOP) ? sanitizeTopPins(row.pinsOP) : null;
      const pinsED = Array.isArray(row.pinsED) ? sanitizeTopPins(row.pinsED) : null;
      const prev = { ...(target[display] || {}), ...(safeKey ? (target[safeKey] || {}) : {}) };
      const profileRow = {
        ...prev,
        nickname: display,
        manualCreated,
        nicknameKey: safeKey || manualUserSafeKey(display)
      };
      if (!manualCreated) profileRow.OP = [];
      else if (hasOP) profileRow.OP = op.slice(0, 100);
      else if (!Array.isArray(profileRow.OP)) profileRow.OP = [];
      if (!manualCreated) profileRow.ED = [];
      else if (hasED) profileRow.ED = ed.slice(0, 100);
      else if (!Array.isArray(profileRow.ED)) profileRow.ED = [];
      if (hasExcludedOP) profileRow.excludedOP = Array.from(new Set(excludedOP));
      else if (!Array.isArray(profileRow.excludedOP)) profileRow.excludedOP = [];
      if (hasExcludedED) profileRow.excludedED = Array.from(new Set(excludedED));
      else if (!Array.isArray(profileRow.excludedED)) profileRow.excludedED = [];
      if (candidatesOP) profileRow.candidatesOP = Array.from(new Set(candidatesOP));
      if (candidatesED) profileRow.candidatesED = Array.from(new Set(candidatesED));
      if (pinsOP) profileRow.pinsOP = pinsOP;
      if (pinsED) profileRow.pinsED = pinsED;
      target[display] = profileRow;
      if (profileRow.nicknameKey && profileRow.nicknameKey !== display) target[profileRow.nicknameKey] = profileRow;
    }

    function persistManualRanksCache() {
      try { window.storage && window.storage.set(MANUAL_RANKS_KEY, JSON.stringify(manualRanks), true); } catch (e) {}
    }

    function refreshAfterManualRankCacheChange() {
      markManualRanksChanged();
      scheduleVisibleRefresh();
    }

    function rebuildManualRanksFromFirebase() {
      if (!Array.isArray(firebaseManualRanks)) return;
      const next = activeTab === 'profile' ? { ...manualRanks } : {};
      if (activeTab === 'profile') openedProfileUsers().forEach(name => {
        Object.keys(next).forEach(key => { if (manualSameUser(key, name) || manualSameUser(next[key]?.nickname, name)) delete next[key]; });
      });
      firebaseManualRanks.forEach(row => mergeManualRankRowInto(next, row));
      manualRanks = next;
      persistManualRanksCache();
      refreshAfterManualRankCacheChange();
      publishAppData('manual-ranks-updated');
      refreshScopedProfileCatalog();
    }

    function rebuildManualRanksFromRatingDocs() {
      if (!Array.isArray(firebaseRatings)) return;
      const next = { ...manualRanks };
      firebaseRatings.forEach(row => {
        const openingId = String(row.openingId || '').trim();
        if (openingId === '__manualRanks' || rowHasManualTopData(row)) {
          mergeManualRankRowInto(next, row);
        }
      });
      manualRanks = next;
      persistManualRanksCache();
      refreshAfterManualRankCacheChange();
      publishAppData('manual-ranks-updated');
      refreshScopedProfileCatalog();
    }

    function rebuildUserProfilesFromFirebase() {
      const next = { ...avatarsMap };
      (firebaseUserProfiles || []).forEach(row => {
        const nickname = String(row.nickname || row.displayName || row.name || row.id || '').trim();
        const avatar = String(row.avatar || '').trim();
        if (nickname && avatar) next[nickname] = avatar;
      });
      avatarsMap = next;
      const currentProfile = accountProfile(myName);
      const currentAvatar = String(currentProfile?.avatar || '').trim();
      if (currentAvatar && String(currentProfile?.authUid || '') === String(authenticatedUid || '')) {
        myAvatar = currentAvatar;
        avatarBtn.textContent = currentAvatar;
        try { window.storage && window.storage.set(AVATAR_KEY, currentAvatar, false); }
        catch (e) { console.error('Could not cache watched profile avatar', e); }
      }
      markAvatarsChanged();
      try { window.storage && window.storage.set(AVATARS_MAP_KEY, JSON.stringify(avatarsMap), true); } catch (e) {}
      scheduleVisibleRefresh();
      refreshDailyUi();
      publishAppData('user-profiles-updated');
    }

    function setStatus(msg, isError) {
      statusEl.textContent = msg;
      statusEl.style.color = isError ? '#FF2E63' : '#8B8698';
      if (msg) setTimeout(() => { if (statusEl.textContent === msg) statusEl.textContent = ''; }, 3000);
    }

    function normalizedAccountName(name) {
      return String(name || '').trim().toLowerCase().replace(/[^a-zа-яё0-9_-]+/gi, '_').slice(0, 60);
    }

    function isAdminNickname(name = myName) {
      return ADMIN_NICKNAMES.has(normalizedAccountName(name));
    }

    function isAdminUid(uid = authenticatedUid) {
      return ADMIN_UIDS.has(String(uid || ''));
    }

    function isAdmin() {
      return accessLevel === 'admin' && isAdminUid();
    }

    function isCatalogAdmin() {
      return isAdmin() && CATALOG_ADMIN_WORKSPACE;
    }

    function updateAccessUi() {
      if (!isCatalogAdmin()) document.querySelectorAll('ab-video-status').forEach(el => el.remove());
      document.querySelectorAll('.oc-admin-only').forEach(el => el.classList.toggle('oc-locked', !isAdmin()));
      document.querySelectorAll('.oc-catalog-admin-only').forEach(el => el.classList.toggle('oc-locked', !isCatalogAdmin()));
      if (accessBadge) {
        accessBadge.textContent = isAdmin() ? 'админ' : (accessLevel ? 'вход' : 'гость');
        accessBadge.classList.toggle('admin', isAdmin());
      }
      updateAccountDashboard();
      publishAppData('account-updated');
    }

    function welcomeStorageKey() {
      return `${WELCOME_ACK_KEY}:${normalizedAccountName(myName)}`;
    }

    function updateAccountDashboard() {
      if (activeTab === 'chart') renderHomeResume();
      const signedIn = Boolean(accessLevel && authenticatedUid && myName);
      if (accountWelcome) {
        const acknowledged = signedIn && (localStorage.getItem(welcomeStorageKey()) === '1' || accountProfile(myName)?.welcomeAcknowledged === true);
        accountWelcome.classList.toggle('hidden', !signedIn || acknowledged);
      }
      if (catalogProgress) catalogProgress.classList.toggle('hidden', !signedIn);
      if (!signedIn || !entries.length) return;
      const visibleEntries = entries.filter(entry => entryPassesHiddenFlags(entry, filters.hideChinese, filters.hideMovie, filters.hideShortened));
      const rated = visibleEntries.filter(entry => scoreFor(entry, myName) !== null);
      const ratedOp = rated.filter(entry => entry.type === 'OP').length;
      const ratedEd = rated.filter(entry => entry.type === 'ED').length;
      const percent = visibleEntries.length ? Math.round(rated.length * 100 / visibleEntries.length) : 0;
      $('#oc-catalog-progress-title').textContent = `Оценено ${rated.length} из ${visibleEntries.length} · ${percent}%`;
      $('#oc-catalog-progress-detail').textContent = `OP ${ratedOp} · ED ${ratedEd} · осталось ${Math.max(0, visibleEntries.length - rated.length)}`;
      $('#oc-catalog-progress-fill').style.width = `${percent}%`;
    }

    function showAuthModal(message) {
      if (!authModal) return;
      authError.textContent = message || '';
      if (authPassInput) authPassInput.disabled = false;
      authModal.classList.remove('hidden');
      setTimeout(() => authIdentifierInput && authIdentifierInput.focus(), 0);
    }

    function hideAuthModal() {
      if (authModal) authModal.classList.add('hidden');
      if (authError) authError.textContent = '';
      if (authPassInput) {
        authPassInput.value = '';
        authPassInput.disabled = true;
      }
    }

    function showRegistrationModal() {
      hideAuthModal();
      if (registerError) registerError.textContent = '';
      if (registerNameInput && !registerNameInput.value) registerNameInput.value = '';
      if (registerPassInput) registerPassInput.disabled = false;
      if (registerPassConfirmInput) registerPassConfirmInput.disabled = false;
      registerModal?.classList.remove('hidden');
      setTimeout(() => registerNameInput?.focus(), 0);
    }

    function hideRegistrationModal() {
      registerModal?.classList.add('hidden');
      if (registerError) registerError.textContent = '';
      if (registerPassInput) {
        registerPassInput.value = '';
        registerPassInput.disabled = true;
      }
      if (registerPassConfirmInput) {
        registerPassConfirmInput.value = '';
        registerPassConfirmInput.disabled = true;
      }
    }

    function requireAccount(message = 'Войди в аккаунт, чтобы открыть этот раздел.') {
      if (accessLevel) return true;
      showAuthModal(message);
      return false;
    }

    async function applyPersonalAccountSession(result, remember = true) {
      const profile = result?.profile;
      const nickname = String(profile?.nickname || profile?.nicknameKey || profile?.id || '').trim();
      if (!nickname) throw new Error('Не удалось определить аккаунт.');
      authenticatedUid = String(result?.user?.uid || profile?.authUid || '');
      const index = firebaseUserProfiles.findIndex(row => normalizedAccountName(row.nicknameKey || row.nickname || row.id) === normalizedAccountName(nickname));
      if (index >= 0) firebaseUserProfiles[index] = { ...firebaseUserProfiles[index], ...profile };
      else firebaseUserProfiles.push(profile);
      const profileAvatar = String(profile?.avatar || '').trim();
      if (profileAvatar) {
        myAvatar = profileAvatar;
        avatarBtn.textContent = profileAvatar;
        try { await window.storage.set(AVATAR_KEY, profileAvatar, false); }
        catch (e) { console.error('Could not cache profile avatar', e); }
      }
      await saveName(nickname);
      localStorage.setItem(PRIMARY_NAME_KEY, nickname);
      nameInput.value = nickname;
      accessLevel = isAdminUid() ? 'admin' : 'user';
      sessionStorage.setItem(ACCESS_KEY, accessLevel);
      hideAuthModal();
      updateAccessUi();
      render();
      if (activeTab === 'profile') renderProfile();
      setStatus(`Вход выполнен: ${nickname} ✓`);
      return true;
    }

    async function commitPersonalLogin() {
      const identifier = String(authIdentifierInput?.value || '').trim();
      const password = String(authPassInput?.value || '');
      if (!identifier || !password) { showAuthModal('Введи email и личный пароль.'); return false; }
      if (!identifier.includes('@')) { showAuthModal('Для безопасного входа теперь нужно указывать email.'); return false; }
      const originalText = authSaveBtn?.textContent || 'Войти в аккаунт';
      if (authSaveBtn) { authSaveBtn.disabled = true; authSaveBtn.textContent = 'Входим…'; }
      if (authError) authError.textContent = 'Проверяем данные…';
      try {
        const db = await waitForFirebaseDb();
        const result = await db.loginPersonalAccount(identifier, password, Boolean(authRememberInput?.checked));
        return await applyPersonalAccountSession(result, Boolean(authRememberInput?.checked));
      } catch (error) {
        console.error('Personal account login failed', error);
        const code = String(error?.code || '');
        const message = code === 'auth/invalid-credential' || code === 'auth/wrong-password' ? 'Неверный email или личный пароль.' : (error?.message || 'Не удалось войти.');
        showAuthModal(message);
        return false;
      } finally {
        if (authSaveBtn) { authSaveBtn.disabled = false; authSaveBtn.textContent = originalText; }
      }
    }

    function ensureAdmin() {
      if (isAdmin()) return true;
      setStatus('Нужен админ-пароль: добавление, редактирование и удаление доступны только админу.', true);
      return false;
    }

    function ensureCatalogAdmin() {
      if (isCatalogAdmin()) return true;
      setStatus('Редактирование каталога доступно только в админ-панели.', true);
      return false;
    }

    function accountProfile(name) {
      const safe = normalizedAccountName(name);
      return firebaseUserProfiles.find(row => normalizedAccountName(row.nicknameKey || row.nickname || row.id) === safe) || null;
    }

    function knownLegacyAccount(name) {
      const safe = normalizedAccountName(name);
      if (!safe) return false;
      if (accountProfile(name)) return true;
      if (Object.keys(avatarsMap || {}).some(key => normalizedAccountName(key) === safe)) return true;
      return entries.some(entry => ['scores', 'songScores', 'visualScores', 'personalScores'].some(field =>
        entry[field] && Object.keys(entry[field]).some(key => normalizedAccountName(key) === safe)
      ));
    }

    function showNameModal(message, candidate = '') {
      if (!nameModal) return;
      modalNameError.textContent = message || '';
      modalNameInput.value = String(candidate || myName || nameInput.value.trim() || '').trim();
      if (modalAccountEmail) modalAccountEmail.value = '';
      if (modalAccountPass) {
        modalAccountPass.value = '';
        modalAccountPass.disabled = false;
      }
      nameModal.classList.remove('hidden');
      setTimeout(() => modalNameInput.focus(), 0);
    }

    function hideNameModal() {
      if (nameModal) nameModal.classList.add('hidden');
      if (modalNameError) modalNameError.textContent = '';
      if (modalAccountEmail) modalAccountEmail.value = '';
      if (modalAccountPass) {
        modalAccountPass.value = '';
        modalAccountPass.disabled = true;
      }
      nameInput.value = myName || localStorage.getItem(PRIMARY_NAME_KEY) || '';
    }

    async function commitNickname(value) {
      const val = (value || '').trim();
      if (!val) {
        showNameModal('Введите никнейм, чтобы продолжить.');
        return false;
      }
      if (accessLevel === 'admin' && !isAdminNickname(val)) {
        showNameModal('Админский режим закреплён только за аккаунтами: Пёс кошачий, Toxexex, Egortos и Кофа.', val);
        return false;
      }
      const profile = accountProfile(val);
      if (profile && profile.authUid) {
        if (!PERSONAL_ACCOUNT_AUTH_ENABLED) {
          showNameModal(PERSONAL_ACCOUNT_DISABLED_MESSAGE, val);
          return false;
        }
        const email = String(modalAccountEmail?.value || '').trim();
        const password = String(modalAccountPass?.value || '');
        if (!email) {
          showNameModal('Введите email, привязанный к этому аккаунту.', val);
          return false;
        }
        if (!password) {
          showNameModal('Для этого аккаунта установлен личный пароль.', val);
          return false;
        }
        try {
          if (!window.OPED_DB || typeof window.OPED_DB.loginAccount !== 'function') throw new Error('Сервис ещё загружается. Попробуй через пару секунд.');
          const user = await window.OPED_DB.loginAccount(email, password, Boolean(rememberAccountInput?.checked));
          if (profile.authUid && user.uid !== profile.authUid) throw new Error('Пароль относится к другому аккаунту.');
          authenticatedUid = String(user.uid || '');
          accessLevel = isAdminUid() ? 'admin' : 'user';
          sessionStorage.setItem(ACCESS_KEY, accessLevel);
        } catch (error) {
          showNameModal('Не удалось войти: ' + (error?.code === 'auth/invalid-credential' ? 'неверный пароль.' : (error?.message || error)), val);
          return false;
        }
      } else if (!knownLegacyAccount(val) && normalizedAccountName(val) !== normalizedAccountName(myName)) {
        showNameModal('Такого аккаунта ещё нет. Зарегистрируй его в блоке «Личный аккаунт» на странице профиля.', val);
        return false;
      }
      nameInput.value = val;
      await saveName(val);
      localStorage.setItem(PRIMARY_NAME_KEY, val);
      hideNameModal();
      populateFilterOptions();
      render();
      renderSeasonViews();
      if (activeTab === 'profile') renderProfile();
      refreshDailyUi();
      setStatus('Вход выполнен: ' + val + ' ✓');
      return true;
    }

    function ensureNickname() {
      if (!requireAccount('Войди в аккаунт, чтобы продолжить.')) return false;
      if (myName) return true;
      showNameModal('Введите никнейм, чтобы оценивать треки.');
      return false;
    }

    function uid() {
      return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }

    function isPersonalScale() {
      return ratingScale === 'five';
    }

    function normalizePublicScore(value) {
      const num = normalizeOptionalNumber(value);
      if (num === null) return null;
      return Math.max(0.5, Math.min(10, Number(num.toFixed(1))));
    }

    function scoreStats(scores) {
      if (!scores || typeof scores !== 'object') return { keyCount: 0, count: 0, avgAny: null, sum: 0 };
      const keys = Object.keys(scores);
      const cached = scores.__oc_stats;
      if (cached && cached.keyCount === keys.length) return cached;
      const aggregate = scores.__oc_aggregate_stats;
      if (scores.__oc_prefer_aggregate && aggregate) return aggregate;
      if (!keys.length && aggregate && Number(aggregate.count) > 0) return aggregate;
      let sum = 0;
      let count = 0;
      keys.forEach(key => {
        const val = normalizePublicScore(scores[key]);
        if (val !== null) { sum += val; count += 1; }
      });
      const stats = { keyCount: keys.length, count, avgAny: count ? sum / count : null, sum };
      try { Object.defineProperty(scores, '__oc_stats', { value: stats, configurable: true, enumerable: false }); }
      catch (e) { scores.__oc_stats = stats; }
      return stats;
    }

    function scoreValues(scores) {
      return Object.keys(scores || {}).map(k => normalizePublicScore(scores[k])).filter(v => v !== null);
    }

    function ratingCount(scores) {
      return scoreStats(scores).count;
    }

    function avg(scores, minVotes = MIN_PUBLIC_VOTES) {
      const stats = scoreStats(scores);
      if (stats.count < minVotes) return null;
      return stats.avgAny;
    }

    function avgAny(scores) {
      return scoreStats(scores).avgAny;
    }

    function adminScoreStats(scores) {
      if (scores?.__oc_prefer_aggregate && scores.__oc_admin_aggregate_stats) return scores.__oc_admin_aggregate_stats;
      const values = Object.entries(scores || {})
        .filter(([nickname]) => isAdminNickname(nickname))
        .map(([,value]) => normalizePublicScore(value))
        .filter(value => value !== null);
      if (!values.length && scores?.__oc_admin_aggregate_stats) return scores.__oc_admin_aggregate_stats;
      return {
        count: values.length,
        avgAny: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
      };
    }

    function adminAvg(scores, minVotes = 1) {
      const stats = adminScoreStats(scores);
      return stats.count >= minVotes ? stats.avgAny : null;
    }

    function adminRatingCount(scores) {
      return adminScoreStats(scores).count;
    }

    function visibleAverageMarkup(entry, generalScore = avg(entry?.scores)) {
      const general = formatScore(generalScore);
      if (!isAdmin()) return general;
      const adminScore = adminAvg(entry?.scores);
      const adminCount = adminRatingCount(entry?.scores);
      return `${general}<span class="oc-season-score-sub">адм. ${formatScore(adminScore)} · ${adminCount}</span>`;
    }

    function normalizedPublicScoreRatio(score) {
      const n = Number(score);
      if (!Number.isFinite(n)) return 0;
      return Math.max(0, Math.min(1, (n - 1) / 9));
    }

    function ringColor(score) {
      if (score === null) return '#2A2435';
      const ratio = normalizedPublicScoreRatio(score);
      if (ratio >= 0.75) return '#08D9D6';
      if (ratio >= 0.45) return '#FFC857';
      return '#FF2E63';
    }

    function formatScore(v) {
      if (v === null || v === undefined || v === '') return '—';
      const n = Number(v);
      if (!Number.isFinite(n)) return '—';
      return Number.isInteger(n) ? String(n) : n.toFixed(1);
    }

    function formatFiveScore(v) {
      const score = Math.max(1, Math.min(5, Math.round(Number(v) || 1)));
      return FIVE_SCORE_LABELS[score] || String(score);
    }

    function formatInputScore(v) {
      return isPersonalScale() ? formatFiveScore(v) : formatScore(v);
    }

    function scaleStep() {
      return ratingScale === 'half' ? 0.5 : 1;
    }

    function ratingMax() {
      return ratingScale === 'five' ? 5 : 10;
    }

    function defaultScore() {
      return ratingScale === 'five' ? 3 : 5;
    }

    function normalizedScoreRatio(score) {
      const min = ratingMin();
      const max = ratingMax();
      const n = Number(score);
      if (!Number.isFinite(n) || max <= min) return 0;
      return Math.max(0, Math.min(1, (n - min) / (max - min)));
    }

    function normalizeOptionalNumber(value) {
      if (value === null || value === undefined || String(value).trim() === '') return null;
      const num = Number(value);
      return Number.isFinite(num) ? num : null;
    }

    function scoreToCurrentScale(value) {
      const num = normalizeOptionalNumber(value);
      if (num === null) return null;
      return Math.max(ratingMin(), Math.min(ratingMax(), Number(num.toFixed(1))));
    }

    function escapeHtml(str) {
      const div = document.createElement('div');
      div.textContent = str || '';
      return div.innerHTML;
    }

    const coverPreviews = new Map();
    function normalizeUrl(url) {
      if (!url) return '';
      const clean = String(url).trim();
      if (coverPreviews.has(clean)) return coverPreviews.get(clean);
      if (/^(?:\.{0,2}\/|images\/)/i.test(clean)) return clean;
      if (!/^https?:\/\//i.test(clean)) return 'https://' + clean;
      return clean;
    }

    window.ocUseFallbackImage = function(img) {
      if (!img) return;
      const fallback = String(img.dataset.fallback || '').trim();
      if (fallback && img.dataset.fallbackTried !== '1') {
        img.dataset.fallbackTried = '1';
        img.src = fallback;
        return;
      }
      img.replaceWith(document.createTextNode('нет изображения'));
    };

    document.addEventListener('error', event => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || image.matches('[data-crop-source], [data-crop-preview]')) return;
      if (image.dataset.removeOnError === '1') image.remove();
      else window.ocUseFallbackImage(image);
    }, true);

    function safeExternalUrl(url) {
      const normalized = normalizeUrl(String(url || '').trim());
      if (!normalized) return '';
      try {
        const parsed = new URL(normalized);
        if (!['http:', 'https:'].includes(parsed.protocol)) return '';
        return parsed.href;
      } catch (e) {
        return '';
      }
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
        if (host.endsWith('youtube.com')) {
          if (parsed.pathname.startsWith('/embed/')) return `${parsed.origin}${parsed.pathname}?autoplay=1&rel=0`;
          if (parsed.pathname.startsWith('/shorts/')) {
            const id = parsed.pathname.split('/').filter(Boolean)[1];
            return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
          }
          const id = parsed.searchParams.get('v');
          return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : '';
        }
        if (host.endsWith('vimeo.com')) {
          const id = parsed.pathname.split('/').filter(Boolean).find(part => /^\d+$/.test(part));
          return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1` : '';
        }
        if (host.endsWith('rutube.ru')) {
          const parts = parsed.pathname.split('/').filter(Boolean);
          const idx = parts.findIndex(part => part === 'video');
          const id = idx >= 0 ? parts[idx + 1] : '';
          return id ? `https://rutube.ru/play/embed/${encodeURIComponent(id)}` : '';
        }
      } catch (e) {}
      return '';
    }

    let playerTrail=[]
    function attachPlayer(scope,cover){
      const catalog=scope===openingModal, id=cover.dataset.trackId
      const ctx=cover.abContext={id,user:myName,root:scope,scope:catalog?'catalog':evaluatorMode}
      if(!catalog&&evaluatorMode==='blind'){delete ctx.id;ctx.title='Кадр';return}
      if(!id||!/^https:\/\/na[ew]dist\.animemusicquiz\.com\/[^?#]+\.webm(?:[?#]|$)/i.test(cover.dataset.videoUrl))return
      const queue=()=>catalog?applySort(applyFilters(entries)):seasonQueue
      const playable=x=>x&&/^https:\/\/na[ew]dist\.animemusicquiz\.com\/[^?#]+\.webm(?:[?#]|$)/i.test(safeExternalUrl(x.link))
      const trail=playerTrail;playerTrail=[]
      const season=!catalog&&evaluatorMode==='season'
      function findNext(){
        const a=queue(), i=catalog?a.findIndex(x=>String(x.id)===id):seasonQueueIndex
        return a.slice(i+1).concat(catalog?a.slice(0,Math.max(0,i)):[]).find(x=>String(x.id)!==id&&playable(x)&&(catalog?scoreFor(x,myName)==null:!season||x.type!=='ED'))
      }
      const lookup=k=>catalog?entriesById.get(String(k)):seasonQueue.find(x=>String(x.id)===k)
      const label=catalog?'Следующий неоценённый':season?'Следующий опенинг сезона':'Следующая заставка'
      const host=cover.parentElement
      const nav=ctx.nav={label,can:d=>d==='left'?!!trail.length:!!findNext(),
        recent(k){const x=lookup(k);return playable(x)?x.type+' · '+x.title:''},
        async rate(){if(document.fullscreenElement)await document.exitFullscreen();scope.querySelector('#oc-card-score,#oc-eval-score')?.focus()},
        move(d,key){
          const x=d==='right'?findNext():lookup(d==='left'?trail.at(-1):key)
          if(!playable(x)||!scope.contains(host))return
          if(scope.querySelector('.ap-editor:not([hidden])')&&!confirm('Закрыть несохранённый комментарий?'))return
          if([...scope.querySelectorAll('input,textarea')].some(i=>!i.closest('.ab-player')&&i.type!=='range'&&(i.type==='checkbox'?i.checked!==i.defaultChecked:i.value!==i.defaultValue))&&!confirm('Перейти без сохранения изменений в карточке?'))return
          playerTrail=d==='left'?trail.slice(0,-1):[...trail,id].slice(-50)
          try{
            if(catalog)openCardModal(x.id)
            else{seasonQueueIndex=seasonQueue.indexOf(x);renderEvaluator()}
            const next=scope.querySelector('.oc-video-cover')
            if(next&&next.dataset.trackId===String(x.id))next.click()
          }finally{playerTrail=[]}
        }}
    }


    function videoStatus(entry) {
      if (!isCatalogAdmin()) return '';
      const file = songFile(entry.link);
      const added = entry.createdAt && entryTimestamp(entry);
      if (!file || !added || Date.now() - added > 86400000) return '';
      return '<ab-video-status data-file="' + escapeHtml(file) + '" data-added="' + added + '"></ab-video-status>';
    }

    function renderOpeningVideoBlock(entry) {
      const source = entry.image || entry.fallbackImage;
      const imageSource = escapeHtml(normalizeUrl(source || ''));
      const fallbackSource = escapeHtml(normalizeUrl(entry.fallbackImage || ''));
      const imageInner = source
        ? `<img class="oc-track-image"${coverPositionAttribute(entry)} loading="lazy" decoding="async" src="${imageSource}" data-fallback="${fallbackSource}" alt="${escapeHtml(entry.title)}">`
        : escapeHtml(entry.type || 'OP');
      const imageBlock = `<div class="oc-eval-image oc-opening-plain-image">${imageInner}</div>`;
      const href = safeExternalUrl(entry.link);
      if (!href) return imageBlock;
      const directType = getDirectVideoType(href);
      const embedUrl = directType ? '' : getVideoEmbedUrl(href);
      return `<button type="button" class="oc-video-cover" data-shot-title="${escapeHtml(entry.title || '')}" data-track-id="${escapeHtml(String(entry.id))}" data-track-type="${entry.type === 'ED' ? 'ED' : 'OP'}" data-video-url="${escapeHtml(href)}" data-video-type="${escapeHtml(directType)}" data-embed-url="${escapeHtml(embedUrl)}" title="Запустить видео">${imageBlock}</button>`;
    }

    function bindVideoEmbeds(root) {
      const scope = root || document;
      scope.querySelectorAll('.oc-video-cover').forEach(videoCover => {
        if (videoCover.dataset.videoBound === '1') return;
        videoCover.dataset.videoBound = '1';
        attachPlayer(scope,videoCover);
        videoCover.addEventListener('click', async () => {
          const videoUrl = videoCover.dataset.videoUrl || '';
          const videoType = videoCover.dataset.videoType || '';
          const embedUrl = videoCover.dataset.embedUrl || '';
          if (!window.AbobaPlayer && /^https:\/\/na(?:e|w)dist\.animemusicquiz\.com\/[^?#]+\.webm(?:[?#]|$)/i.test(videoUrl)) {
            if (videoCover.dataset.playerPending) return;
            videoCover.dataset.playerPending = '1';
            window.AbobaVideoCheck?.('Повторная загрузка плеера…');
            let timer;
            try {
              await Promise.race([
                import('./aboba-player.js?v=credits1').catch(() => import('./aboba-player.js?v=credits1-retry')),
                new Promise(resolve => { timer = setTimeout(resolve, 3500); })
              ]);
            } catch { /* Keep the native fallback available. */ }
            finally {
              clearTimeout(timer);
              delete videoCover.dataset.playerPending;
            }
            if (!videoCover.isConnected || videoCover.closest('[hidden], .hidden, dialog:not([open])')) return;
          }
          if (window.AbobaPlayer?.mount(videoCover, videoUrl, videoCover.dataset.trackType, 'oc-video-frame')) return;
          window.AbobaVideoCheck?.(window.AbobaPlayer ? 'Внешний источник · стандартный плеер' : 'Модуль недоступен · стандартный плеер');
          if (videoType && videoUrl) {
            videoCover.outerHTML = `<div class="oc-video-frame"><video controls autoplay playsinline preload="metadata"><source src="${escapeHtml(videoUrl)}" type="${escapeHtml(videoType)}">Видео не удалось встроить. Откройте ссылку отдельно.</video></div>`;
          } else if (embedUrl) {
            videoCover.outerHTML = `<div class="oc-video-frame"><iframe src="${escapeHtml(embedUrl)}" title="Видео" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`;
          } else if (videoUrl) {
            window.open(videoUrl, '_blank', 'noopener,noreferrer');
          }
        });
      });
    }

    function bindOpeningVideoEmbed() {
      if (!openingModal) return;
      bindVideoEmbeds(openingModal);
    }

    function parseList(str) {
      return (str || '').split(',').map(s => s.trim()).filter(Boolean);
    }

    function parseAliasList(str) {
      return String(str || '')
        .split(/\n|;/)
        .flatMap(part => part.split(' / '))
        .map(s => s.trim())
        .filter(Boolean);
    }

    function cleanList(value) {
      return Array.isArray(value) ? value.map(v => String(v).trim()).filter(Boolean) : parseList(value);
    }

    function parseFranchiseList(str) {
      return String(str || '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean);
    }

    function cleanFranchiseList(value) {
      const raw = Array.isArray(value)
        ? value.flatMap(v => parseFranchiseList(String(v || '')))
        : parseFranchiseList(value);
      return Array.from(new Set(raw.map(v => String(v).trim()).filter(Boolean)));
    }

    function cleanAliasList(value) {
      const raw = Array.isArray(value) ? value : parseAliasList(value);
      return Array.from(new Set(raw.map(v => String(v).trim()).filter(Boolean)));
    }

    function cleanTitleForAutoAlias(title) {
      let value = String(title || '').trim();
      if (!value) return '';
      const noisyBlock = /(?:\b(?:ncop|nced|op|ed|opening|ending|open|version|ver|tv\s*size|creditless|clean|опенинг|опен|эндинг|версия|верс|вер)\b|\d)/i;
      value = value.replace(/[\(\[\{【［][^\)\]\}】］]*[\)\]\}】］]/g, part => noisyBlock.test(part) ? ' ' : part);
      value = value
        .replace(/\b(?:ncop|nced)\b/gi, ' ')
        .replace(/\b(?:op|ed)\s*\d*[a-zа-яё]?\b/gi, ' ')
        .replace(/\b(?:opening|ending|open)\s*\d*[a-zа-яё]?\b/gi, ' ')
        .replace(/\b(?:version|ver)\.?\s*\d*[a-zа-яё]?\b/gi, ' ')
        .replace(/\b(?:опенинг|опен|эндинг)\s*\d*[a-zа-яё]?\b/gi, ' ')
        .replace(/\b(?:версия|верс|вер)\.?\s*\d*[a-zа-яё]?\b/gi, ' ')
        .replace(/\b(?:tv\s*size|creditless|clean)\b/gi, ' ')
        .replace(/[№#]?\s*\b\d+(?:\.\d+)?\b/g, ' ')
        .replace(/\b(?:v|vol)\.?\s*\d+\b/gi, ' ')
        .replace(/\s*[\-–—:|/\\]+\s*$/g, ' ')
        .replace(/^[\s\-–—:|/\\]+|[\s\-–—:|/\\]+$/g, ' ')
        .replace(/\(\s*\)|\[\s*\]|\{\s*\}/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
      return value;
    }

    function alternativeTitlesForSave(title, value) {
      return cleanAliasList(value);
    }

    function compactFranchiseForCompare(name) {
      return String(name || '')
        .trim()
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/&/g, 'and')
        .replace(/[^a-zа-яе0-9]+/gi, '')
        .trim();
    }

    function franchiseWordsForCompare(name) {
      return String(name || '')
        .trim()
        .toLowerCase()
        .replace(/ё/g, 'е')
        .split(/[^a-zа-яе0-9]+/gi)
        .map(w => w.trim())
        .filter(w => w && !['the', 'a', 'an', 'season', 'сезон', 'tv', 'ova', 'ona', 'movie', 'фильм'].includes(w));
    }

    function knownFranchiseNames(exceptId = null) {
      const names = [];
      const seen = new Set();
      entries.forEach(entry => {
        if (exceptId && String(entry.id) === String(exceptId)) return;
        (entry.franchises || []).forEach(name => {
          const clean = String(name || '').trim();
          const key = clean.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
          if (!clean || seen.has(key)) return;
          seen.add(key);
          names.push(clean);
        });
      });
      return names;
    }

    function findSimilarFranchiseName(name, exceptId = null) {
      const source = String(name || '').trim();
      const target = compactFranchiseForCompare(source);
      if (target.length < 4) return null;

      const targetWords = franchiseWordsForCompare(source);
      let best = null;

      knownFranchiseNames(exceptId).forEach(existing => {
        const other = compactFranchiseForCompare(existing);
        if (!other || other.length < 4) return;

        if (other === target) {
          best = { name: existing, score: 999, distance: 0 };
          return;
        }

        let score = 0;
        const maxLen = Math.max(target.length, other.length);
        const minLen = Math.min(target.length, other.length);

        if (minLen >= 5 && (target.includes(other) || other.includes(target))) {
          score = 86 + (minLen / maxLen) * 10;
        } else {
          const lengthDiff = Math.abs(target.length - other.length);
          if (lengthDiff > Math.max(4, Math.floor(maxLen * 0.35))) return;
          const dist = levenshteinDistance(target, other);
          const ratio = 1 - dist / maxLen;
          const allowedDistance = maxLen <= 8 ? 2 : (maxLen <= 14 ? 3 : 4);
          if (dist <= allowedDistance || ratio >= 0.82) score = 70 + ratio * 20 - dist;
        }

        const otherWords = franchiseWordsForCompare(existing);
        if (targetWords.length && otherWords.length) {
          const otherSet = new Set(otherWords);
          const common = targetWords.filter(w => otherSet.has(w)).length;
          const coverage = common / Math.min(targetWords.length, otherWords.length);
          if (common >= 2 && coverage >= 0.55) score = Math.max(score, 78 + coverage * 14);
        }

        if (score <= 0) return;
        if (!best || score > best.score || (score === best.score && existing.length < best.name.length)) {
          best = { name: existing, score };
        }
      });

      return best && best.score >= 78 ? best.name : null;
    }

    function canonicalFranchiseName(name, exceptId = null) {
      const clean = String(name || '').trim();
      if (!clean) return '';
      return findSimilarFranchiseName(clean, exceptId) || clean;
    }

    function uniqueFranchiseList(values) {
      const result = [];
      const seen = new Set();
      values.forEach(value => {
        const clean = String(value || '').trim();
        if (!clean) return;
        const key = clean.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
        if (seen.has(key)) return;
        seen.add(key);
        result.push(clean);
      });
      return result;
    }

    function franchisesForSave(value) {
      return uniqueFranchiseList(cleanFranchiseList(value));
    }

    function normalizeFranchiseRepairText(value) {
      return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[«»„“”]/g, '"')
        .replace(/[’‘]/g, "'")
        .replace(/\s*,\s*/g, ',')
        .replace(/\s+/g, ' ')
        .replace(/^[\s"'\[\](){}`]+|[\s"'\[\](){}`]+$/g, '')
        .trim();
    }

    function franchiseCandidateMatchesTitle(title, candidate) {
      const normalizedCandidate = normalizeFranchiseRepairText(candidate);
      if (!normalizedCandidate || !normalizedCandidate.includes(',')) return false;

      const autoTitle = normalizeFranchiseRepairText(cleanTitleForAutoAlias(title));
      if (autoTitle === normalizedCandidate) return true;

      const rawTitle = normalizeFranchiseRepairText(title);
      if (!rawTitle.startsWith(normalizedCandidate)) return false;
      let remainder = rawTitle.slice(normalizedCandidate.length).trim();
      remainder = remainder.replace(/^[\s\-–—:|/\\·•]+/, '').trim();
      if (!remainder) return true;

      return /^(?:(?:ncop|nced|op|ed|opening|ending|open|опенинг|опен|эндинг)\b|(?:version|ver|версия|верс|вер)\.?\s*\d*\b|(?:tv\s*size|creditless|clean)\b)/i.test(remainder);
    }

    function buildFranchiseRepairPlan() {
      const repairs = [];
      const knownWholeFranchises = new Set();
      const knownFullTitles = new Set();

      entries.forEach(entry => {
        const titleKey = normalizeFranchiseRepairText(cleanTitleForAutoAlias(entry.title));
        if (titleKey) knownFullTitles.add(titleKey);
        cleanFranchiseList(entry.franchises || []).forEach(name => {
          const key = normalizeFranchiseRepairText(name);
          if (key) knownWholeFranchises.add(key);
        });
      });

      entries.forEach(entry => {
        const current = cleanFranchiseList(entry.franchises || []);
        const rawTitle = String(entry.title || '');
        if (!rawTitle.includes(',')) return;

        const fixed = current.slice();
        let changed = false;

        if (current.length >= 2) {
          for (let start = 0; start < fixed.length - 1; start++) {
            let bestEnd = -1;
            let bestCandidate = '';

            for (let end = fixed.length; end >= start + 2; end--) {
              const parts = fixed.slice(start, end);
              const candidate = parts.join(', ');
              if (!franchiseCandidateMatchesTitle(entry.title, candidate)) continue;

              const candidateKey = normalizeFranchiseRepairText(candidate);
              const alreadyKnownAsWhole = knownWholeFranchises.has(candidateKey);
              const standaloneTitleMatches = parts.reduce((count, part) =>
                count + (knownFullTitles.has(normalizeFranchiseRepairText(part)) ? 1 : 0), 0
              );

              if (!alreadyKnownAsWhole && standaloneTitleMatches >= 2) continue;
              bestEnd = end;
              bestCandidate = candidate;
              break;
            }

            if (bestEnd < 0) continue;
            fixed.splice(start, bestEnd - start, bestCandidate);
            changed = true;
          }
        }

        let after = uniqueFranchiseList(fixed);
        let kind = 'split';

        // Дополнительная проверка: в названии трека есть запятая,
        // но ни одна записанная франшиза её не содержит.
        if (!after.some(name => String(name || '').includes(','))) {
          const titleFranchise = cleanTitleForAutoAlias(entry.title);
          if (String(titleFranchise || '').includes(',')) {
            after = [String(titleFranchise).trim()];
            changed = true;
            kind = current.length ? 'missing-comma' : 'empty';
          }
        }

        if (!changed || (after.length === current.length && after.every((value, index) => value === current[index]))) return;
        repairs.push({
          id: String(entry.id),
          title: rawTitle,
          type: entry.type === 'ED' ? 'ED' : 'OP',
          kind,
          before: current,
          after
        });
      });

      return repairs;
    }

    function closeFranchiseRepairModal() {
      if (!franchiseRepairModal) return;
      franchiseRepairModal.classList.add('hidden');
      franchiseRepairModal.innerHTML = '';
    }

    function repairKindLabel(kind) {
      if (kind === 'split') return 'раздроблена по запятой';
      if (kind === 'empty') return 'франшиза отсутствует';
      return 'в названии есть запятая, во франшизе нет';
    }

    function renderFranchiseRepairModal(repairs) {
      if (!franchiseRepairModal) return;
      const rows = repairs.map((repair, index) => `
        <div class="oc-franchise-repair-row" data-repair-id="${escapeHtml(repair.id)}">
          <input class="oc-franchise-repair-check" type="checkbox" checked aria-label="Выбрать исправление ${index + 1}" />
          <div>
            <div class="oc-franchise-repair-track">${escapeHtml(repair.title)}</div>
            <span class="oc-franchise-repair-kind">${escapeHtml(repair.type)} · ${escapeHtml(repairKindLabel(repair.kind))}</span>
          </div>
          <div>
            <div class="oc-franchise-repair-label">Сейчас</div>
            <div class="oc-franchise-repair-before">${repair.before.length ? repair.before.map(escapeHtml).join('<br>') : '— пусто —'}</div>
          </div>
          <div>
            <div class="oc-franchise-repair-label">Будет после исправления · можно изменить</div>
            <textarea class="oc-franchise-repair-input" data-repair-value="${escapeHtml(repair.id)}">${escapeHtml(repair.after.join('\n'))}</textarea>
          </div>
        </div>`).join('');

      franchiseRepairModal.innerHTML = `
        <div class="oc-modal-card oc-franchise-repair-card">
          <div class="oc-modal-head">
            <div>
              <div class="oc-section-label">проверка базы</div>
              <div class="oc-modal-title">Починка франшиз</div>
            </div>
            <button class="oc-modal-close" type="button" data-franchise-repair-close>Закрыть ✕</button>
          </div>
          <div class="oc-franchise-repair-summary">
            Найдено подозрительных треков: ${repairs.length}. Проверь предлагаемые значения и сними галочки там, где менять ничего не нужно.
          </div>
          <div class="oc-franchise-repair-tools">
            <label class="oc-franchise-repair-select-all"><input type="checkbox" data-franchise-repair-select-all checked /> выбрать все</label>
            <span class="oc-hint" style="margin:0">Одна строка в поле = одна франшиза</span>
          </div>
          <div class="oc-franchise-repair-list">${rows}</div>
          <div class="oc-franchise-repair-actions">
            <button class="oc-cancel-btn" type="button" data-franchise-repair-close>Отмена</button>
            <button class="oc-save-btn" type="button" data-franchise-repair-apply>Внести выбранные изменения</button>
          </div>
        </div>`;
      franchiseRepairModal.classList.remove('hidden');
    }

    function repairBrokenFranchises() {
      if (!ensureCatalogAdmin()) return;
      const repairs = buildFranchiseRepairPlan();
      if (!repairs.length) {
        setStatus('Подозрительных франшиз по названию не найдено ✓');
        return;
      }
      renderFranchiseRepairModal(repairs);
    }

    async function applyFranchiseRepairsFromModal() {
      if (!ensureCatalogAdmin() || !franchiseRepairModal) return;
      const selectedRows = Array.from(franchiseRepairModal.querySelectorAll('.oc-franchise-repair-row'))
        .filter(row => {
          const checkbox = row.querySelector('.oc-franchise-repair-check');
          return checkbox && checkbox.checked;
        });

      if (!selectedRows.length) {
        setStatus('Не выбрано ни одного исправления.', true);
        return;
      }

      const applyBtn = franchiseRepairModal.querySelector('[data-franchise-repair-apply]');
      if (applyBtn) {
        applyBtn.disabled = true;
        applyBtn.textContent = 'Сохраняю…';
      }

      let fixedCount = 0;
      const failed = [];
      for (const row of selectedRows) {
        const id = row.getAttribute('data-repair-id');
        const input = row.querySelector('.oc-franchise-repair-input');
        const franchises = uniqueFranchiseList(cleanFranchiseList(input ? input.value : ''));
        try {
          await saveOpeningExtras(id, { franchises });
          const localEntry = entriesById.get(String(id));
          if (localEntry) {
            localEntry.franchises = franchises.slice();
            touchEntryCache(localEntry);
          }
          fixedCount += 1;
          row.remove();
        } catch (error) {
          console.error('Could not repair franchise', id, error);
          failed.push(id);
        }
      }

      if (fixedCount) {
        rebuildFastIndexes({ catalogChanged: true });
        refreshVisiblePanels({ forceFilters: true });
      }

      if (!failed.length) {
        closeFranchiseRepairModal();
        setStatus(`Франшизы исправлены: ${fixedCount} ✓`);
      } else {
        if (applyBtn) {
          applyBtn.disabled = false;
          applyBtn.textContent = 'Повторить для оставшихся';
        }
        setStatus(`Исправлено: ${fixedCount}. Не удалось сохранить: ${failed.length}.`, true);
      }
    }

    function normalizeTitleForDuplicate(title) {
      return String(title || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    function isDuplicateTitle(title, type, exceptId) {
      const normalized = normalizeTitleForDuplicate(title);
      return entries.some(e => e.id !== exceptId && e.type === type && normalizeTitleForDuplicate(e.title) === normalized);
    }

    function compactTitleForCompare(title) {
      return normalizeTitleForDuplicate(title).replace(/[^a-zа-яё0-9]+/gi, '');
    }

    function levenshteinDistance(a, b) {
      a = String(a || ''); b = String(b || '');
      const m = a.length, n = b.length;
      if (!m) return n;
      if (!n) return m;
      const prev = Array.from({ length: n + 1 }, (_, i) => i);
      const cur = new Array(n + 1);
      for (let i = 1; i <= m; i++) {
        cur[0] = i;
        for (let j = 1; j <= n; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        }
        for (let j = 0; j <= n; j++) prev[j] = cur[j];
      }
      return prev[n];
    }

    function findSimilarTitle(title, type, exceptId) {
      const target = compactTitleForCompare(title);
      if (target.length < 6) return null;
      let best = null;
      entries.forEach(e => {
        if (String(e.id) === String(exceptId || '') || e.type !== type) return;
        const other = compactTitleForCompare(e.title);
        if (!other || other === target) return;
        const lengthDiff = Math.abs(target.length - other.length);
        if (lengthDiff > 3) return;
        const dist = levenshteinDistance(target, other);
        const maxLen = Math.max(target.length, other.length);
        const ratio = 1 - dist / maxLen;
        const closeEnough = dist <= 2 || (dist === 3 && maxLen >= 14 && ratio >= 0.92);
        if (closeEnough) {
          if (!best || dist < best.distance || (dist === best.distance && ratio > best.ratio)) best = { entry: e, distance: dist, ratio };
        }
      });
      return best;
    }

    function titleMatchesFuzzySearch(title, query) {
      const raw = String(query || '').trim().toLowerCase();
      if (!raw) return true;
      const titleRaw = String(title || '').toLowerCase();
      if (titleRaw.includes(raw)) return true;
      const target = compactTitleForCompare(raw);
      const other = compactTitleForCompare(title);
      if (target.length < 4 || other.length < 4) return false;
      if (other.includes(target) || target.includes(other)) return true;

      const titleWords = normalizeTitleForDuplicate(title).split(/[^a-zа-яё0-9]+/gi).filter(Boolean);
      const candidates = new Set([other]);
      for (let i = 0; i < titleWords.length; i++) {
        candidates.add(compactTitleForCompare(titleWords[i]));
        if (i + 1 < titleWords.length) candidates.add(compactTitleForCompare(titleWords[i] + titleWords[i + 1]));
        if (i + 2 < titleWords.length) candidates.add(compactTitleForCompare(titleWords[i] + titleWords[i + 1] + titleWords[i + 2]));
      }
      const minLen = Math.max(4, target.length - 2);
      const maxLenWindow = Math.min(other.length, target.length + 3);
      for (let len = minLen; len <= maxLenWindow; len++) {
        for (let i = 0; i + len <= other.length; i++) candidates.add(other.slice(i, i + len));
      }

      for (const candidate of candidates) {
        if (!candidate || candidate.length < 4) continue;
        if (candidate.includes(target) || target.includes(candidate)) return true;
        const lengthDiff = Math.abs(target.length - candidate.length);
        if (lengthDiff > 3) continue;
        const dist = levenshteinDistance(target, candidate);
        const maxLen = Math.max(target.length, candidate.length);
        const ratio = 1 - dist / maxLen;
        const allowedDistance = target.length <= 5 ? 1 : (target.length <= 8 ? 2 : 3);
        if (dist <= allowedDistance || (dist <= 3 && ratio >= 0.88)) return true;
      }
      return false;
    }

    function confirmModalChoice({ title, body, okText = 'Подтвердить', cancelText = 'Отмена' }) {
      return new Promise(resolve => {
        if (!confirmModal) {
          resolve(window.confirm(`${title}\n\n${body}`));
          return;
        }
        confirmModal.innerHTML = `<div class="oc-modal-card oc-confirm-box">
          <div class="oc-modal-head">
            <div>
              <div class="oc-section-label">похоже на дубль</div>
              <div class="oc-modal-title">${escapeHtml(title)}</div>
            </div>
          </div>
          <div class="oc-warning-text">${escapeHtml(body)}</div>
          <div class="oc-confirm-actions">
            <button type="button" class="oc-secondary-btn" data-confirm="cancel">${escapeHtml(cancelText)}</button>
            <button type="button" class="oc-addbtn" data-confirm="ok">${escapeHtml(okText)}</button>
          </div>
        </div>`;
        confirmModal.classList.remove('hidden');
        const cleanup = (answer) => {
          confirmModal.classList.add('hidden');
          confirmModal.innerHTML = '';
          resolve(answer);
        };
        confirmModal.querySelector('[data-confirm="cancel"]').addEventListener('click', () => cleanup(false), { once: true });
        confirmModal.querySelector('[data-confirm="ok"]').addEventListener('click', () => cleanup(true), { once: true });
        confirmModal.addEventListener('click', function onBg(e) {
          if (e.target === confirmModal) { confirmModal.removeEventListener('click', onBg); cleanup(false); }
        });
      });
    }

    function showMissingFieldsModal(fields) {
      const title = 'Не все поля заполнены';
      const body = `Вы не заполнили следующие поля: ${fields.join(', ')}`;
      if (!confirmModal) {
        window.alert(body);
        return;
      }
      confirmModal.innerHTML = `<div class="oc-modal-card oc-confirm-box">
        <div class="oc-modal-head">
          <div>
            <div class="oc-section-label">проверка карточки</div>
            <div class="oc-modal-title">${escapeHtml(title)}</div>
          </div>
        </div>
        <div class="oc-warning-text">${escapeHtml(body)}</div>
        <div class="oc-confirm-actions">
          <button type="button" class="oc-addbtn" data-missing-close>Вернуться к заполнению</button>
        </div>
      </div>`;
      confirmModal.classList.remove('hidden');
      const close = () => {
        confirmModal.classList.add('hidden');
        confirmModal.innerHTML = '';
      };
      confirmModal.querySelector('[data-missing-close]').addEventListener('click', close, { once: true });
      confirmModal.addEventListener('click', function onBg(event) {
        if (event.target === confirmModal) {
          confirmModal.removeEventListener('click', onBg);
          close();
        }
      });
    }

    async function confirmSimilarTitleIfNeeded(title, type, exceptId) {
      const similar = findSimilarTitle(title, type, exceptId);
      if (!similar) return true;
      return confirmModalChoice({
        title: 'Есть похожее название',
        body: `Похоже на уже добавленный ${type}: «${similar.entry.title}». Разница примерно ${similar.distance} букв(ы). Можно продолжить, но проверь, что это не дубль.`,
        okText: 'Всё равно добавить',
        cancelText: 'Не добавлять'
      });
    }

    function ratingMin() {
      return ratingScale === 'half' ? 0.5 : 1;
    }

    function demoEntries() {
      return [
        { id: 'demo1', title: 'Kaguya-sama: Love is War — OP 1', type: 'OP', year: 2019, season: 'winter', studios: ['A-1 Pictures'], directors: ['Mamoru Hatakeyama'], performers: ['Masayuki Suzuki'], link: 'https://anisongdb.com/', image: '', notes: 'Демо-запись для предпросмотра.', scores: { 'Иван': 10, 'Аня': 9, 'Макс': 8 } },
        { id: 'demo2', title: 'Samurai Champloo — ED', type: 'ED', year: 2004, season: 'spring', studios: ['Manglobe'], directors: ['Shinichirō Watanabe'], performers: ['MINMI'], link: 'https://anisongdb.com/', image: '', notes: 'Можно редактировать или удалить.', scores: { 'Иван': 9, 'Аня': 8 } },
        { id: 'demo3', title: 'Bleach — OP 13', type: 'OP', year: 2010, season: 'fall', studios: ['Studio Pierrot'], directors: ['Noriyuki Abe'], performers: ['SID'], link: 'https://anisongdb.com/', image: '', notes: '', scores: { 'Иван': 8, 'Макс': 7 } }
      ];
    }

    async function maybeLoadDemo() {
      try {
        const res = await window.storage.get(DEMO_KEY, false);
        if (!entries.length && !(res && res.value)) {
          entries = demoEntries();
          await saveEntries();
          await window.storage.set(DEMO_KEY, '1', false);
        }
      } catch (e) {
        if (!entries.length) entries = demoEntries();
      }
    }

    async function loadName() {
      try {
        const res = await window.storage.get(NAME_KEY, false);
        if (res && res.value) {
          myName = res.value;
          nameInput.value = myName;
        }
      } catch (e) { }
    }

    async function saveName(val) {
      myName = val;
      try { await window.storage.set(NAME_KEY, val, false); }
      catch (e) { console.error('Could not save name', e); }
      await syncMyAvatarIntoMap();
    }

    async function loadAvatar() {
      let storedAvatar = '';
      try {
        const res = await window.storage.get(AVATAR_KEY, false);
        storedAvatar = String(res?.value || '').trim();
      } catch (e) { }
      const profileAvatar = String(accountProfile(myName)?.avatar || '').trim();
      myAvatar = profileAvatar || storedAvatar || myAvatar;
      if (profileAvatar && profileAvatar !== storedAvatar) {
        try { await window.storage.set(AVATAR_KEY, profileAvatar, false); }
        catch (e) { console.error('Could not refresh cached profile avatar', e); }
      }
      avatarBtn.textContent = myAvatar;
    }

    async function saveAvatar(emoji) {
      const nextAvatar = String(emoji || '').trim();
      if (!nextAvatar) return false;
      if (!authenticatedUid || !accessLevel) {
        showAuthModal('Войди в аккаунт, чтобы сохранить аватар.');
        return false;
      }
      const previousAvatar = myAvatar;
      myAvatar = nextAvatar;
      avatarBtn.textContent = nextAvatar;
      try {
        await window.storage.set(AVATAR_KEY, nextAvatar, false);
        await syncMyAvatarIntoMap(true);
        return true;
      } catch (e) {
        console.error('Could not persist avatar', e);
        myAvatar = previousAvatar;
        avatarBtn.textContent = previousAvatar;
        if (myName) avatarsMap[myName] = previousAvatar;
        try {
          await window.storage.set(AVATAR_KEY, previousAvatar, false);
          await window.storage.set(AVATARS_MAP_KEY, JSON.stringify(avatarsMap), true);
        } catch (_) {}
        render();
        if (activeTab === 'profile') renderProfile();
        if (activeTab === 'top100') renderGlobalTop100();
        setStatus('Не удалось сохранить аватар в аккаунте.', true);
        return false;
      }
    }

    async function loadAvatarsMap() {
      try {
        const res = await window.storage.get(AVATARS_MAP_KEY, true);
        avatarsMap = res && res.value ? JSON.parse(res.value) : {};
      } catch (e) { avatarsMap = {}; }
    }

    async function loadScale() {
      try {
        const res = await window.storage.get(SCALE_KEY, false);
        if (res && ['int', 'half', 'five'].includes(res.value)) ratingScale = res.value;
      } catch (e) { /* default scale stays */ }
      if (scaleSelect) scaleSelect.value = ratingScale;
    }

    async function saveScale(val) {
      ratingScale = val;
      try { await window.storage.set(SCALE_KEY, val, false); }
      catch (e) { console.error('Could not save rating scale', e); }
    }

    async function loadContentFilterMode() {
      try {
        const res = await window.storage.get(CONTENT_FILTER_KEY, false);
        if (res && res.value) setContentFilterMode(res.value, false, false);
      } catch (e) { /* default visibility stays */ }
      syncContentFilterSelect();
    }

    async function saveContentFilterMode(mode) {
      try { await window.storage.set(CONTENT_FILTER_KEY, normalizeContentFilterMode(mode), false); }
      catch (e) { console.error('Could not save content filter mode', e); }
    }

    async function loadManualRanks() {
      try {
        const res = await window.storage.get(MANUAL_RANKS_KEY, true);
        manualRanks = res && res.value ? JSON.parse(res.value) : {};
      } catch (e) { manualRanks = {}; }
    }

    async function saveManualRanks(explicitCreate = false) {
      try { await window.storage.set(MANUAL_RANKS_KEY, JSON.stringify(manualRanks), true); }
      catch (e) { console.error('Could not save manual ranks locally', e); }

      if (!myName) return;
      const ranks = getManualRanksForUser(myName) || {};
      const excludedOP = Array.from(new Set((Array.isArray(ranks.excludedOP) ? ranks.excludedOP : []).map(String).filter(Boolean)));
      const excludedED = Array.from(new Set((Array.isArray(ranks.excludedED) ? ranks.excludedED : []).map(String).filter(Boolean)));
      const existingTopCreated = ranks.manualCreated === true || CONFIRMED_LEGACY_MANUAL_TOP_KEYS.has(manualUserSafeKey(myName));
      const cleanRanks = {
        manualCreated: explicitCreate || ranks.manualCreated === true || CONFIRMED_LEGACY_MANUAL_TOP_KEYS.has(manualUserSafeKey(myName)),
        OP: existingTopCreated && Array.isArray(ranks.OP) ? ranks.OP.map(String).filter(id => !excludedOP.includes(id)).slice(0, 100) : [],
        ED: existingTopCreated && Array.isArray(ranks.ED) ? ranks.ED.map(String).filter(id => !excludedED.includes(id)).slice(0, 100) : [],
        excludedOP,
        excludedED,
        candidatesOP: Array.from(new Set((ranks.candidatesOP || []).map(String).filter(Boolean))),
        candidatesED: Array.from(new Set((ranks.candidatesED || []).map(String).filter(Boolean))),
        pinsOP: sanitizeTopPins(ranks.pinsOP),
        pinsED: sanitizeTopPins(ranks.pinsED)
      };
      rememberManualRanksForUser(myName, cleanRanks);
      if (!window.OPED_DB?.saveManualRanks) throw new Error('Firebase ещё не готов.');
      return window.OPED_DB.saveManualRanks(myName, { ...cleanRanks, metadataOnly: !explicitCreate });
    }

    async function syncMyAvatarIntoMap(requireRemote = false) {
      if (!myName) return false;
      avatarsMap[myName] = myAvatar;
      try { await window.storage.set(AVATARS_MAP_KEY, JSON.stringify(avatarsMap), true); }
      catch (e) { console.error('Could not sync avatar map', e); }
      let remoteSaved = false;
      let remoteError = null;
      try {
        let savedProfile = null;
        if (window.OPED_DB && typeof window.OPED_DB.saveUserProfile === 'function') {
          savedProfile = await window.OPED_DB.saveUserProfile(myName, myAvatar);
        } else {
          const ext = await getExtendedDb();
          const safeName = window.OPED_DB && typeof window.OPED_DB.normalizeNickname === 'function' ? window.OPED_DB.normalizeNickname(myName) : safeDocPart(myName);
          const uid = requirePersonalUid();
          await ext.setDoc(ext.doc(ext.db, 'userProfiles', safeName), { nickname: myName, nicknameKey: safeName, authUid: uid, avatar: myAvatar, updatedAt: ext.serverTimestamp() }, { merge: true });
          savedProfile = { id: safeName, nickname: myName, nicknameKey: safeName, authUid: uid, avatar: myAvatar };
        }
        if (savedProfile) {
          const profileIndex = firebaseUserProfiles.findIndex(row => normalizedAccountName(row.nicknameKey || row.nickname || row.id) === normalizedAccountName(myName));
          if (profileIndex >= 0) firebaseUserProfiles[profileIndex] = { ...firebaseUserProfiles[profileIndex], ...savedProfile };
          else firebaseUserProfiles.push(savedProfile);
        }
        remoteSaved = true;
      } catch (e) {
        remoteError = e;
        console.error('Could not sync avatar to Firebase', e);
      }
      render();
      if (activeTab === 'profile') renderProfile();
      if (activeTab === 'top100') renderGlobalTop100();
      if (requireRemote && !remoteSaved) throw remoteError || new Error('Avatar was not saved remotely');
      return remoteSaved;
    }

    function avatarFor(name) {
      return avatarsMap[name] || profileDirectoryAvatars.get(manualUserSafeKey(name)) || (name === 'Иван' ? '🐺' : '🙂');
    }


    async function startEventBasketWatcher() {
      const state = remoteDataState.eventBasket;
      if (state.started) return createRemoteDataPromise('eventBasket');
      state.started = true;
      const readyPromise = createRemoteDataPromise('eventBasket');
      try {
        const ext = await getExtendedDb();
        if (firebaseUnsubEventBasket) firebaseUnsubEventBasket();
        firebaseUnsubEventBasket = ext.onSnapshot(ext.collection(ext.db, 'eventBasket'), snapshot => {
          firebaseEventBasket = {};
          snapshot.docs.forEach(d => { firebaseEventBasket[d.id] = { id: d.id, ...d.data() }; });
          firebaseEventBasketLoaded = true;
          if (activeTab === 'season') renderSeasonViews();
          markRemoteDataReady('eventBasket');
        }, err => {
          console.error('eventBasket watch error', err);
          firebaseEventBasketLoaded = true;
          markRemoteDataReady('eventBasket', { error: true });
          setStatus('Не удалось загрузить корзину ивентов.', true);
        });
      } catch (e) {
        console.error('eventBasket watcher setup failed', e);
        firebaseEventBasketLoaded = true;
        markRemoteDataReady('eventBasket', { error: true });
        setStatus('Не удалось загрузить корзину ивентов.', true);
      }
      return readyPromise;
    }

    function stopEventBasketWatcher() {
      if (firebaseUnsubEventBasket) firebaseUnsubEventBasket();
      firebaseUnsubEventBasket = null;
      resetRemoteDataSubscription('eventBasket');
    }

    let coverageRequestedOwner = '';
    let coverageCatalogError = false;
    let openingsScopeKey = '';
    let openingsScopeGeneration = 0;
    let ratingsUserKey = '';
    let ratingsScopeGeneration = 0;
    let personalRatingsSource = null;
    function releasePersonalRatings() {
      const previous = personalRatingsSource;
      personalRatingsSource = null;
      previous?.stop?.();
    }
    let profileNicknameDirectory = [];
    const profileDirectoryAvatars = new Map();
    let profileNicknameDirectoryLoading = null;
    let profileNicknameDirectoryReady = false;
    function loadProfileNicknameDirectory() {
      if (profileNicknameDirectoryReady || profileNicknameDirectoryLoading || !firebaseDbInstance?.listProfileDirectory) return;
      profileNicknameDirectoryLoading = firebaseDbInstance.listProfileDirectory().then(profiles => {
        const names = profiles.map(row => row.nickname);
        profiles.forEach(row => {
          if (row.avatar) profileDirectoryAvatars.set(manualUserSafeKey(row.nickname), row.avatar);
        });
        profileNicknameDirectory = names;
        window.OC_PROFILE_NICKNAMES = names;
        window.OC_PROFILE_DIRECTORY = profiles;
        dispatchAppEvent('oped:profile-nicknames-updated', { names, profiles });
        profileNicknameDirectoryReady = true;
        populateProfileUsers(true);
        publishAppData('profile-nicknames-loaded');
      }).catch(error => {
        console.error('Profile nickname directory load failed', error);
        if (activeTab === 'profile') setStatus('Не удалось загрузить список никнеймов. Попробуйте открыть профиль ещё раз.', true);
      }).finally(() => { profileNicknameDirectoryLoading = null; });
    }
    let comparisonProfileUsers = [];
    function openedProfileUsers() {
      const selected = profileUserSelect?.value || profileUser || myName;
      const names = profilePanel?.dataset.profileView === 'comparison' && comparisonProfileUsers.length
        ? comparisonProfileUsers : [selected];
      return [...new Map(names.filter(Boolean).map(name => [manualUserSafeKey(name), name])).values()];
    }
    function scopedProfileOpeningIds() {
      const ids = new Set();
      openedProfileUsers().forEach(name => {
        const ranks = getManualRanksForUser(name) || {};
        ['OP', 'ED', 'candidatesOP', 'candidatesED'].forEach(key => (ranks[key] || []).forEach(id => ids.add(String(id))));
        const profile = dailyProfileFor(name) || {};
        ['rerateIds', 'rateLaterIds'].forEach(key => (profile[key] || []).forEach(id => ids.add(String(id))));
        Object.values(profile.dailyAssignments || {}).forEach(list => { if (Array.isArray(list)) list.forEach(id => ids.add(String(id))); });
      });
      firebaseRatings.forEach(row => { if (row.openingId && !String(row.openingId).startsWith('__')) ids.add(String(row.openingId)); });
      return [...ids].sort();
    }
    function usesScopedProfileCatalog(tab = activeTab) {
      // Daily assignments and the owner's coverage map need unrated songs too.
      const view = profilePanel?.dataset.profileView || 'overview';
      const name = profileUserSelect?.value || profileUser || myName;
      const needsCoverageCatalog = view === 'overview' && Boolean(myName && coverageRequestedOwner && manualSameUser(name, myName) && manualSameUser(coverageRequestedOwner, myName));
      return tab === 'profile' && view !== 'daily' && !needsCoverageCatalog;
    }
    function refreshScopedProfileCatalog() {
      if (usesScopedProfileCatalog() && firebaseDbInstance && remoteDataState.ratings.ready && remoteDataState.manualRanks.ready && remoteDataState.userProfiles.ready) {
        void ensureOpeningsWatcher(firebaseDbInstance, scopedProfileOpeningIds());
      }
    }
    function usesTopOnlyCatalog(tab = activeTab) {
      return tab === 'profile' && profilePanel?.dataset.profileView === 'top100';
    }
    function topProfileOpeningIds() {
      const name = profileUserSelect?.value || profileUser || myName;
      const row = getManualRanksForUser(name) || {};
      return [...new Set(['OP','ED','candidatesOP','candidatesED'].flatMap(key => row[key] || []).map(String))].sort();
    }
    function ensureOpeningsWatcher(db = firebaseDbInstance, ids = null) {
      const state = remoteDataState.openings;
      const signature = ids === null ? 'all' : JSON.stringify(ids);
      if (state.started && openingsScopeKey === signature) return createRemoteDataPromise('openings');
      if (!db || typeof db.watchOpenings !== 'function') return Promise.reject(new Error('Каталог недоступен.'));
      if (firebaseUnsubOpenings) firebaseUnsubOpenings();
      // Resolve waiters belonging to the previous route before replacing it.
      state.resolve?.();
      resetRemoteDataSubscription('openings');
      state.ready = false;
      state.started = true;
      openingsScopeKey = signature;
      const generation = ++openingsScopeGeneration;
      const readyPromise = createRemoteDataPromise('openings');
      const receive = (rows, meta = {}) => {
        if (generation !== openingsScopeGeneration) return;
        coverageCatalogError = Boolean(meta.error);
        if (!meta.error) {
          firebaseOpenings = rows || [];
          rebuildEntriesFromFirebase();
          populateFilterOptions(true);
        } else setStatus('Не удалось загрузить песни. Обновите страницу.', true);
        markRemoteDataReady('openings', { cached: Boolean(meta.cached), count: firebaseOpenings.length });
      };
      firebaseUnsubOpenings = ids === null
        ? db.watchOpenings(receive, { progressive: activeTab === 'chart' })
        : db.watchOpeningsByIds(ids, receive);
      return readyPromise;
    }

    function catalogHasRatingAggregates() {
      if (!firebaseOpenings.length) return false;
      const covered = firebaseOpenings.reduce((count, row) => count + (Number(row.ratingAggregateVersion || 0) >= 1 ? 1 : 0), 0);
      return covered / firebaseOpenings.length >= 0.9;
    }

    function preferredRatingsScope(tab = activeTab) {
      if (tab === 'profile') return openedProfileUsers().length ? 'user' : 'none';
      // Category averages use the catalog's count/sum snapshot, not individual ballots.
      if (tab === 'discovery') {
        const section = window.OC_DISCOVERY_SECTION ?? new URLSearchParams(window.location?.search).get('section');
        if (section === 'research' || (section !== 'collections' && myName)) return 'all';
      }
      if (myName || authenticatedUid) return 'user';
      return 'none';
    }

    function ensureRatingsWatcher(db = firebaseDbInstance, requestedScope = preferredRatingsScope()) {
      const state = remoteDataState.ratings;
      const nextScope = requestedScope === 'all' ? 'all' : requestedScope === 'none' ? 'none' : 'user';
      if (nextScope === 'none') {
        if (firebaseRatingsScope === 'none' && !firebaseUnsubRatings) return Promise.resolve();
        ++ratingsScopeGeneration;
        releasePersonalRatings();
        if (firebaseUnsubRatings) firebaseUnsubRatings();
        firebaseUnsubRatings = null;
        firebaseRatings = [];
        firebaseRatingsScope = 'none';
        resetRemoteDataSubscription('ratings');
        rebuildEntriesFromFirebase();
        return Promise.resolve();
      }
      const ratingNames = activeTab === 'profile' ? openedProfileUsers() : [myName];
      const uid = currentPersonalUid();
      const nextUserKey = JSON.stringify([ratingNames, uid]);
      if (state.started && firebaseRatingsScope === nextScope && ratingsUserKey === nextUserKey) return createRemoteDataPromise('ratings');
      ratingsUserKey = nextUserKey;
      const generation = ++ratingsScopeGeneration;
      if (!db || typeof db.watchRatings !== 'function') return Promise.reject(new Error('Оценки недоступны.'));
      if (firebaseUnsubRatings) firebaseUnsubRatings();
      firebaseUnsubRatings = null;
      firebaseRatings = [];
      firebaseRatingsScope = nextScope;
      state.resolve?.();
      resetRemoteDataSubscription('ratings');
      state.ready = false;
      state.started = true;
      const readyPromise = createRemoteDataPromise('ratings');
      const callback = rows => {
        if (generation !== ratingsScopeGeneration) return;
        firebaseRatings = rows || [];
        rebuildEntriesFromFirebase();
        rebuildManualRanksFromRatingDocs();
        markRemoteDataReady('ratings', { count: firebaseRatings.length, scope: firebaseRatingsScope });
        refreshScopedProfileCatalog();
      };
      // Keep the user's existing listener across discovery / catalog transitions.
      // Only this local merge includes private fields and comments.
      if (personalRatingsSource?.key !== nextUserKey) releasePersonalRatings();
      let publicRows = nextScope === 'all' ? null : [];
      const combine = () => {
        if (generation !== ratingsScopeGeneration || publicRows === null) return;
        const personal = personalRatingsSource?.rows;
        if (!personal) return;
        if (!publicRows.length || !personal.length) return callback(publicRows.length ? publicRows : personal);
        const merged = new Map(publicRows.map(row => [row.id, row]));
        for (const row of personal) merged.set(row.id, row);
        callback([...merged.values()]);
      };
      if (!personalRatingsSource) {
        const users = ratingNames.filter(name => name || uid).map(name => ({
          uid: !name || manualSameUser(name, myName) ? uid : '', nickname: name
        }));
        const source = { key: nextUserKey, rows: users.length ? null : [], emit: combine };
        personalRatingsSource = source;
        if (users.length) source.stop = db.watchRatingsForUsers(users, rows => {
          if (personalRatingsSource !== source) return;
          source.rows = rows || [];
          source.emit();
        });
        else combine();
      } else {
        personalRatingsSource.emit = combine;
        combine();
      }
      if (nextScope === 'all') {
        firebaseUnsubRatings = db.watchRatings(rows => { publicRows = rows || []; combine(); });
      }
      return readyPromise;
    }

    const profileWatcherKeys = {}, profileWatcherGenerations = {};
    function ensureProfileWatcher(kind, db, apply) {
      const state = remoteDataState[kind];
      const names = activeTab === 'profile' ? openedProfileUsers()
        : activeTab === 'discovery' && kind === 'userProfiles' ? null : [myName].filter(Boolean);
      const key = JSON.stringify(names);
      if (state.started && profileWatcherKeys[kind] === key) return createRemoteDataPromise(kind);
      if (kind === 'manualRanks') stopManualRanksWatcher(); else stopUserProfilesWatcher();
      profileWatcherKeys[kind] = key;
      const generation = profileWatcherGenerations[kind];
      state.started = true;
      const promise = createRemoteDataPromise(kind);
      const callback = rows => {
        if (generation !== profileWatcherGenerations[kind]) return;
        apply(rows || []);
        markRemoteDataReady(kind, { count: rows?.length || 0 });
        refreshScopedProfileCatalog();
      };
      const stop = names === null
        ? db[kind === 'manualRanks' ? 'watchManualRanks' : 'watchUserProfiles'](callback)
        : db[kind === 'manualRanks' ? 'watchManualRanksForUsers' : 'watchUserProfilesForUsers'](names, callback);
      if (kind === 'manualRanks') firebaseUnsubManualRanks = stop; else firebaseUnsubUserProfiles = stop;
      return promise;
    }
    function ensureManualRanksWatcher(db = firebaseDbInstance) {
      return ensureProfileWatcher('manualRanks', db, rows => {
        firebaseManualRanks = rows;
        rebuildManualRanksFromFirebase();
      });
    }
    function ensureUserProfilesWatcher(db = firebaseDbInstance) {
      return ensureProfileWatcher('userProfiles', db, rows => {
        firebaseUserProfiles = rows;
        window.OC_APP_DATA = window.OC_APP_DATA || {};
        window.OC_APP_DATA.userProfiles = rows;
        rebuildUserProfilesFromFirebase();
        dispatchAppEvent('oped:user-profiles-updated', { rows });
      });
    }

    function ensureEntityCardsWatcher(db = firebaseDbInstance) {
      const state = remoteDataState.entityCards;
      if (state.started) return createRemoteDataPromise('entityCards');
      state.started = true;
      const readyPromise = createRemoteDataPromise('entityCards');
      if (!db || typeof db.watchEntityCards !== 'function') {
        markRemoteDataReady('entityCards', { error: true });
        return readyPromise;
      }
      if (firebaseUnsubEntityCards) firebaseUnsubEntityCards();
      firebaseUnsubEntityCards = db.watchEntityCards(rows => {
        firebaseEntityCards = rows || [];
        entityCardDataVersion += 1;
        window.OC_APP_DATA = window.OC_APP_DATA || {};
        window.OC_APP_DATA.entityCards = firebaseEntityCards;
        if (activeTab.startsWith('entity-')) renderEntityAlbums();
        dispatchAppEvent('oped:entity-cards-updated', { rows: firebaseEntityCards });
        markRemoteDataReady('entityCards', { count: firebaseEntityCards.length });
      });
      return readyPromise;
    }

    function stopManualRanksWatcher() {
      profileWatcherGenerations.manualRanks = (profileWatcherGenerations.manualRanks || 0) + 1;
      if (firebaseUnsubManualRanks) firebaseUnsubManualRanks();
      firebaseUnsubManualRanks = null;
      resetRemoteDataSubscription('manualRanks');
    }

    function stopUserProfilesWatcher() {
      profileWatcherGenerations.userProfiles = (profileWatcherGenerations.userProfiles || 0) + 1;
      if (firebaseUnsubUserProfiles) firebaseUnsubUserProfiles();
      firebaseUnsubUserProfiles = null;
      resetRemoteDataSubscription('userProfiles');
    }

    function stopEntityCardsWatcher() {
      if (firebaseUnsubEntityCards) firebaseUnsubEntityCards();
      firebaseUnsubEntityCards = null;
      resetRemoteDataSubscription('entityCards');
    }

    async function syncRouteDataSubscriptions(tab = activeTab) {
      if (!firebaseDbInstance) return;
      const syncId = ++routeDataSyncId;
      if (tab === 'profile') loadProfileNicknameDirectory();
      const needsProfileData = Boolean(myName) || tab === 'profile' || tab === 'discovery';
      const needsEntityCards = tab.startsWith('entity-');
      const needsTierData = tab === 'tier' && Boolean(myName);
      const needsEventBasket = tab === 'season' && Boolean(accessLevel);

      if (!needsProfileData) {
        stopManualRanksWatcher();
        stopUserProfilesWatcher();
      }
      if (!needsEntityCards) stopEntityCardsWatcher();
      if (!needsTierData) stopTierOrderWatcher();
      if (!needsEventBasket) stopEventBasketWatcher();

      const required = [];
      if (usesScopedProfileCatalog(tab) && (openingsScopeKey === 'all' || ratingsUserKey !== JSON.stringify([openedProfileUsers(), currentPersonalUid()]))) {
        ++openingsScopeGeneration;
        firebaseUnsubOpenings?.();
        firebaseUnsubOpenings = null;
        resetRemoteDataSubscription('openings');
        firebaseOpenings = [];
        rebuildEntriesFromFirebase();
      }
      if (!usesScopedProfileCatalog(tab)) {
        await ensureOpeningsWatcher(firebaseDbInstance);
        if (syncId !== routeDataSyncId || tab !== activeTab) return;
      }
      const ratingsScope = preferredRatingsScope(tab);
      if (ratingsScope !== 'none') required.push(ensureRatingsWatcher(firebaseDbInstance, ratingsScope));
      else required.push(ensureRatingsWatcher(firebaseDbInstance, 'none'));
      if (needsProfileData) {
        required.push(ensureManualRanksWatcher(firebaseDbInstance));
        required.push(ensureUserProfilesWatcher(firebaseDbInstance));
      }
      if (needsEntityCards) required.push(ensureEntityCardsWatcher(firebaseDbInstance));
      if (needsTierData) required.push(startTierOrderWatcher());
      if (needsEventBasket) required.push(startEventBasketWatcher());

      await Promise.allSettled(required);
      if (syncId !== routeDataSyncId || tab !== activeTab) return;
      if (usesScopedProfileCatalog(tab)) await ensureOpeningsWatcher(firebaseDbInstance, scopedProfileOpeningIds());
      if (syncId !== routeDataSyncId || tab !== activeTab) return;
      refreshVisiblePanels({ forceFilters: false });
      dispatchAppEvent('oped:route-ready', { tab });
    }

    window.addEventListener('oped:profile-comparison-users', event => {
      const names = event.detail?.users || [];
      if (JSON.stringify(names) === JSON.stringify(comparisonProfileUsers)) return;
      comparisonProfileUsers = names;
      if (activeTab === 'profile' && profilePanel.dataset.profileView === 'comparison') void syncRouteDataSubscriptions(activeTab);
    });
    let observedProfileView = profilePanel?.dataset.profileView;
    if (profilePanel) new MutationObserver(() => {
      if (observedProfileView === profilePanel.dataset.profileView) return;
      observedProfileView = profilePanel.dataset.profileView;
      if (activeTab === 'profile') void syncRouteDataSubscriptions(activeTab);
    }).observe(profilePanel, { attributes: true, attributeFilter: ['data-profile-view'] });

    async function loadEntries() {
      try {
        const db = await waitForFirebaseDb();
        firebaseDbInstance = db;
        await db.init();
        const initialUrl = new URL(location.href);
        if (initialUrl.searchParams.get('view') === 'profile') {
          activeTab = 'profile';
          profilePanel.dataset.profileView = initialUrl.searchParams.get('section') || 'overview';
          const requestedName = initialUrl.searchParams.get('profile');
          if (requestedName) {
            profileUserSelect.add(new Option(requestedName, requestedName));
            profileUserSelect.value = requestedName;
            profileUser = requestedName;
          }
        }
        await syncRouteDataSubscriptions(activeTab);
        dispatchAppEvent('oped:app-ready', { stage: 'catalog' });
        runWhenBrowserIsIdle(() => {
          void syncRouteDataSubscriptions(activeTab);
        });
      } catch (error) {
        console.error(error);
        if (activeTab !== 'chart' || !entries.length) {
          setStatus('Не удалось подключиться. Обновите страницу.', true);
        }
        render();
      }
    }

    async function saveEntries() {
      console.warn('saveEntries() больше не используется для треков. Треки и оценки сохраняются через Firebase.');
      return true;
    }

    function uniqueSorted(values) {
      return Array.from(new Set(values.filter(Boolean))).sort(compareNatural);
    }

    function buildCategoryCache(force = false) {
      if (!force && categoryCacheVersion === catalogVersion) return categoryCache;
      const years = uniqueSorted(entries.map(e => e.year ? String(e.year) : '')).sort((a, b) => b - a);
      categoryCache = { years };
      categoryCacheVersion = catalogVersion;
      return categoryCache;
    }

    function populateFilterOptions(force = false) {
      const groups = buildCategoryCache(force);
      if (!force && filterOptionsVersion === catalogVersion) {
        syncFilterControls();
        return;
      }
      fillRangeYearSelect('#oc-f-from-year', groups.years, 'fromYear', 'С самого раннего');
      fillRangeYearSelect('#oc-f-to-year', groups.years, 'toYear', 'По самый поздний');
      fillRangeYearSelect('#oc-p-from-year', groups.years, 'fromYear', 'С самого раннего');
      fillRangeYearSelect('#oc-p-to-year', groups.years, 'toYear', 'По самый поздний');
      fillTierYearSelect(groups.years);

      refreshDatalists();
      filterOptionsVersion = catalogVersion;
      syncFilterControls();
    }

    function fillRangeYearSelect(selector, years, filterKey, emptyLabel) {
      const yearSel = $(selector);
      if (!yearSel) return;
      const prevYear = String(filters[filterKey] || yearSel.value || '');
      yearSel.innerHTML = `<option value="">${escapeHtml(emptyLabel)}</option>` + years.map(y => `<option value="${y}">${y}</option>`).join('');
      yearSel.value = years.includes(prevYear) ? prevYear : '';
      if (prevYear && !years.includes(prevYear)) filters[filterKey] = '';
    }

    function fillTierYearSelect(years) {
      const sel = $('#oc-tier-year');
      if (!sel) return;
      const allYears = years.length ? years : [String(currentYear())];
      const current = String(tierSelection.year || allYears[0]);
      sel.innerHTML = allYears.map(y => `<option value="${y}">${y}</option>`).join('');
      if (!allYears.includes(current)) tierSelection.year = Number(allYears[0]);
      sel.value = String(tierSelection.year);
    }

    function syncFilterControls() {
      const pairs = [
        ['#oc-sort', sortMode],
        ['#oc-f-search', catalogFilters.search], ['#oc-p-search', profileFilters.search],
        ['#oc-f-type', catalogFilters.type], ['#oc-p-type', profileFilters.type],
        ['#oc-f-from-year', catalogFilters.fromYear], ['#oc-p-from-year', profileFilters.fromYear],
        ['#oc-f-from-season', catalogFilters.fromSeason], ['#oc-p-from-season', profileFilters.fromSeason],
        ['#oc-f-to-year', catalogFilters.toYear], ['#oc-p-to-year', profileFilters.toYear],
        ['#oc-f-to-season', catalogFilters.toSeason], ['#oc-p-to-season', profileFilters.toSeason],
        ['#oc-f-my-score-cmp', catalogFilters.myScoreCmp], ['#oc-f-my-score-value', catalogFilters.myScoreValue],
        ['#oc-f-score-cmp', catalogFilters.scoreCmp], ['#oc-p-score-cmp', profileFilters.scoreCmp],
        ['#oc-f-score-value', catalogFilters.scoreValue], ['#oc-p-score-value', profileFilters.scoreValue]
      ];
      pairs.forEach(([selector, value]) => { const el = $(selector); if (el) el.value = value; });
      const catalogMissing = $('#oc-f-missing'); if (catalogMissing) catalogMissing.checked = Boolean(catalogFilters.missingOnly);
      const profileMissing = $('#oc-p-missing'); if (profileMissing) profileMissing.checked = Boolean(profileFilters.missingOnly);
      syncContentFilterSelect();
      for (const [select, picker] of filterPickers) {
        const source = select.id.startsWith('oc-p-') ? profileFilters : catalogFilters;
        picker.sync(source[picker.key] || []);
      }
    }

    function fillDatalist(selector, values) {
      const el = $(selector);
      if (!el) return;
      el.innerHTML = uniqueSorted(values).slice(0, 80).map(v => `<option value="${escapeHtml(v)}"></option>`).join('');
    }

    const DATALIST_CATEGORY = {
      'oc-dl-studios': 'studios',
      'oc-dl-directors': 'directors',
      'oc-dl-performers': 'performers',
      'oc-dl-franchises': 'franchises'
    };

    function sameSongGroupIdForTitle(value) {
      const normalized = String(value || '').trim().toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/g, ' ');
      if (!normalized) return '';
      let hash = 2166136261;
      for (let i = 0; i < normalized.length; i++) {
        hash ^= normalized.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return 'song-' + (hash >>> 0).toString(36);
    }

    function sameSongFields(value) {
      const title = String(value || '').trim();
      return { sameSongGroupId: sameSongGroupIdForTitle(title), sameSongTitle: title };
    }

    function normalizeSuggestionText(value) {
      return String(value || '').trim().toLowerCase().replace(/ё/g, 'е');
    }

    function refreshDynamicDatalist(input) {
      if (!input) return;
      const listId = input.getAttribute('list') || '';
      const category = DATALIST_CATEGORY[listId];
      const datalist = category ? document.getElementById(listId) : null;
      if (!category || !datalist) return;

      const raw = String(input.value || '');
      const commaAt = raw.lastIndexOf(',');
      const prefix = commaAt >= 0 ? raw.slice(0, commaAt + 1) : '';
      const query = normalizeSuggestionText(commaAt >= 0 ? raw.slice(commaAt + 1) : raw);
      const values = allCategoryValues(category);
      const starts = [];
      const contains = [];

      values.forEach(value => {
        const normalized = normalizeSuggestionText(value);
        if (!query || normalized.startsWith(query)) starts.push(value);
        else if (normalized.includes(query)) contains.push(value);
      });

      const matches = starts.concat(contains).slice(0, 80);
      datalist.innerHTML = matches.map(value => {
        const optionValue = prefix ? `${prefix} ${value}` : value;
        return `<option value="${escapeHtml(optionValue)}"></option>`;
      }).join('');
    }

    function refreshDatalists() {
      // Подсказки обновляются динамически по введённому тексту, чтобы список не зависал
      // и варианты за пределами первых 500 значений тоже всегда находились.
      fillDatalist('#oc-dl-titles', []);
      fillDatalist('#oc-dl-search', []);
      fillDatalist('#oc-dl-studios', []);
      fillDatalist('#oc-dl-directors', []);
      fillDatalist('#oc-dl-performers', []);
      fillDatalist('#oc-dl-franchises', []);
      fillDatalist('#oc-dl-same-songs', entries.map(entry => entry.sameSongTitle).filter(Boolean));
    }

    function allCategoryValues(key) {
      const groups = buildCategoryCache(false);
      if (!groups[key]) groups[key] = uniqueSorted(entries.flatMap(entry => entry[key] || []));
      return groups[key];
    }

    function entrySearchText(entry) {
      if (!entry) return '';
      if (entry.__ocSearchText) return entry.__ocSearchText;
      const text = [
        entry.title, ...(entry.alternativeTitles || []), entry.type, entry.year, SEASON_LABEL[entry.season], entryIsChinese(entry) ? 'китайский' : '', entryIsMovie(entry) ? 'фильм movie' : '', entryIsShortened(entry) ? 'укороченный короткий short shortened 30sec' : '',
        entry.image || '', ...(entry.studios || []), ...(entry.directors || []), ...(entry.performers || []), ...(entry.franchises || [])
      ].join(' ').toLowerCase();
      try { Object.defineProperty(entry, '__ocSearchText', { value: text, configurable: true, enumerable: false }); }
      catch (e) { entry.__ocSearchText = text; }
      return text;
    }

    function filtersCacheKey() {
      return [
        dataVersion, filters.search, filters.type, filters.fromYear, filters.fromSeason, filters.toYear, filters.toSeason,
        filters.scoreCmp, filters.scoreValue, filters.myScoreCmp, filters.myScoreValue, filters === catalogFilters, myName, ratingScale, filters.missingOnly ? 'missing' : 'allfields', filters.hideChinese ? 'hideCN' : 'showCN', filters.hideMovie ? 'hideMovie' : 'showMovie', filters.hideShortened ? 'hideShort' : 'showShort',
        filters.studios.join('¦'), filters.directors.join('¦'), filters.performers.join('¦'), filters.franchises.join('¦')
      ].join('|');
    }

    function entryInMainFilterSeasonRange(entry) {
      const year = Number(entry?.year);
      const seasonIndex = SEASON_ORDER.indexOf(String(entry?.season || ''));
      if (!Number.isFinite(year) || seasonIndex < 0) return !filters.fromYear && !filters.toYear;
      const point = year * 4 + seasonIndex;
      let start = filters.fromYear ? Number(filters.fromYear) * 4 + SEASON_ORDER.indexOf(filters.fromSeason) : null;
      let end = filters.toYear ? Number(filters.toYear) * 4 + SEASON_ORDER.indexOf(filters.toSeason) : null;
      if (start !== null && end !== null && start > end) [start, end] = [end, start];
      return (start === null || point >= start) && (end === null || point <= end);
    }

    function allVoterNames() {
      const names = new Set(profileNicknameDirectory);
      entries.forEach(e => {
        Object.keys(e.scores || {}).forEach(n => names.add(n));
        Object.keys(e.songScores || {}).forEach(n => names.add(n));
        Object.keys(e.visualScores || {}).forEach(n => names.add(n));
        Object.keys(e.personalScores || {}).forEach(n => names.add(n));
      });
      Object.keys(manualRanks || {}).forEach(n => {
        const row = manualRanks[n] || {};
        const display = String(row.nickname || row.displayName || row.name || '').trim();
        const key = String(row.nicknameKey || '').trim();
        const looksLikeTechnicalAlias = key && key === n && display;
        names.add(looksLikeTechnicalAlias ? display : (display || n));
      });
      Object.keys(avatarsMap || {}).forEach(n => names.add(n));
      if (myName) names.add(myName);
      if (profileUserSelect?.value) names.add(profileUserSelect.value);
      comparisonProfileUsers.forEach(name => names.add(name));
      return Array.from(names).sort(compareNatural);
    }

    function populateProfileUsers(force = false) {
      if (!profileUserSelect) return;
      const key = `${dataVersion}|${manualRanksVersion}|${avatarsVersion}|${myName}|${accessLevel}`;
      const prev = profileUserSelect.value;
      let names;
      if (!force && profileUsersCache.key === key && profileUsersCache.names.length) {
        names = [...new Set([...profileUsersCache.names, prev].filter(Boolean))];
      } else {
        names = allVoterNames();
        profileUsersCache = { key, names };
      }
      profileUserSelect.dataset.guest = accessLevel ? '0' : '1';
      if (!accessLevel) names = ['', ...new Set([...names, prev].filter(Boolean))];
      if (!names.length) {
        profileUserSelect.innerHTML = '<option value="">нет оценивших</option>';
        profileUser = '';
        return;
      }
      const currentOptionsKey = profileUserSelect.getAttribute('data-options-key') || '';
      const nextOptionsKey = key + '|' + accessLevel + '|' + names.join('¦');
      if (force || currentOptionsKey !== nextOptionsKey) {
        profileUserSelect.innerHTML = names.map(n => !n ? '<option value="">Мой профиль</option>' : `<option value="${escapeHtml(n)}">${escapeHtml(avatarFor(n))} ${escapeHtml(n)}</option>`).join('');
        profileUserSelect.setAttribute('data-options-key', nextOptionsKey);
      }
      let next = prev && names.includes(prev) ? prev : (accessLevel && myName && names.includes(myName) ? myName : names[0]);
      profileUserSelect.value = next;
      profileUser = next;
      const guest = !accessLevel && !profileUser;
      profilePanel.classList.toggle('guest-empty',guest);
      if ($('#oc-guest-profile')) $('#oc-guest-profile').hidden = !guest;
    }

    function titleMatchesAnySearch(entry, query) {
      if (!entry) return false;
      if (titleMatchesFuzzySearch(entry.title, query)) return true;
      return (entry.alternativeTitles || []).some(title => titleMatchesFuzzySearch(title, query));
    }

    function normalizedSearchValue(value) {
      return String(value ?? '').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[\p{P}\p{S}\s]+/gu,' ').trim();
    }

    function entrySearchIndex(entry) {
      let index = entrySearchIndexes.get(entry);
      if (index) return index;

      const title = normalizedSearchValue(entry.title);
      const alternatives = [entry.sameSongTitle, ...(entry.alternativeTitles || [])].filter(Boolean).map(normalizedSearchValue);
      const metadata = [
        entry.type, entry.year, SEASON_LABEL[entry.season], entry.image,
        entryIsChinese(entry) ? 'китайский' : '', entryIsMovie(entry) ? 'фильм movie' : '', entryIsShortened(entry) ? 'укороченный короткий short shortened 30sec' : '',
        ...(entry.studios || []), ...(entry.directors || []), ...(entry.performers || []), ...(entry.franchises || [])
      ].map(normalizedSearchValue).filter(Boolean);
      const wordsFor = value => Array.from(value.matchAll(/[a-zа-я0-9]+/giu), match => ({
        word: match[0],
        position: match.index || 0
      }));

      index = {
        title,
        alternatives,
        metadata,
        compact: [title, ...alternatives].map(t => t.replaceAll(' ', '')),
        titleWords: wordsFor(title),
        alternativeWords: alternatives.flatMap(wordsFor)
      };
      entrySearchIndexes.set(entry, index);
      return index;
    }

    function fuzzySearchWords(words, target) {
      if (!target || target.includes(' ') || target.length < 4) return null;
      let best = null;
      words.forEach(({ word, position }) => {
        if (!word || word[0] !== target[0] || Math.abs(word.length - target.length) > 2) return;
        const distance = levenshteinDistance(target, word);
        const allowed = target.length <= 8 ? 1 : 2;
        const ratio = 1 - distance / Math.max(target.length, word.length);
        if (distance > allowed || ratio < .78) return;
        const candidate = { distance, position };
        if (!best || candidate.distance < best.distance || (candidate.distance === best.distance && candidate.position < best.position)) best = candidate;
      });
      return best;
    }

    function entrySearchRelevance(entry, query) {
      const target = normalizedSearchValue(query);
      if (!entry || !target) return 0;
      const cached = searchRelevanceCache.get(entry);
      if (cached?.query === target) return cached.relevance;

      const index = entrySearchIndex(entry);
      const titlePosition = index.title.indexOf(target);
      const compact = target.replaceAll(' ', '');
      let relevance;
      if (titlePosition >= 0) {
        relevance = titlePosition;
      } else if (compact.length >= 3 && index.compact.some(t => t.includes(compact))) {
        relevance = 50000;
      } else {
        let bestAlternative = Infinity;
        index.alternatives.forEach(value => {
          const position = value.indexOf(target);
          if (position >= 0) bestAlternative = Math.min(bestAlternative, position);
        });
        if (bestAlternative < Infinity) {
          relevance = 100000 + bestAlternative;
        } else {
          const titleFuzzy = fuzzySearchWords(index.titleWords, target);
          if (titleFuzzy) {
            relevance = 200000 + titleFuzzy.distance * 1000 + titleFuzzy.position;
          } else {
            let bestMetadata = Infinity;
            if (target.length >= 3) {
              index.metadata.forEach(value => {
                const position = value.indexOf(target);
                if (position >= 0) bestMetadata = Math.min(bestMetadata, position);
              });
            }
            if (bestMetadata < Infinity) {
              relevance = 300000 + bestMetadata;
            } else {
              const fuzzyAlternative = fuzzySearchWords(index.alternativeWords, target);
              relevance = fuzzyAlternative
                ? 400000 + fuzzyAlternative.distance * 1000 + fuzzyAlternative.position
                : Infinity;
            }
          }
        }
      }

      searchRelevanceCache.set(entry, { query: target, relevance });
      return relevance;
    }

    function missingRequiredFields(entry) {
      const missing = [];
      if (!String(entry.title || '').trim()) missing.push('название');
      if (!String(entry.type || '').trim()) missing.push('тип');
      if (entry.year === null || entry.year === undefined || entry.year === '' || Number.isNaN(Number(entry.year))) missing.push('год');
      if (!String(entry.season || '').trim()) missing.push('сезон');
      if (!(entry.studios || []).length) missing.push('студии');
      if (!(entry.directors || []).length) missing.push('режиссёры');
      if (!(entry.performers || []).length) missing.push('исполнители');
      if (!(entry.franchises || []).length) missing.push('франшизы');
      if (!String(entry.link || '').trim()) missing.push('ссылка');
      return missing;
    }

    function missingAddFormFields(entry) {
      const missing = [];
      const hasYear = entry.year !== null && entry.year !== undefined && entry.year !== '' && !Number.isNaN(Number(entry.year));
      const hasSeason = Boolean(String(entry.season || '').trim());
      if (!String(entry.title || '').trim()) missing.push('название');
      if (!String(entry.type || '').trim()) missing.push('тип');
      if (!hasYear) missing.push('год');
      if (!hasSeason) missing.push('сезон');
      if (!(entry.directors || []).length) missing.push('режиссёр');

      const now = new Date();
      const currentOpenSeasonPoint = now.getFullYear() * 4 + Math.floor(now.getMonth() / 3);
      const seasonPoint = hasYear && hasSeason ? Number(entry.year) * 4 + SEASON_ORDER.indexOf(entry.season) : null;
      if (seasonPoint !== null && seasonPoint > currentOpenSeasonPoint) {
        return missing.length === 1 && missing[0] === 'режиссёр' ? [] : missing;
      }

      if (!(entry.studios || []).length) missing.push('студия');
      if (!(entry.performers || []).length) missing.push('исполнитель');
      if (!(entry.franchises || []).length) missing.push('франшиза');
      if (seasonPoint === null || seasonPoint < currentOpenSeasonPoint) {
        if (!String(entry.link || '').trim()) missing.push('ссылка на видео');
      }
      return missing.length === 1 && missing[0] === 'режиссёр' ? [] : missing;
    }

    function entryHasMissingRequiredFields(entry) {
      return missingRequiredFields(entry).length > 0;
    }

    function matchesScore(score, cmp, target) {
      if (!Number.isFinite(score) || !Number.isFinite(target)) return false;
      switch (cmp) {
        case '>=': return score >= target;
        case '>': return score > target;
        case '<=': return score <= target;
        case '<': return score < target;
        case '=': return Math.abs(score - target) < 0.05;
        default: return true;
      }
    }

    function myScoreFilterActive() {
      return filters === catalogFilters && myName && filters.myScoreCmp && filters.myScoreValue !== '';
    }

    function applyFilters(list) {
      const useMyScore = myScoreFilterActive();
      const myTarget = Number(String(filters.myScoreValue).replace(',', '.'));
      const myScoreFor = isPersonalScale() ? personalScoreFor : scoreFor;
      const q = normalizedSearchValue(filters.search);
      const cacheKey = list === entries ? filtersCacheKey() : '';
      if (cacheKey && filteredCache.key === cacheKey && Array.isArray(filteredCache.value)) return filteredCache.value;
      const result = list.filter(e => {
        if (q) {
          if (!Number.isFinite(entrySearchRelevance(e, q))) return false;
        }
        if (filters.type && e.type !== filters.type) return false;
        if (!entryPassesHiddenFlags(e, filters.hideChinese, filters.hideMovie, filters.hideShortened)) return false;
        if (filters.missingOnly && !entryHasMissingRequiredFields(e)) return false;
        if (!entryInMainFilterSeasonRange(e)) return false;
        if (filters.scoreCmp && String(filters.scoreValue || '').trim() !== '') {
          const target = Number(String(filters.scoreValue).replace(',', '.'));
          if (!matchesScore(avgAny(e.scores), filters.scoreCmp, target)) return false;
        }
        if (useMyScore && !matchesScore(myScoreFor(e, myName), filters.myScoreCmp, myTarget)) return false;
        if (filters.studios.length && !filters.studios.some(s => (e.studios || []).includes(s))) return false;
        if (filters.directors.length && !filters.directors.some(s => (e.directors || []).includes(s))) return false;
        if (filters.performers.length && !filters.performers.some(s => (e.performers || []).includes(s))) return false;
        if (filters.franchises.length && !filters.franchises.some(s => (e.franchises || []).includes(s))) return false;
        return true;
      });
      if (cacheKey) filteredCache = { key: cacheKey, value: result };
      return result;
    }

    function applyFiltersIgnoringType(list) {
      const oldType = filters.type;
      filters.type = '';
      const out = applyFilters(list);
      filters.type = oldType;
      return out;
    }

    function entryTimestamp(entry, fallbackIndex = 0) {
      const raw = entry ? (entry.createdAt || entry.updatedAt || '') : '';
      if (raw && typeof raw.toMillis === 'function') return raw.toMillis();
      if (raw && typeof raw.seconds === 'number') return raw.seconds * 1000;
      if (Number.isFinite(raw?.milliseconds)) return raw.milliseconds;
      if (raw instanceof Date) return raw.getTime();
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) return parsed;
      return fallbackIndex;
    }

    function applySort(list) {
      const cacheKey = `${dataVersion}|${sortMode}|${list.length}|${list === filteredCache.value ? filteredCache.key : ''}`;
      if (sortedCache.input === list && sortedCache.key === cacheKey && Array.isArray(sortedCache.value)) return sortedCache.value;
      const searchQuery = normalizedSearchValue(filters.search);
      const withScore = list.map((e, idx) => ({ e, score: avg(e.scores), ts: entryTimestamp(e, idx), relevance: searchQuery ? entrySearchRelevance(e, searchQuery) : 0 }));
      const compareSeason = (left, right, direction) => {
        const leftIndex = SEASON_ORDER.indexOf(String(left || ''));
        const rightIndex = SEASON_ORDER.indexOf(String(right || ''));
        if (leftIndex < 0 && rightIndex < 0) return 0;
        if (leftIndex < 0) return 1;
        if (rightIndex < 0) return -1;
        return (leftIndex - rightIndex) * direction;
      };
      withScore.sort((a, b) => {
        if (searchQuery && a.relevance !== b.relevance) return a.relevance - b.relevance;
        if (sortMode === 'added_desc') return (b.ts || 0) - (a.ts || 0) || compareNatural(b.e.title, a.e.title);
        if (sortMode === 'year_desc') return (b.e.year || 0) - (a.e.year || 0) || compareSeason(a.e.season, b.e.season, -1) || (b.ts || 0) - (a.ts || 0);
        if (sortMode === 'year_asc') return (a.e.year || 0) - (b.e.year || 0) || compareSeason(a.e.season, b.e.season, 1) || (b.ts || 0) - (a.ts || 0);
        if (sortMode === 'title') return compareNatural(a.e.title, b.e.title);
        if (sortMode === 'score_asc') {
          if (a.score === null && b.score === null) return (b.ts || 0) - (a.ts || 0);
          if (a.score === null) return 1;
          if (b.score === null) return -1;
          return a.score - b.score || (b.ts || 0) - (a.ts || 0);
        }
        if (a.score === null && b.score === null) return (b.ts || 0) - (a.ts || 0);
        if (a.score === null) return 1;
        if (b.score === null) return -1;
        return b.score - a.score || (b.ts || 0) - (a.ts || 0);
      });
      const result = withScore.map(x => x.e);
      sortedCache = { key: cacheKey, input: list, value: result };
      return result;
    }

    function clampPage(page, totalItems, size = PAGE_SIZE) {
      const totalPages = Math.max(1, Math.ceil(totalItems / size));
      const n = Number(page);
      return Math.max(1, Math.min(totalPages, Number.isFinite(n) ? Math.round(n) : 1));
    }

    function pageSlice(list, page, size = PAGE_SIZE) {
      const safePage = clampPage(page, list.length, size);
      const start = (safePage - 1) * size;
      return { safePage, start, items: list.slice(start, start + size), totalPages: Math.max(1, Math.ceil(list.length / size)) };
    }

    function paginationHtml(scope, page, totalItems, size = PAGE_SIZE) {
      if (totalItems <= 0) return '';
      const totalPages = Math.max(1, Math.ceil(totalItems / size));
      const safePage = clampPage(page, totalItems, size);
      const from = (safePage - 1) * size + 1;
      const to = Math.min(totalItems, safePage * size);
      return `<div class="oc-pagination" data-page-scope="${scope}">
        <button type="button" class="oc-page-btn" data-page-dir="prev" ${safePage <= 1 ? 'disabled' : ''}>← назад</button>
        <span>${from}–${to} из ${totalItems} · стр. ${safePage}/${totalPages}</span>
        <button type="button" class="oc-page-btn" data-page-dir="next" ${safePage >= totalPages ? 'disabled' : ''}>вперёд →</button>
      </div>`;
    }

    function bindPagination(container, scope, getPage, setPage, rerender) {
      if (!container) return;
      container.querySelectorAll(`[data-page-scope="${scope}"] [data-page-dir]`).forEach(btn => {
        btn.addEventListener('click', () => {
          const delta = btn.getAttribute('data-page-dir') === 'next' ? 1 : -1;
          setPage(getPage() + delta);
          rerender();
        });
      });
    }

    function renderFilterStat(filteredList) {
      if (!filterStatEl) return;
      const filterActive = myScoreFilterActive() || filters.search || filters.type || filters.fromYear || filters.toYear || filters.scoreCmp || filters.scoreValue || filters.missingOnly || filters.hideChinese || filters.hideMovie || filters.hideShortened || filters.studios.length || filters.directors.length || filters.performers.length || filters.franchises.length;
      if (!filterActive) {
        filterStatEl.classList.remove('show');
        filterStatEl.textContent = '';
        return;
      }
      const scored = filteredList.map(e => avg(e.scores)).filter(s => s !== null);
      if (!scored.length) {
        filterStatEl.textContent = `★ Средняя оценка по фильтру: нет оценок пока (${filteredList.length} трек(ов) без оценок)`;
      } else {
        const mean = scored.reduce((a, b) => a + b, 0) / scored.length;
        filterStatEl.textContent = `★ Средняя оценка по фильтру: ${formatScore(mean)} (оценено ${scored.length} из ${filteredList.length})`;
      }
      filterStatEl.classList.add('show');
    }


    function currentYear() {
      return new Date().getFullYear();
    }

    function seasonHasStarted(year, season) {
      const start = new Date(year, SEASON_START_MONTH[season], 1, 0, 0, 0, 0);
      return start <= new Date();
    }

    function isOp(entry) {
      return String(entry.type || '').toUpperCase() === 'OP';
    }

    function entryTypeMatches(entry, type) {
      return String(entry.type || '').toUpperCase() === String(type || seasonType || 'OP').toUpperCase();
    }

    function typeLabel(type) {
      return String(type || seasonType) === 'ED' ? 'ED' : 'OP';
    }

    function typeLabelRu(type) {
      return String(type || seasonType) === 'ED' ? 'эндингов' : 'опенингов';
    }

    function scoreFor(entry, name) {
      const val = valueForUserMap(entry && entry.scores, name);
      return val !== undefined ? normalizePublicScore(val) : null;
    }

    function personalScoreFor(entry, name) {
      const val = valueForUserMap(entry && entry.personalScores, name);
      return val !== undefined ? Math.max(1, Math.min(5, Math.round(Number(val)))) : null;
    }

    function songScoreFor(entry, name) {
      const val = valueForUserMap(entry && entry.songScores, name);
      return val !== undefined ? normalizePublicScore(val) : null;
    }

    function visualScoreFor(entry, name) {
      const val = valueForUserMap(entry && entry.visualScores, name);
      return val !== undefined ? normalizePublicScore(val) : null;
    }

    function ratingCommentFor(entry, name) {
      const value = valueForUserMap(entry && entry.comments, name);
      return value === undefined ? '' : String(value || '').trim();
    }

    function privateRatingCommentKey(entryId, uid) {
      return `op-ed-private-rating-comment-v1:${uid}:${entryId}`;
    }

    function removePrivateRatingComment(entryId, uid) {
      if (!uid) return;
      try { localStorage.removeItem(privateRatingCommentKey(entryId, uid)); } catch (_) {}
    }

    function ratingCommentDraft(entry) {
      const uid = currentPersonalUid();
      const publicComment = ratingCommentFor(entry, myName);
      if (publicComment || !uid) return { comment: publicComment, privateComment: false };
      try {
        const comment = localStorage.getItem(privateRatingCommentKey(entry.id, uid)) || '';
        return { comment, privateComment: Boolean(comment) };
      } catch (_) {
        return { comment: '', privateComment: false };
      }
    }

    function ratingCommentFields(prefix, draft, rows) {
      return `<label class="oc-rating-comment-field">Комментарий
        <textarea id="${prefix}-comment" maxlength="1000" rows="${rows}">${escapeHtml(draft.comment)}</textarea>
      </label>
      <label class="oc-rating-comment-private">
        <input id="${prefix}-comment-private" type="checkbox"${draft.privateComment ? ' checked' : ''}>
        <span>Только мне <small>Хранится в этом браузере</small></span>
      </label>`;
    }

    function readRatingCommentFields(modal, prefix) {
      return {
        comment: modal.querySelector(`#${prefix}-comment`).value.trim().slice(0, 1000),
        privateComment: modal.querySelector(`#${prefix}-comment-private`).checked
      };
    }

    function uncertaintyFields(entry) {
      const fields = [];
      if (entry?.uncertainPerformer) fields.push('исполнитель');
      if (entry?.uncertainDirector) fields.push('режиссёр');
      if (entry?.uncertainImage) fields.push('основное изображение');
      return fields;
    }

    function uncertaintyMarker(entry) {
      const fields = uncertaintyFields(entry);
      return fields.length ? `<span class="oc-missing-link oc-uncertain-link" title="Неуверенные данные: ${escapeHtml(fields.join(', '))}">🤔</span>` : '';
    }

    function ratingCommentEditorMarkup(prefix, draft) {
      return `<details class="oc-rating-comment-editor${draft.comment ? ' has-comment' : ''}">
        <summary>${draft.comment ? '💬 Комментарий добавлен' : '💬 Добавить комментарий'}</summary>
        ${ratingCommentFields(prefix, draft, 3)}
      </details>`;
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
        return { id, label, weight, mode, modifierRules, conditionalModifiers: normalizeConditionalModifiers(item.conditionalModifiers) };
      }).filter(row => row.label);
    }

    function normalizeCustomRatingScores(value) {
      const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
      const result = {};
      Object.entries(source).slice(0, 8).forEach(([rawId, rawValue]) => {
        const id = String(rawId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
        const score = normalizeOptionalNumber(rawValue);
        if (id && Number.isFinite(score)) result[id] = score;
      });
      return result;
    }

    function ratingModifierForScore(rules, rawScore) {
      const score = Number(rawScore);
      if (!Number.isFinite(score)) return { matched: false, value: 0 };
      const numberValue = value => Number(String(value || '').trim().replace(',', '.'));
      const rows = String(rules || '').split(/;|\n/).map(row => row.trim()).filter(Boolean);
      for (const row of rows) {
        const separator = row.lastIndexOf(':');
        if (separator <= 0) continue;
        const condition = row.slice(0, separator).trim();
        const modifier = numberValue(row.slice(separator + 1));
        if (!Number.isFinite(modifier)) continue;
        let matches = condition === '*';
        const comparison = condition.match(/^(<=|>=|<|>)\s*([+-]?\d+(?:[.,]\d+)?)$/);
        if (comparison) {
          const limit = numberValue(comparison[2]);
          matches = comparison[1] === '<=' ? score <= limit : comparison[1] === '>=' ? score >= limit : comparison[1] === '<' ? score < limit : score > limit;
        }
        const range = condition.match(/^([+-]?\d+(?:[.,]\d+)?)\s*(?:-|–|—|\.\.)\s*([+-]?\d+(?:[.,]\d+)?)$/);
        if (range) {
          const left = numberValue(range[1]);
          const right = numberValue(range[2]);
          matches = score >= Math.min(left, right) && score <= Math.max(left, right);
        } else if (!comparison && condition !== '*' && /^[+-]?\d+(?:[.,]\d+)?$/.test(condition)) {
          matches = score === numberValue(condition);
        }
        if (matches) return { matched: true, value: modifier };
      }
      return { matched: false, value: 0 };
    }

    function conditionalRatingModifier(rules, score, criterionScores, maximum) {
      if (!Number.isFinite(score) || !Number.isFinite(maximum) || maximum <= 0) return { matched: false, value: 0 };
      for (const rule of normalizeConditionalModifiers(rules)) {
        const other = criterionScores[rule.criterionId];
        if (!Number.isFinite(other) || other < rule.from || other > rule.to) continue;
        const fraction = Math.max(0, Math.min(1, score / maximum));
        return { matched: true, value: rule.min + fraction * (rule.max - rule.min) };
      }
      return { matched: false, value: 0 };
    }

    function ratingCriterionScore(input, rawValue) {
      if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') return null;
      const score = Number(String(rawValue).trim().replace(',', '.'));
      if (!Number.isFinite(score)) return null;
      const isModifier = Boolean(input?.hasAttribute?.('data-rating-modifier-rules'));
      const min = isModifier ? 0 : ratingMin();
      const max = ratingMax();
      if (score < min || score > max) return null;
      const step = scaleStep();
      return Number((Math.round(score / step) * step).toFixed(1));
    }

    function detailedRatingSettings(name = myName, rawType = 'OP') {
      const profile = dailyProfileFor(name);
      const type = String(rawType || '').toUpperCase() === 'ED' ? 'ED' : 'OP';
      const stored = profile?.detailedRatingByType?.[type];
      const source = stored && typeof stored === 'object' ? stored : null;
      const oldType = profile?.ratingCriteria?.[type];
      return {
        type,
        enabled: source ? Boolean(source.enabled) : Boolean(profile?.detailedRatingEnabled),
        songLabel: String(source?.songLabel || profile?.songScoreLabel || 'Песня').trim().slice(0, 48) || 'Песня',
        visualLabel: String(source?.visualLabel || profile?.visualScoreLabel || 'Визуал').trim().slice(0, 48) || 'Визуал',
        songWeight: Math.max(0, Math.min(100, Number(source?.songWeight ?? oldType?.songWeight ?? profile?.songScoreWeight ?? 50) || 0)),
        visualWeight: Math.max(0, Math.min(100, Number(source?.visualWeight ?? oldType?.visualWeight ?? profile?.visualScoreWeight ?? 50) || 0)),
        songMode: source?.songMode === 'modifier' ? 'modifier' : 'weight',
        visualMode: source?.visualMode === 'modifier' ? 'modifier' : 'weight',
        songModifierRules: String(source?.songModifierRules || '').trim().slice(0, 240),
        visualModifierRules: String(source?.visualModifierRules || '').trim().slice(0, 240),
        songConditionalModifiers: normalizeConditionalModifiers(source?.songConditionalModifiers),
        visualConditionalModifiers: normalizeConditionalModifiers(source?.visualConditionalModifiers),
        fields: normalizeRatingFields(source?.fields ?? profile?.ratingFields)
      };
    }

    function customScoresFor(entry, name) {
      return normalizeCustomRatingScores(valueForUserMap(entry && entry.customScores, name));
    }

    function detailedRatingMarkup(entry, prefix, songScore, visualScore) {
      if (!entry || isPersonalScale()) return '';
      const settings = detailedRatingSettings(myName, entry.type);
      if (!settings.enabled) {
        return `<div class="oc-detailed-rating-off"><span><b>Детальное оценивание ${settings.type} выключено</b><small>Дополнительные критерии для ${settings.type} скрыты</small></span><button type="button" class="oc-secondary-btn" data-open-rating-fields-settings data-rating-settings-type="${settings.type}">Настроить ${settings.type}</button></div>`;
      }
      const bounds = { min: ratingMin(), max: ratingMax(), step: scaleStep() };
      const saved = customScoresFor(entry, myName);
      const calculationHint = (mode, weight, rules, conditions) => mode === 'modifier' ? `модификатор · ${conditions?.length ? 'влияние по другому критерию' : rules || 'нет правил'}` : `вес ${weight}`;
      const calculationMin = mode => mode === 'modifier' ? 0 : bounds.min;
      const modifierLabel = mode => mode === 'modifier' ? ' class="oc-rating-modifier-field"' : '';
      const calculationAttributes = (mode, weight, rules, conditions) => mode === 'modifier'
        ? `data-rating-modifier-rules="${escapeHtml(rules || '')}" data-rating-conditional-modifiers="${escapeHtml(JSON.stringify(normalizeConditionalModifiers(conditions)))}"`
        : `data-rating-weight="${weight}"`;
      const custom = settings.fields.length ? `<div class="oc-custom-rating-inputs">${settings.fields.map(field => `<label${modifierLabel(field.mode)}>${escapeHtml(field.label)} <span class="oc-muted-inline">необяз. · ${escapeHtml(calculationHint(field.mode, field.weight, field.modifierRules, field.conditionalModifiers))}</span><input type="number" min="${calculationMin(field.mode)}" max="${bounds.max}" step="any" inputmode="decimal" value="${saved[field.id] !== undefined ? escapeHtml(formatScore(saved[field.id])) : ''}" placeholder="—" data-rating-criterion-id="${escapeHtml(field.id)}" data-custom-rating-id="${escapeHtml(field.id)}" data-custom-rating-label="${escapeHtml(field.label)}" ${calculationAttributes(field.mode, field.weight, field.modifierRules, field.conditionalModifiers)}></label>`).join('')}</div>` : '';
      return `<div class="oc-eval-parts">
        <label${modifierLabel(settings.songMode)}>${escapeHtml(settings.songLabel)} <span class="oc-muted-inline">необяз. · ${escapeHtml(calculationHint(settings.songMode, settings.songWeight, settings.songModifierRules, settings.songConditionalModifiers))}</span>
          <input id="${prefix}-song-score" data-rating-criterion-id="song" type="number" min="${calculationMin(settings.songMode)}" max="${bounds.max}" step="any" inputmode="decimal" value="${songScore !== null ? escapeHtml(formatScore(songScore)) : ''}" placeholder="—" ${calculationAttributes(settings.songMode, settings.songWeight, settings.songModifierRules, settings.songConditionalModifiers)} />
        </label>
        <label${modifierLabel(settings.visualMode)}>${escapeHtml(settings.visualLabel)} <span class="oc-muted-inline">необяз. · ${escapeHtml(calculationHint(settings.visualMode, settings.visualWeight, settings.visualModifierRules, settings.visualConditionalModifiers))}</span>
          <input id="${prefix}-visual-score" data-rating-criterion-id="visual" type="number" min="${calculationMin(settings.visualMode)}" max="${bounds.max}" step="any" inputmode="decimal" value="${visualScore !== null ? escapeHtml(formatScore(visualScore)) : ''}" placeholder="—" ${calculationAttributes(settings.visualMode, settings.visualWeight, settings.visualModifierRules, settings.visualConditionalModifiers)} />
        </label>
      </div>${custom}<div class="oc-detailed-rating-suggestion" data-detailed-rating-suggestion="${escapeHtml(prefix)}"><span data-detailed-rating-value>Заполни критерии, чтобы получить подсказку итогового балла</span><button type="button" class="oc-secondary-btn" data-detailed-rating-apply disabled>Подставить итог</button></div>`;
    }

    function bindDetailedRatingSuggestion(root, prefix) {
      const box = root?.querySelector?.(`[data-detailed-rating-suggestion="${prefix}"]`);
      const totalInput = root?.querySelector?.(`#${prefix}-score`);
      if (!box || !totalInput) return;
      const weightInputs = [...root.querySelectorAll('[data-rating-weight]')];
      const modifierInputs = [...root.querySelectorAll('[data-rating-modifier-rules]')];
      const value = box.querySelector('[data-detailed-rating-value]');
      const apply = box.querySelector('[data-detailed-rating-apply]');
      let suggested = null;
      const update = () => {
        let weightedTotal = 0;
        let usedWeight = 0;
        weightInputs.forEach(input => {
          const raw = String(input.value || '').trim();
          const score = ratingCriterionScore(input, raw);
          const weight = Math.max(0, Number(input.dataset.ratingWeight) || 0);
          if (score === null || weight <= 0) return;
          weightedTotal += score * weight;
          usedWeight += weight;
        });
        const base = usedWeight > 0 ? weightedTotal / usedWeight : null;
        const criterionScores = Object.fromEntries([...root.querySelectorAll('[data-rating-criterion-id]')].map(input => [input.dataset.ratingCriterionId, ratingCriterionScore(input, input.value)]));
        let modifierTotal = 0;
        let modifierMatches = 0;
        modifierInputs.forEach(input => {
          const raw = String(input.value || '').trim();
          const score = ratingCriterionScore(input, raw);
          if (score === null) return;
          let conditions = [];
          try { conditions = JSON.parse(input.dataset.ratingConditionalModifiers || '[]'); } catch (_) {}
          const conditional = conditionalRatingModifier(conditions, score, criterionScores, ratingMax());
          const result = conditional.matched ? conditional : ratingModifierForScore(input.dataset.ratingModifierRules, score);
          if (!result.matched) return;
          modifierTotal += result.value;
          modifierMatches += 1;
        });
        suggested = base !== null ? clampScore(base + modifierTotal) : null;
        const signedModifier = modifierTotal > 0 ? `+${formatScore(modifierTotal)}` : formatScore(modifierTotal);
        if (value) value.textContent = suggested === null
          ? 'Заполни хотя бы один критерий в режиме «Вес», чтобы получить основу'
          : `Предлагаемый итог: ${formatScore(suggested)} · основа ${formatScore(base)}${modifierMatches ? ` · модификаторы ${signedModifier}` : ''}`;
        if (apply) apply.disabled = suggested === null;
      };
      [...weightInputs, ...modifierInputs].forEach(input => input.addEventListener('input', update));
      apply?.addEventListener('click', () => {
        if (suggested === null) return;
        totalInput.value = String(suggested);
        totalInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      update();
    }

    function readDetailedRating(root, entry, prefix) {
      const settings = detailedRatingSettings(myName, entry?.type);
      if (!settings.enabled) {
        return { songScore: songScoreFor(entry, myName), visualScore: visualScoreFor(entry, myName), customScores: customScoresFor(entry, myName), error: '' };
      }
      const songInput = root?.querySelector?.(`#${prefix}-song-score`);
      const visualInput = root?.querySelector?.(`#${prefix}-visual-score`);
      const rawSong = songInput ? String(songInput.value || '').trim() : '';
      const rawVisual = visualInput ? String(visualInput.value || '').trim() : '';
      const songScore = ratingCriterionScore(songInput, rawSong);
      const visualScore = ratingCriterionScore(visualInput, rawVisual);
      const songMin = songInput?.hasAttribute('data-rating-modifier-rules') ? 0 : ratingMin();
      const visualMin = visualInput?.hasAttribute('data-rating-modifier-rules') ? 0 : ratingMin();
      if (rawSong && songScore === null) return { error: `Введите «${settings.songLabel}» от ${formatScore(songMin)} до ${formatScore(ratingMax())} или оставьте поле пустым.` };
      if (rawVisual && visualScore === null) return { error: `Введите «${settings.visualLabel}» от ${formatScore(visualMin)} до ${formatScore(ratingMax())} или оставьте поле пустым.` };
      const customScores = {};
      for (const input of root?.querySelectorAll?.('[data-custom-rating-id]') || []) {
        const raw = String(input.value || '').trim();
        if (!raw) continue;
        const score = ratingCriterionScore(input, raw);
        const label = String(input.dataset.customRatingLabel || 'Дополнительная оценка');
        const min = input.hasAttribute('data-rating-modifier-rules') ? 0 : ratingMin();
        if (score === null) return { error: `Введите «${label}» от ${formatScore(min)} до ${formatScore(ratingMax())} или оставьте поле пустым.` };
        customScores[input.dataset.customRatingId] = score;
      }
      return { songScore, visualScore, customScores, error: '' };
    }

    function hasRated(entry, name) {
      return scoreFor(entry, name) !== null;
    }

    function hasPersonalRated(entry, name) {
      return personalScoreFor(entry, name) !== null;
    }

    function entryIsChinese(entry) {
      return Boolean(entry && (entry.isChinese || entry.chinese || entry.isChina || entry.chineseOpening));
    }

    function entryIsMovie(entry) {
      return Boolean(entry && (entry.isMovie || entry.movie || entry.isFilm || entry.filmOpening));
    }

    function entryIsShortened(entry) {
      return Boolean(entry && (entry.isShortened || entry.shortened || entry.isShort || entry.short || entry.shortOpening || entry.shortenedOpening));
    }

    function normalizeContentFilterMode(mode) {
      return ['default', 'chinese', 'movie', 'shortened', 'chinese-movie', 'chinese-shortened', 'movie-shortened', 'all'].includes(mode) ? mode : 'default';
    }

    function contentFilterModeToFlags(mode) {
      const normalized = normalizeContentFilterMode(mode);
      const showChinese = normalized === 'chinese' || normalized === 'chinese-movie' || normalized === 'chinese-shortened' || normalized === 'all';
      const showMovie = normalized === 'movie' || normalized === 'chinese-movie' || normalized === 'movie-shortened' || normalized === 'all';
      const showShortened = normalized === 'shortened' || normalized === 'chinese-shortened' || normalized === 'movie-shortened' || normalized === 'all';
      return { hideChinese: !showChinese, hideMovie: !showMovie, hideShortened: !showShortened };
    }

    function contentFilterModeFromFlags(hideChinese, hideMovie, hideShortened) {
      const showChinese = !hideChinese;
      const showMovie = !hideMovie;
      const showShortened = !hideShortened;
      if (showChinese && showMovie && showShortened) return 'all';
      if (showChinese && showMovie) return 'chinese-movie';
      if (showChinese && showShortened) return 'chinese-shortened';
      if (showMovie && showShortened) return 'movie-shortened';
      if (showChinese) return 'chinese';
      if (showMovie) return 'movie';
      if (showShortened) return 'shortened';
      return 'default';
    }

    function currentContentFilterMode() {
      return contentFilterModeFromFlags(filters.hideChinese, filters.hideMovie, filters.hideShortened);
    }

    function syncContentFilterSelect() {
      if (contentFilterSelect) contentFilterSelect.value = currentContentFilterMode();
    }

    function setContentFilterMode(mode, shouldRender = true, shouldSave = true) {
      const normalizedMode = normalizeContentFilterMode(mode);
      const flags = contentFilterModeToFlags(normalizedMode);
      filters.hideChinese = flags.hideChinese;
      filters.hideMovie = flags.hideMovie;
      filters.hideShortened = flags.hideShortened;
      seasonHideChinese = flags.hideChinese;
      seasonHideMovie = flags.hideMovie;
      seasonHideShortened = flags.hideShortened;
      syncContentFilterSelect();
      if (shouldSave) saveContentFilterMode(normalizedMode);
      if (!shouldRender) return;
      if (activeTab === 'chart') chartPage = 1;
      profileTopPage = { OP: 1, ED: 1 };
      allRatingsPage = 1;
      render();
      if (activeTab === 'profile') renderProfile();
      if (activeTab === 'season') renderSeasonViews();
    }

    function entryPassesHiddenFlags(entry, hideChinese, hideMovie, hideShortened) {
      if (hideChinese && entryIsChinese(entry)) return false;
      if (hideMovie && entryIsMovie(entry)) return false;
      if (hideShortened && entryIsShortened(entry)) return false;
      return true;
    }

    function dailyDateKeyFromDate(date) {
      return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    }

    function dailyDateFromKey(key) {
      const parts = String(key || '').split('-').map(Number);
      return parts.length === 3 && parts.every(Number.isFinite) ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])) : null;
    }

    function dailyShiftKey(key, days) {
      const date = dailyDateFromKey(key);
      if (!date) return '';
      date.setUTCDate(date.getUTCDate() + Number(days || 0));
      return dailyDateKeyFromDate(date);
    }

    function dailyClock(now = new Date()) {
      const msk = new Date(now.getTime() + DAILY_MSK_OFFSET_HOURS * 3600000);
      const today = dailyDateKeyFromDate(msk);
      const released = msk.getUTCHours() >= DAILY_RELEASE_HOUR;
      return { msk, today, released, key: released ? today : dailyShiftKey(today, -1), nextKey: released ? dailyShiftKey(today, 1) : today };
    }

    function dailyProfileFor(name = myName) {
      const safe = manualUserSafeKey(name);
      return firebaseUserProfiles.find(row => {
        const display = String(row.nickname || row.displayName || row.name || '').trim();
        const key = String(row.nicknameKey || row.id || '').trim();
        return manualSameUser(display, name) || key === safe;
      }) || null;
    }

    function rateLaterIdsFor(name = myName) {
      const profile = dailyProfileFor(name);
      return Array.from(new Set((Array.isArray(profile?.rateLaterIds) ? profile.rateLaterIds : []).map(String).filter(Boolean)));
    }

    async function toggleRateLaterEntry(entryId) {
      if (!myName || !currentPersonalUid()) throw new Error('Для очереди войди в личный аккаунт.');
      const id = String(entryId || '');
      if (!id || !entriesById.has(id)) return false;
      const ids = new Set(rateLaterIdsFor(myName));
      const added = !ids.has(id);
      if (added) ids.add(id); else ids.delete(id);
      await saveDailyProfilePatch({ rateLaterIds: [...ids].slice(-500) });
      publishAppData('rate-later-saved');
      return added;
    }

    async function removeRateLaterEntry(entryId) {
      const ids = rateLaterIdsFor(myName);
      const id = String(entryId || '');
      if (!ids.includes(id)) return false;
      await saveDailyProfilePatch({ rateLaterIds: ids.filter(value => value !== id) });
      publishAppData('rate-later-saved');
      return true;
    }

    function rerateIdsFor(name = myName) {
      const profile = dailyProfileFor(name);
      return Array.from(new Set((Array.isArray(profile?.rerateIds) ? profile.rerateIds : []).map(String).filter(Boolean)));
    }

    async function setRerateEntry(entryId, active) {
      if (!myName || !currentPersonalUid()) throw new Error('Для списка переоценки войди в личный аккаунт.');
      const id = String(entryId || '');
      if (!id || !entriesById.has(id)) return false;
      const ids = new Set(rerateIdsFor(myName));
      const alreadyActive = ids.has(id);
      if (active) ids.add(id); else ids.delete(id);
      if (alreadyActive === Boolean(active)) return alreadyActive;
      await saveDailyProfilePatch({ rerateIds: [...ids].slice(-500) });
      publishAppData('rerate-list-saved');
      return Boolean(active);
    }

    async function toggleRerateEntry(entryId) {
      const id = String(entryId || '');
      return setRerateEntry(id, !rerateIdsFor(myName).includes(id));
    }

    async function removeRerateEntry(entryId) {
      const id = String(entryId || '');
      if (!rerateIdsFor(myName).includes(id)) return false;
      await setRerateEntry(id, false);
      return true;
    }

    function normalizeDailySettings(raw = {}) {
      return {
        enabled: Boolean(raw.enabled),
        type: ['OP', 'ED', 'both'].includes(raw.type) ? raw.type : 'both',
        fromYear: String(raw.fromYear || ''),
        fromSeason: SEASON_ORDER.includes(raw.fromSeason) ? raw.fromSeason : 'winter',
        toYear: String(raw.toYear || ''),
        toSeason: SEASON_ORDER.includes(raw.toSeason) ? raw.toSeason : 'fall',
        enabledAt: String(raw.enabledAt || ''),
        firstRequiredKey: String(raw.firstRequiredKey || ''),
        optionalKey: String(raw.optionalKey || ''),
        publicCalendar: Boolean(raw.publicCalendar),
        count: [10, 12, 15].includes(Number(raw.count)) ? Number(raw.count) : 10,
        selectionMode: ['random', 'balanced', 'diverse', 'coverage'].includes(raw.selectionMode) ? raw.selectionMode : 'random'
      };
    }

    function dailySeasonPoint(entry) {
      const year = Number(entry?.year);
      const season = SEASON_ORDER.indexOf(String(entry?.season || ''));
      return Number.isFinite(year) && season >= 0 ? year * 4 + season : null;
    }

    function dailyEntryHasUserScore(entry, name) {
      return hasRated(entry, name) || hasPersonalRated(entry, name);
    }

    function dailyEligibleEntries(settings, name = myName, includeRated = false) {
      const from = settings.fromYear ? Number(settings.fromYear) * 4 + SEASON_ORDER.indexOf(settings.fromSeason) : null;
      const to = settings.toYear ? Number(settings.toYear) * 4 + SEASON_ORDER.indexOf(settings.toSeason) : null;
      return entries.filter(entry => {
        if (settings.type !== 'both' && entry.type !== settings.type) return false;
        const point = dailySeasonPoint(entry);
        if (point === null) return false;
        if (from !== null && point < from) return false;
        if (to !== null && point > to) return false;
        if (!includeRated && dailyEntryHasUserScore(entry, name)) return false;
        return true;
      });
    }

    function dailyHash(text) {
      let hash = 2166136261;
      const source = String(text || '');
      for (let i = 0; i < source.length; i += 1) { hash ^= source.charCodeAt(i); hash = Math.imul(hash, 16777619); }
      return hash >>> 0;
    }

    function dailyAssignmentFor(name, key, settings, savedIds = null, progressedIds = null) {
      const candidates = dailyEligibleEntries(settings, name);
      const count = Math.max(10, Math.min(15, Number(settings.count) || 10));
      if (candidates.length < count) return [];
      const seed = `${manualUserSafeKey(name)}|${key}|${settings.type}|${settings.fromYear}|${settings.fromSeason}|${settings.toYear}|${settings.toSeason}|${settings.selectionMode}|${count}`;
      const shuffled = candidates.slice().sort((a, b) => dailyHash(`${seed}|${a.id}`) - dailyHash(`${seed}|${b.id}`));

      function balancedRows() {
        if (settings.type !== 'both') return shuffled;
        const op = shuffled.filter(entry => entry.type === 'OP');
        const ed = shuffled.filter(entry => entry.type === 'ED');
        const result = [];
        let opIndex = 0;
        let edIndex = 0;
        while (result.length < shuffled.length && (opIndex < op.length || edIndex < ed.length)) {
          if (opIndex < op.length) result.push(op[opIndex++]);
          if (edIndex < ed.length) result.push(ed[edIndex++]);
        }
        return result;
      }

      function diverseRows() {
        const pool = shuffled.slice();
        const result = [];
        const usedFranchises = new Map();
        const usedYears = new Map();
        while (pool.length) {
          let bestIndex = 0;
          let bestPenalty = Infinity;
          pool.forEach((entry, index) => {
            const franchises = (entry.franchises || []).map(value => String(value).toLowerCase());
            const franchisePenalty = franchises.reduce((sum, value) => sum + (usedFranchises.get(value) || 0) * 5, 0);
            const year = String(entry.year || '');
            const yearPenalty = (usedYears.get(year) || 0) * 2;
            const typePenalty = result.length && result[result.length - 1].type === entry.type ? 1 : 0;
            const penalty = franchisePenalty + yearPenalty + typePenalty;
            if (penalty < bestPenalty) { bestPenalty = penalty; bestIndex = index; }
          });
          const [chosen] = pool.splice(bestIndex, 1);
          result.push(chosen);
          (chosen.franchises || []).forEach(value => {
            const key = String(value).toLowerCase();
            usedFranchises.set(key, (usedFranchises.get(key) || 0) + 1);
          });
          const year = String(chosen.year || '');
          usedYears.set(year, (usedYears.get(year) || 0) + 1);
        }
        return result;
      }

      function coverageRows() {
        const totals = new Map();
        const rated = new Map();
        dailyEligibleEntries(settings, name, true).forEach(entry => {
          const group = `${entry.type}|${entry.year}|${entry.season}`;
          totals.set(group, (totals.get(group) || 0) + 1);
          if (dailyEntryHasUserScore(entry, name)) rated.set(group, (rated.get(group) || 0) + 1);
        });
        return shuffled.slice().sort((a, b) => {
          const aKey = `${a.type}|${a.year}|${a.season}`;
          const bKey = `${b.type}|${b.year}|${b.season}`;
          const aRatio = (rated.get(aKey) || 0) / Math.max(1, totals.get(aKey) || 0);
          const bRatio = (rated.get(bKey) || 0) / Math.max(1, totals.get(bKey) || 0);
          return aRatio - bRatio || dailyHash(`${seed}|${a.id}`) - dailyHash(`${seed}|${b.id}`);
        });
      }

      const ordered = settings.selectionMode === 'balanced'
        ? balancedRows()
        : settings.selectionMode === 'diverse'
          ? diverseRows()
          : settings.selectionMode === 'coverage'
            ? coverageRows()
            : shuffled;

      if (Array.isArray(savedIds) && savedIds.length) {
        const progressed = new Set(Array.isArray(progressedIds) ? progressedIds.map(String) : []);
        const eligibleIds = new Set(candidates.map(entry => String(entry.id)));
        const saved = savedIds.map(String).filter(id => entriesById.has(id));
        const kept = saved.filter(id => progressed.has(id) || (eligibleIds.has(id) && !dailyEntryHasUserScore(entriesById.get(id), name))).slice(0, count);
        const used = new Set(kept);
        const refill = ordered.filter(entry => !used.has(String(entry.id))).slice(0, Math.max(0, count - kept.length));
        return kept.concat(refill.map(entry => String(entry.id)));
      }
      return ordered.slice(0, count).map(entry => String(entry.id));
    }

    function trimDailyMap(value, limit = 62) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      const keys = Object.keys(value).sort().slice(-limit);
      return Object.fromEntries(keys.map(key => [key, value[key]]));
    }

    async function saveDailyProfilePatch(patch) {
      if (!myName) return;
      const owner = myName;
      const uid = requirePersonalUid();
      const compactPatch = { ...patch };
      ['dailyAssignments', 'dailyProgress', 'dailyCompleted'].forEach(key => {
        if (compactPatch[key]) compactPatch[key] = trimDailyMap(compactPatch[key]);
      });
      patch = compactPatch;
      const ext = await getExtendedDb();
      if (currentPersonalUid() !== uid) throw new Error('Аккаунт изменился.');
      const safe = manualUserSafeKey(owner);
      const write = ext.setDoc(ext.doc(ext.db, 'userProfiles', safe), {
        nickname: owner,
        nicknameKey: safe,
        avatar: myAvatar,
        ...patch,
        updatedAt: ext.serverTimestamp()
      }, { merge: true });
      const result = await awaitWriteConfirmation(write);
      if (result.pending) void write.catch(error => {
        if (currentPersonalUid() === uid) setStatus('Не удалось отправить изменения профиля.', true);
        console.error(error);
      });
      if (currentPersonalUid() !== uid) return result;
      const existing = dailyProfileFor(owner);
      if (existing) Object.assign(existing, patch);
      else firebaseUserProfiles.push({ id: safe, nickname: owner, nicknameKey: safe, avatar: myAvatar, ...patch });
      return result;
    }

    function dailyCurrentState(name = myName) {
      const profile = dailyProfileFor(name);
      const settings = normalizeDailySettings(profile?.dailySettings || {});
      const clock = dailyClock();
      const assignments = profile?.dailyAssignments && typeof profile.dailyAssignments === 'object' ? profile.dailyAssignments : {};
      const progress = profile?.dailyProgress && typeof profile.dailyProgress === 'object' ? profile.dailyProgress : {};
      const completed = profile?.dailyCompleted && typeof profile.dailyCompleted === 'object' ? profile.dailyCompleted : {};
      const ids = settings.enabled ? dailyAssignmentFor(name, clock.key, settings, assignments[clock.key], progress[clock.key]) : [];
      const required = Boolean(settings.enabled && settings.firstRequiredKey && clock.key >= settings.firstRequiredKey);
      const offered = required || settings.optionalKey === clock.key;
      return { profile, settings, clock, assignments, completed, ids, required, offered, available: offered && ids.length >= settings.count, done: Boolean(completed[clock.key]) };
    }

    async function saveDailySettingsFromPanel() {
      if (!ensureNickname()) return;
      const old = normalizeDailySettings(dailyProfileFor(myName)?.dailySettings || {});
      const clock = dailyClock();
      let fromYear = String($('#oc-daily-from-year')?.value || '');
      let toYear = String($('#oc-daily-to-year')?.value || '');
      let fromSeason = String($('#oc-daily-from-season')?.value || 'winter');
      let toSeason = String($('#oc-daily-to-season')?.value || 'fall');
      if (fromYear && toYear && Number(fromYear) * 4 + SEASON_ORDER.indexOf(fromSeason) > Number(toYear) * 4 + SEASON_ORDER.indexOf(toSeason)) {
        [fromYear, toYear] = [toYear, fromYear];
        [fromSeason, toSeason] = [toSeason, fromSeason];
      }
      const firstStart = !old.enabled;
      const settings = {
        enabled: true,
        type: String($('#oc-daily-type')?.value || 'both'),
        fromYear, fromSeason, toYear, toSeason,
        count: Number($('#oc-daily-count')?.value || 10),
        selectionMode: String($('#oc-daily-selection-mode')?.value || 'random'),
        enabledAt: old.enabledAt || new Date().toISOString(),
        firstRequiredKey: old.firstRequiredKey || clock.nextKey,
        optionalKey: old.optionalKey || (clock.released ? clock.key : ''),
        publicCalendar: Boolean($('#oc-daily-public')?.checked)
      };
      await saveDailyProfilePatch({ dailySettings: settings });
      setStatus(firstStart ? 'Ежедневная оценка подключена ✓' : 'Настройки ежедневной оценки сохранены ✓');
      renderDailyProfilePanel();
      refreshDailyUi();
    }

    async function unsubscribeFromDaily() {
      if (!ensureNickname()) return;
      const old = normalizeDailySettings(dailyProfileFor(myName)?.dailySettings || {});
      if (!old.enabled) return;
      if (!window.confirm('Отписаться от ежедневной оценки? Новые дейлики и уведомления больше не будут появляться.')) return;
      await saveDailyProfilePatch({
        dailySettings: {
          ...old,
          enabled: false,
          enabledAt: '',
          firstRequiredKey: '',
          optionalKey: ''
        }
      });
      dailyActiveKey = '';
      if (dailyToast) dailyToast.classList.add('hidden');
      setStatus('Ежедневная оценка отключена.');
      renderDailyProfilePanel();
      refreshDailyUi();
    }

    async function startDailyRating(key = dailyClock().key) {
      if (!ensureNickname()) return;
      // Generating a new daily queue needs the full eligible pool, only on demand.
      await ensureOpeningsWatcher(firebaseDbInstance);
      const profile = dailyProfileFor(myName);
      const settings = normalizeDailySettings(profile?.dailySettings || {});
      if (!settings.enabled) { switchTab('profile'); setStatus('Сначала подключи ежедневную оценку в своём профиле.', true); return; }
      const assignments = { ...(profile?.dailyAssignments || {}) };
      const progressMap = { ...(profile?.dailyProgress || {}) };
      const progressed = new Set(Array.isArray(progressMap[key]) ? progressMap[key].map(String) : []);
      let ids = dailyAssignmentFor(myName, key, settings, assignments[key], [...progressed]);
      if (ids.length < settings.count) { setStatus(`Под выбранные критерии нашлось меньше ${settings.count} песен — дейлик сегодня не сформировался.`, true); return; }
      const savedIds = Array.isArray(assignments[key]) ? assignments[key].map(String) : [];
      if (savedIds.length !== ids.length || savedIds.some((id, index) => id !== ids[index])) {
        assignments[key] = ids;
        await saveDailyProfilePatch({ dailyAssignments: assignments });
      }
      seasonQueue = ids.filter(id => !progressed.has(String(id))).map(id => entriesById.get(String(id))).filter(Boolean);
      if (!seasonQueue.length) { await finalizeDaily(key); return; }
      dailyActiveKey = key;
      evaluatorMode = 'daily';
      seasonQueueIndex = 0;
      localStorage.setItem(DAILY_DISMISSED_KEY, `${manualUserSafeKey(myName)}|${key}`);
      if (dailyToast) dailyToast.classList.add('hidden');
      renderEvaluator();
    }

    async function markDailyEntryDone(entryId) {
      if (!dailyActiveKey) return;
      const profile = dailyProfileFor(myName) || {};
      const progress = { ...(profile.dailyProgress || {}) };
      const ids = new Set(Array.isArray(progress[dailyActiveKey]) ? progress[dailyActiveKey].map(String) : []);
      ids.add(String(entryId));
      progress[dailyActiveKey] = [...ids];
      await saveDailyProfilePatch({ dailyProgress: progress });
    }

    async function finalizeDaily(key) {
      const profile = dailyProfileFor(myName) || {};
      const assigned = Array.isArray(profile.dailyAssignments?.[key]) ? profile.dailyAssignments[key].map(String) : [];
      const progressed = new Set(Array.isArray(profile.dailyProgress?.[key]) ? profile.dailyProgress[key].map(String) : []);
      if (!assigned.length || !assigned.every(id => progressed.has(id))) {
        setStatus('Дейлик пока не завершён: пропущенные песни можно оценить через колокольчик.', true);
        refreshDailyUi();
        return;
      }
      const completed = { ...(profile.dailyCompleted || {}), [key]: new Date().toISOString() };
      await saveDailyProfilePatch({ dailyCompleted: completed });
      setStatus('Ежедневная оценка завершена ✓');
      refreshDailyUi();
      if (activeTab === 'profile') renderDailyProfilePanel();
    }

    function dailyYearOptions(selected, emptyText) {
      const years = Array.from(new Set(entries.map(entry => Number(entry.year)).filter(Number.isFinite))).sort((a, b) => a - b);
      return `<option value="">${escapeHtml(emptyText)}</option>${years.map(year => `<option value="${year}" ${String(selected) === String(year) ? 'selected' : ''}>${year}</option>`).join('')}`;
    }

    function dailySeasonOptions(selected) {
      return SEASON_ORDER.map(season => `<option value="${season}" ${season === selected ? 'selected' : ''}>${escapeHtml(SEASON_LABEL[season])}</option>`).join('');
    }

    function dailyCalendarHtml(name, settings, profile) {
      const now = dailyClock();
      const currentMsk = now.msk;
      if (!dailyCalendarMonth) dailyCalendarMonth = new Date(Date.UTC(currentMsk.getUTCFullYear(), currentMsk.getUTCMonth(), 1));
      const year = dailyCalendarMonth.getUTCFullYear();
      const month = dailyCalendarMonth.getUTCMonth();
      const firstWeekday = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
      const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const completed = profile?.dailyCompleted || {};
      const assignments = profile?.dailyAssignments || {};
      const eligible = dailyEligibleEntries(settings, name, true).length >= 10;
      const cells = Array.from({ length:firstWeekday }, () => '<div class="oc-daily-day empty"></div>');
      for (let day = 1; day <= days; day += 1) {
        const key = dailyDateKeyFromDate(new Date(Date.UTC(year, month, day)));
        let cls = '';
        let mark = '';
        if (completed[key]) { cls = 'done'; mark = '✓'; }
        else if (settings.firstRequiredKey && key >= settings.firstRequiredKey && key < now.key && (Array.isArray(assignments[key]) ? assignments[key].length >= 10 : eligible)) { cls = 'missed'; mark = '×'; }
        else if (key === now.key && settings.firstRequiredKey && key >= settings.firstRequiredKey && eligible) { cls = 'pending'; mark = '•'; }
        cells.push(`<div class="oc-daily-day ${cls}"><span>${day}</span><strong>${mark}</strong></div>`);
      }
      const monthName = new Intl.DateTimeFormat('ru-RU', { month:'long', year:'numeric', timeZone:'UTC' }).format(dailyCalendarMonth);
      return `<div class="oc-daily-calendar-wrap"><div class="oc-daily-calendar-head"><button class="oc-daily-calendar-nav" data-daily-month="-1">←</button><strong>${escapeHtml(monthName)}</strong><button class="oc-daily-calendar-nav" data-daily-month="1">→</button></div><div class="oc-daily-calendar">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day => `<div class="oc-daily-calendar-weekday">${day}</div>`).join('')}${cells.join('')}</div></div>`;
    }

    function renderDailyProfilePanel() {
      if (!dailyPanel) return;
      const viewed = profileUser || myName;
      const profile = dailyProfileFor(viewed);
      const settings = normalizeDailySettings(profile?.dailySettings || {});
      const own = Boolean(myName && manualSameUser(viewed, myName));
      const maySeeCalendar = own || settings.publicCalendar;
      if (!own && (!settings.enabled || !maySeeCalendar)) { dailyPanel.classList.add('hidden'); dailyPanel.innerHTML = ''; return; }
      dailyPanel.classList.remove('hidden');
      const state = own ? dailyCurrentState(myName) : null;
      const todayButton = own && settings.enabled && state.available && !state.done
        ? `<button type="button" class="oc-addbtn" id="oc-daily-start-today">Пройти текущий дейлик (${state.ids.length})</button>` : '';
      const unsubscribeButton = settings.enabled ? '<button type="button" class="oc-soft-btn" id="oc-daily-unsubscribe">Отписаться от дейлика</button>' : '';
      const settingsHtml = own ? `<div class="oc-daily-settings"><label class="wide">Что оцениваем<select id="oc-daily-type"><option value="both" ${settings.type === 'both' ? 'selected' : ''}>Опенинги и эндинги</option><option value="OP" ${settings.type === 'OP' ? 'selected' : ''}>Только опенинги</option><option value="ED" ${settings.type === 'ED' ? 'selected' : ''}>Только эндинги</option></select></label><label>Количество<select id="oc-daily-count"><option value="10" ${settings.count === 10 ? 'selected' : ''}>10 треков</option><option value="12" ${settings.count === 12 ? 'selected' : ''}>12 треков</option><option value="15" ${settings.count === 15 ? 'selected' : ''}>15 треков</option></select></label><label class="wide">Способ отбора<select id="oc-daily-selection-mode"><option value="random" ${settings.selectionMode === 'random' ? 'selected' : ''}>Случайный</option><option value="balanced" ${settings.selectionMode === 'balanced' ? 'selected' : ''}>Баланс OP и ED</option><option value="diverse" ${settings.selectionMode === 'diverse' ? 'selected' : ''}>Разные годы и франшизы</option><option value="coverage" ${settings.selectionMode === 'coverage' ? 'selected' : ''}>Закрывать пробелы каталога</option></select></label><label>Начальный год<select id="oc-daily-from-year">${dailyYearOptions(settings.fromYear, 'С самого раннего')}</select></label><label>Начальный сезон<select id="oc-daily-from-season">${dailySeasonOptions(settings.fromSeason)}</select></label><label>Конечный год<select id="oc-daily-to-year">${dailyYearOptions(settings.toYear, 'По самый поздний')}</select></label><label>Конечный сезон<select id="oc-daily-to-season">${dailySeasonOptions(settings.toSeason)}</select></label><label class="wide"><span>Видимость календаря</span><span><input id="oc-daily-public" type="checkbox" ${settings.publicCalendar ? 'checked' : ''}> показывать календарь всем в моём профиле</span></label></div><div class="oc-daily-actions"><button type="button" class="oc-addbtn" id="oc-daily-save-settings">${settings.enabled ? 'Сохранить настройки' : 'Запустить ежедневную оценку'}</button>${todayButton}${unsubscribeButton}</div>` : '';
      dailyPanel.innerHTML = `<div class="oc-daily-head"><div><div class="oc-section-label">ежедневная оценка</div><h3>${own ? 'Твой дейлик' : `Календарь · ${escapeHtml(viewed)}`}</h3><div class="oc-hint">Новый набор появляется ежедневно в 18:00 МСК. Количество и способ отбора настраиваются отдельно; уже оценённые треки в набор не попадают.</div></div></div>${settingsHtml}${settings.enabled && maySeeCalendar ? dailyCalendarHtml(viewed, settings, profile) : ''}`;
      $('#oc-daily-save-settings')?.addEventListener('click', () => saveDailySettingsFromPanel().catch(error => { console.error(error); setStatus('Не удалось сохранить настройки дейлика.', true); }));
      $('#oc-daily-start-today')?.addEventListener('click', () => startDailyRating().catch(error => { console.error(error); setStatus('Не удалось открыть дейлик.', true); }));
      $('#oc-daily-unsubscribe')?.addEventListener('click', () => unsubscribeFromDaily().catch(error => { console.error(error); setStatus('Не удалось отключить дейлик.', true); }));
      dailyPanel.querySelectorAll('[data-daily-month]').forEach(button => button.addEventListener('click', () => { dailyCalendarMonth.setUTCMonth(dailyCalendarMonth.getUTCMonth() + Number(button.dataset.dailyMonth)); renderDailyProfilePanel(); }));
    }

    function refreshDailyUi() {
      if (!dailyBellDot || !dailyToast) return;
      const state = dailyCurrentState(myName);
      const pending = Boolean(myName && state.required && state.available && !state.done);
      dailyBellDot.classList.toggle('hidden', !pending);
      const dismissal = `${manualUserSafeKey(myName)}|${state.clock.key}`;
      const dismissed = localStorage.getItem(DAILY_DISMISSED_KEY) === dismissal;
      if (pending && !dismissed) {
        dailyToast.innerHTML = `<button class="oc-daily-toast-close" type="button" aria-label="Закрыть">×</button><h3>Твой новый дейлик готов</h3><p>${state.ids.length} песен ждут ежедневной оценки. Уведомление больше не появится до следующего обновления в 18:00 МСК.</p><button class="oc-addbtn" type="button" data-daily-toast-start>Пройти дейлик</button>`;
        dailyToast.classList.remove('hidden');
        dailyToast.querySelector('.oc-daily-toast-close')?.addEventListener('click', () => { localStorage.setItem(DAILY_DISMISSED_KEY, dismissal); dailyToast.classList.add('hidden'); });
        dailyToast.querySelector('[data-daily-toast-start]')?.addEventListener('click', () => startDailyRating().catch(console.error));
      } else dailyToast.classList.add('hidden');
      if (activeTab === 'profile') renderDailyProfilePanel();
      if (dailyRefreshTimer) clearTimeout(dailyRefreshTimer);
      const nextRelease = new Date(`${state.clock.nextKey}T15:00:02.000Z`).getTime();
      dailyRefreshTimer = setTimeout(refreshDailyUi, Math.max(1000, Math.min(2147483647, nextRelease - Date.now())));
    }

    function entryPassesSeasonVisibility(entry) {
      return entryPassesHiddenFlags(entry, seasonHideChinese, seasonHideMovie, seasonHideShortened);
    }

    function openingListForSeason(year, season, type = seasonType) {
      return entries
        .filter(e => entryTypeMatches(e, type) && Number(e.year) === Number(year) && e.season === season && entryPassesSeasonVisibility(e))
        .sort((a, b) => compareNatural(a.title, b.title));
    }

    function openingQueueForSeason(year, season, type = seasonType) {
      return entries
        .filter(e => entryTypeMatches(e, type) && Number(e.year) === Number(year) && e.season === season && entryPassesSeasonVisibility(e) && !hasRated(e, myName))
        .sort((a, b) => compareNatural(a.title, b.title));
    }

    function personalOpeningQueueForSeason(year, season, type = seasonType) {
      return entries
        .filter(e => entryTypeMatches(e, type) && Number(e.year) === Number(year) && e.season === season && entryPassesSeasonVisibility(e) && !hasPersonalRated(e, myName))
        .sort((a, b) => compareNatural(a.title, b.title));
    }

    function previousSeasonFor(year, season) {
      const idx = SEASON_ORDER.indexOf(season);
      if (idx === -1) return null;
      const prevIdx = idx === 0 ? SEASON_ORDER.length - 1 : idx - 1;
      const prevYear = idx === 0 ? Number(year) - 1 : Number(year);
      if (prevYear < 1990) return null;
      const prevSeason = SEASON_ORDER[prevIdx];
      return seasonHasStarted(prevYear, prevSeason) ? { year: prevYear, season: prevSeason } : null;
    }

    function goToPreviousSeason() {
      if (!selectedSeason) return;
      const prev = previousSeasonFor(selectedSeason.year, selectedSeason.season);
      if (!prev) return;
      selectedSeason = prev;
      expandedYear = prev.year;
      renderSeasonViews();
    }

    function imgHtml(entry, className) {
      const fallback = entry && entry.type ? escapeHtml(entry.type) : 'OP';
      const title = escapeHtml(entry && entry.title ? entry.title : 'видео');
      const source = entry.image || entry.fallbackImage;
      const imageBlock = source
        ? `<div class="${className} oc-image-loading"><img class="oc-track-image"${coverPositionAttribute(entry)} loading="lazy" decoding="async" src="${escapeHtml(normalizeUrl(source))}" data-fallback="${escapeHtml(normalizeUrl(entry.fallbackImage || ''))}" alt="${title}"></div>`
        : `<div class="${className}">${fallback}</div>`;
      if (!entry.link) return imageBlock;
      return `<a class="oc-image-link" data-shot-title="${title}" data-track-id="${escapeHtml(String(entry.id))}" data-track-type="${entry.type === 'ED' ? 'ED' : 'OP'}" href="${escapeHtml(normalizeUrl(entry.link))}" target="_blank" rel="noopener noreferrer" title="Открыть видео: ${title}">${imageBlock}</a>`;
    }


    function entryYearSeasonTag(entry) {
      return entry && entry.year ? `<span class="oc-yr-tag">${entry.year}${entry.season ? ' · ' + SEASON_LABEL[entry.season] : ''}</span>` : '';
    }

    function metricLabel(metric) {
      if (metric === 'song') return 'песня';
      if (metric === 'visual') return 'визуал';
      return 'общая';
    }

    function metricScoreFor(entry, user, metric) {
      if (metric === 'song') return songScoreFor(entry, user);
      if (metric === 'visual') return visualScoreFor(entry, user);
      return scoreFor(entry, user);
    }

    function ratedListForMetric(user, list, metric) {
      return list
        .map(e => ({ entry: e, score: metricScoreFor(e, user, metric || 'total') }))
        .filter(r => r.score !== null);
    }


    function eventBasketAccessKey(name) {
      return String(name || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/gi, '');
    }

    function eventBasketCanAdd() {
      return isAdmin();
    }

    function loadEventBasket() {
      return firebaseEventBasket && typeof firebaseEventBasket === 'object' ? firebaseEventBasket : {};
    }

    function saveEventBasket(data) {
      firebaseEventBasket = data && typeof data === 'object' ? data : {};
    }

    async function saveEventBasketSeasonToFirebase(key, seasonState) {
      try {
        const ext = await getExtendedDb();
        const payload = {
          ...seasonState,
          key: String(key),
          updatedAt: ext.serverTimestamp()
        };
        await ext.setDoc(ext.doc(ext.db, 'eventBasket', String(key)), payload, { merge: true });
        firebaseEventBasket[String(key)] = { ...payload, updatedAtLocal: seasonState.updatedAtLocal || new Date().toISOString() };
        firebaseEventBasketLoaded = true;
        return true;
      } catch (e) {
        console.error('eventBasket save failed', e);
        setStatus('Не удалось сохранить корзину ивентов.', true);
        alert('Не удалось сохранить корзину ивентов.');
        return false;
      }
    }

    function basketSeasonKeyForEntry(entry) {
      if (entry?.type === 'ED') {
        const period = ['winter', 'spring'].includes(String(entry.season || '')) ? 'h1' : 'h2';
        return `ending_${Number(entry.year) || ''}_${period}`;
      }
      return `${Number(entry.year) || ''}_${String(entry.season || '')}`;
    }

    function eventBasketHas(entry) {
      if (!entry || !entry.id) return false;
      const state = loadEventBasket()[basketSeasonKeyForEntry(entry)];
      if (!state) return false;
      const id = String(entry.id);
      const buckets = state.buckets || {};
      return ['unassigned', 'guaranteed', 'variable'].some(name => Array.isArray(buckets[name]) && buckets[name].map(String).includes(id));
    }

    async function toggleEntryInEventBasket(entry) {
      if (!entry || !entry.id) return;
      if (!['OP', 'ED'].includes(entry.type)) return;
      if (!entry.year || !entry.season) { setStatus('У трека должны быть указаны год и сезон.', true); return; }
      const data = loadEventBasket();
      const key = basketSeasonKeyForEntry(entry);
      const current = data[key] || {};
      const buckets = current.buckets || {};
      const id = String(entry.id);
      const nextBuckets = {
        unassigned: Array.isArray(buckets.unassigned) ? buckets.unassigned.map(String).filter(Boolean) : [],
        guaranteed: Array.isArray(buckets.guaranteed) ? buckets.guaranteed.map(String).filter(Boolean) : [],
        variable: Array.isArray(buckets.variable) ? buckets.variable.map(String).filter(Boolean) : []
      };
      const wasInBasket = ['unassigned','guaranteed','variable'].some(name => nextBuckets[name].includes(id));
      if (wasInBasket) {
        Object.keys(nextBuckets).forEach(name => {
          nextBuckets[name] = nextBuckets[name].filter(openingId => openingId !== id);
        });
      } else {
        nextBuckets.unassigned.push(id);
      }
      data[key] = {
        ...current,
        key,
        year: Number(entry.year),
        season: String(entry.season),
        eventKind: entry.type === 'ED' ? 'ending-year' : 'opening-year',
        type: entry.type,
        period: entry.type === 'ED' ? (['winter', 'spring'].includes(String(entry.season)) ? 'h1' : 'h2') : '',
        target: Number(current.target) || 15,
        buckets: nextBuckets,
        updatedAtLocal: new Date().toISOString()
      };
      const savedToFirebase = await saveEventBasketSeasonToFirebase(key, data[key]);
      if (savedToFirebase) {
        saveEventBasket(data);
        setStatus(`${wasInBasket ? 'Убрано из' : 'Добавлено в'} корзину ивентов: ${entry.title}`);
      }
      renderSeasonViews();
    }

    function renderUnifiedEntryCard(entry, opts = {}) {
      const rankLabel = opts.rankLabel !== undefined ? opts.rankLabel : '';
      const rankClass = opts.rankClass || '';
      const scoreText = opts.scoreText !== undefined ? opts.scoreText : visibleAverageMarkup(entry);
      const scoreSub = opts.scoreSub ? `<span class="oc-season-score-sub">${escapeHtml(opts.scoreSub)}</span>` : '';
      const controlsHtml = opts.controlsHtml ? `<div class="oc-card-actions">${opts.controlsHtml}</div>` : '';
      const className = opts.className ? ` ${opts.className}` : '';
      const metaLines = [];
      const fields = opts.fields || ['studios', 'directors', 'performers', 'franchises'];
      if (fields.includes('studios') && entry.studios && entry.studios.length) metaLines.push(`<span class="oc-meta-key">студия:</span> ${entityFilterValuesMarkup('studios', entry.studios)}`);
      if (fields.includes('directors') && entry.directors && entry.directors.length) metaLines.push(`<span class="oc-meta-key">режиссёр:</span> ${entityFilterValuesMarkup('directors', entry.directors)}`);
      if (fields.includes('performers') && entry.performers && entry.performers.length) metaLines.push(`<span class="oc-meta-key">исполнитель:</span> ${entityFilterValuesMarkup('performers', entry.performers)}`);
      if (fields.includes('franchises') && entry.franchises && entry.franchises.length) metaLines.push(`<span class="oc-meta-key">франшиза:</span> ${entityFilterValuesMarkup('franchises', entry.franchises)}`);
      if (opts.showImageLink && entry.image) metaLines.push(`<span class="oc-meta-key">картинка:</span> <a href="${escapeHtml(normalizeUrl(entry.image))}" target="_blank" rel="noopener noreferrer">открыть ↗</a>`);
      if (opts.showTrackLink && entry.link) metaLines.push(`<a href="${escapeHtml(normalizeUrl(entry.link))}" target="_blank" rel="noopener noreferrer">ссылка ↗</a>`);
      const extraHtml = opts.extraHtml || '';
      const votesHtml = opts.votesHtml || '';
      const notesHtml = opts.notes && entry.notes ? `<div class="oc-notes">${escapeHtml(entry.notes)}</div>` : '';
      const missingFields = missingRequiredFields(entry);
      const missing = opts.showMissingLink === false ? '' : (missingFields.length ? `<span class="oc-missing-link" title="Не заполнено: ${escapeHtml(missingFields.join(', '))}">😡</span>` : '');
      const uncertain = opts.showMissingLink === false ? '' : uncertaintyMarker(entry);
      const sameSongBadge = entry.sameSongGroupId && entry.sameSongTitle ? `<span class="oc-yr-tag" title="Связано с другими версиями этой песни">одна песня: ${escapeHtml(entry.sameSongTitle)}</span>` : '';
      const flagBadges = `${entryIsChinese(entry) ? '<span class="oc-yr-tag">Китай</span>' : ''}${entryIsMovie(entry) ? '<span class="oc-yr-tag">фильм</span>' : ''}${entryIsShortened(entry) ? '<span class="oc-yr-tag">укор.</span>' : ''}${sameSongBadge}`;
      return `<div class="oc-season-op oc-unified-card${className}${myName && tierScoreForEntry(entry,myName) != null ? ' rated' : ''}" data-kind="${entry.type === 'ED' ? 'ED' : 'OP'}" data-id="${escapeHtml(entry.id)}">
        <div class="oc-rank ${rankClass}">${rankLabel}</div>
        ${imgHtml(entry, 'oc-season-thumb')}
        <div class="oc-info">
          <div class="oc-name-row">
            <span class="oc-name${opts.preview ? '' : ' oc-clickable-title'}" ${opts.preview ? '' : `data-action="open-card" data-id="${escapeHtml(entry.id)}"`}>${escapeHtml(entry.title)}</span>
            <span class="oc-type-tag ${entry.type}">${entry.type}</span>
            ${entryYearSeasonTag(entry)}
            ${missing}${uncertain}
            ${flagBadges}${animeLinks(entry)}
            ${videoStatus(entry)}
            ${isAdmin() && entry.coverHasCredits ? '<span class="oc-yr-tag" data-credit-tag>Обложка с титрами</span>' : ''}
          </div>
          ${metaLines.map(l => `<div class="oc-meta oc-meta-line">${l}</div>`).join('')}
          ${notesHtml}
          ${extraHtml}
          ${votesHtml}
        </div>
        <div class="oc-season-score">${scoreText}${scoreSub}</div>
        ${controlsHtml}
      </div>`;
    }

    function entityFilterValuesMarkup(kind, values) {
      return (values || []).filter(Boolean).map((value, index) =>
        `${index ? '<span class="oc-entity-filter-separator">, </span>' : ''}<button type="button" class="oc-entity-filter-value" data-entity-filter-kind="${escapeHtml(kind)}" data-entity-filter-value="${escapeHtml(value)}">${escapeHtml(value)}</button>`
      ).join('');
    }

    function applyEntityCardFilter(kind, value) {
      if (!['studios', 'directors', 'performers', 'franchises'].includes(kind) || !value) return;
      filters = catalogFilters;
      filters.search = '';
      filters.type = '';
      filters.fromYear = '';
      filters.fromSeason = 'winter';
      filters.toYear = '';
      filters.toSeason = 'fall';
      filters.scoreCmp = '';
      filters.scoreValue = '';
      filters.myScoreCmp = '';
      filters.myScoreValue = '';
      filters.missingOnly = false;
      filters.studios = [];
      filters.directors = [];
      filters.performers = [];
      filters.franchises = [];
      filters[kind] = [value];
      chartPage = 1;
      closeCardModal();
      switchTab('chart');
      catalogRestorePending = false;
      persistFilterStates();
      populateFilterOptions();
      syncFilterControls();
      render();
      document.querySelector('#oc-main-panel .oc-filterbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function renderSeasonViews() {
      document.querySelectorAll('.oc-season-type-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.seasonType === seasonType));
      syncContentFilterSelect();
      renderSeasonBrowser();
      renderSeasonList();
    }

    function renderSeasonBrowser() {
      if (!seasonYearsEl) return;
      const nowYear = currentYear();
      if (expandedYear > nowYear) expandedYear = nowYear;
      let html = '';
      for (let year = nowYear; year >= 1990; year--) {
        const yearCount = entries.filter(e => entryTypeMatches(e, seasonType) && Number(e.year) === year).length;
        const isOpen = Number(expandedYear) === year;
        html += `<div class="oc-year-block">
          <button class="oc-year-btn ${isOpen ? 'active' : ''}" data-season-year="${year}">
            <span>${year}</span><span class="oc-year-count">${yearCount} ${typeLabel(seasonType)}</span>
          </button>`;
        if (isOpen) {
          html += '<div class="oc-season-buttons">';
          SEASON_ORDER.forEach(season => {
            const started = seasonHasStarted(year, season);
            const count = openingListForSeason(year, season).length;
            const unrated = myName ? openingQueueForSeason(year, season).length : count;
            const personalUnrated = myName ? personalOpeningQueueForSeason(year, season).length : count;
            const rateUnrated = isPersonalScale() ? personalUnrated : unrated;
            const done = Boolean(myName && count > 0 && rateUnrated === 0);
            const isActive = selectedSeason && Number(selectedSeason.year) === year && selectedSeason.season === season;
            const right = started ? `${count} ${typeLabel(seasonType)} · ${rateUnrated} без оценки` : '<span class="oc-soon">Скоро будет</span>';
            const check = done ? `<span class="oc-season-check" title="Все ${seasonType} сезона оценены с текущего ника">✓</span>` : '';
            const rateText = isPersonalScale() ? (rateUnrated === 0 ? 'Проставлено' : 'Оценить сезон') : (done ? 'Оценено' : 'Оценить сезон');
            const rateButton = started && count
              ? `<button type="button" class="oc-season-rate-mini" data-season-rate="1" data-year="${year}" data-season="${season}" ${myName && rateUnrated === 0 ? 'disabled' : ''}>${rateText}</button>`
              : '';
            html += `<div class="oc-season-row">
              <button type="button" class="oc-season-select ${isActive ? 'active' : ''} ${done ? 'done' : ''}" data-season-select="1" data-year="${year}" data-season="${season}" ${started ? '' : 'disabled'}>
                <span class="oc-season-label">${check}<span>${SEASON_LABEL[season]}</span></span>
                <span class="oc-season-right">${right}</span>
              </button>
              ${rateButton}
            </div>`;
          });
          html += '</div>';
        }
        html += '</div>';
      }
      seasonYearsEl.innerHTML = html;
    }

    function renderSeasonList() {
      if (!seasonListEl || !seasonTitleEl || !seasonSubtitleEl || !seasonRateBtn) return;
      if (!selectedSeason) {
        seasonTitleEl.textContent = 'Выберите год и сезон';
        seasonSubtitleEl.textContent = 'Список лет идёт от актуального года до 1990. Будущие сезоны помечаются как «Скоро будет».';
        seasonRateBtn.disabled = true;
        if (seasonRateAllBtn) {
          seasonRateAllBtn.disabled = true;
          seasonRateAllBtn.textContent = 'Переоценить сезон';
        }
        if (seasonPrevBtn) seasonPrevBtn.disabled = true;
        if (seasonTierBtn) seasonTierBtn.disabled = true;
        seasonRateBtn.textContent = 'Оценить сезон';
        seasonListEl.innerHTML = '<div class="oc-empty">Нажмите на год слева, затем выберите сезон.</div>';
        return;
      }
      const { year, season } = selectedSeason;
      const list = openingListForSeason(year, season);
      const queue = myName ? openingQueueForSeason(year, season) : list;
      const personalQueue = myName ? personalOpeningQueueForSeason(year, season) : list;
      const activeQueue = isPersonalScale() ? personalQueue : queue;
      const ratedCount = myName ? list.filter(entry => {
        const value = isPersonalScale() ? personalScoreFor(entry, myName) : scoreFor(entry, myName);
        return value !== null;
      }).length : 0;
      seasonTitleEl.textContent = `${SEASON_LABEL[season]} ${year}`;
      seasonSubtitleEl.textContent = myName
        ? (isPersonalScale()
          ? `${typeLabel(seasonType)}: ${list.length}. Публично не оценено: ${queue.length}. Без отметки: ${personalQueue.length}.`
          : `${typeLabel(seasonType)}: ${list.length}. Не оценено с ника «${myName}»: ${queue.length}.`)
        : `${typeLabel(seasonType)}: ${list.length}. Чтобы скрывать уже оценённые, введите ник справа сверху.`;
      seasonRateBtn.disabled = !list.length || Boolean(myName && activeQueue.length === 0);
      if (seasonRateAllBtn) {
        seasonRateAllBtn.disabled = !ratedCount;
        seasonRateAllBtn.textContent = ratedCount ? `Переоценить сезон · ${ratedCount}` : 'Переоценить сезон';
      }
      if (seasonPrevBtn) seasonPrevBtn.disabled = !previousSeasonFor(year, season);
      if (seasonTierBtn) seasonTierBtn.disabled = !list.length;
      seasonRateBtn.textContent = isPersonalScale()
        ? (myName && list.length && activeQueue.length === 0 ? 'Проставлено ✓' : 'Оценить сезон')
        : (myName && list.length && queue.length === 0 ? 'Сезон оценён ✓' : 'Оценить сезон');
      if (!list.length) {
        seasonListEl.innerHTML = `<div class="oc-empty">В этом сезоне пока нет добавленных ${typeLabel(seasonType)}.</div>`;
        return;
      }
      seasonListEl.innerHTML = `<div class="oc-season-op-list">${list.map((entry, idx) => {
        const score = avg(entry.scores);
        const myScore = isPersonalScale() ? personalScoreFor(entry, myName) : scoreFor(entry, myName);
        const myScoreText = myScore !== null ? (isPersonalScale() ? formatFiveScore(myScore) : formatScore(myScore)) : '';
        const scoreText = visibleAverageMarkup(entry, score);
        const extraHtml = myScore !== null ? `<div class="oc-rated-mark">Твоя оценка: ${escapeHtml(myScoreText)}</div>` : '';
        const basketButton = eventBasketCanAdd() && ['OP', 'ED'].includes(entry.type)
          ? `<button type="button" class="oc-season-re-rate oc-basket-add-btn" data-basket-add="${entry.id}">${eventBasketHas(entry) ? 'В корзине ✓' : 'Добавить в корзину'}</button>`
          : '';
        const rerateActive = rerateIdsFor(myName).includes(String(entry.id));
        const rerateButton = myName && myScore !== null
          ? `<button type="button" class="oc-season-re-rate oc-rerate-flag${rerateActive ? ' active' : ''}" data-season-rerate-toggle="${entry.id}" aria-pressed="${rerateActive}">${rerateActive ? '⚑ На переоценке ✓' : '⚐ На переоценку'}</button>`
          : '';
        const controlsHtml = `${basketButton}${rerateButton}<button type="button" class="oc-season-re-rate" data-op-rate="${entry.id}">${myScore !== null ? 'Переоценить' : 'Оценить'}</button>`;
        return renderUnifiedEntryCard(entry, {
          rankLabel: idx + 1,
          scoreText,
          scoreSub: 'средняя',
          fields: ['performers'],
          extraHtml,
          controlsHtml,
          className: 'season-card'
        });
      }).join('')}</div>`;
    }


    const ENTITY_ALBUM_META = {
      studios: { title: 'Студии', one: 'студию', field: 'studios', icon: '🎬' },
      performers: { title: 'Исполнители', one: 'исполнителя', field: 'performers', icon: '🎙️' },
      directors: { title: 'Режиссёры', one: 'режиссёра', field: 'directors', icon: '🎞️' },
      franchises: { title: 'Франшизы', one: 'франшизу', field: 'franchises', icon: '✨' }
    };
    const ENTITY_MIN_TRACKS = 3;

    function normalizedEntityValue(value) {
      return String(value || '').trim().toLocaleLowerCase('ru');
    }

    let entityIndexVersion = -1;
    let entityEntryIndex = new Map();
    let entityEligibleCache = new Map();
    let entityProgressCache = new Map();
    let entityProgressKey = '';
    let entityCreateOptionsKey = '';
    let entityCardDataVersion = 0;
    let entityListCache = { key: '', cards: [] };
    const entityBatchStates = new WeakMap();

    function ensureEntityIndex() {
      if (entityIndexVersion === dataVersion) return;
      const index = new Map();
      for (const [type, meta] of Object.entries(ENTITY_ALBUM_META)) index.set(type, new Map());
      for (const entry of entries) {
        for (const [type, meta] of Object.entries(ENTITY_ALBUM_META)) {
          const groups = index.get(type);
          const seen = new Set();
          for (const raw of entry[meta.field] || []) {
            const key = normalizedEntityValue(raw);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            if (!groups.has(key)) groups.set(key, { value: String(raw).trim(), entries: [] });
            groups.get(key).entries.push(entry);
          }
        }
      }
      entityEntryIndex = index;
      entityIndexVersion = dataVersion;
      entityEligibleCache.clear();
    }

    function entriesForEntity(type, value) {
      ensureEntityIndex();
      return entityEntryIndex.get(type)?.get(normalizedEntityValue(value))?.entries || [];
    }

    // Preserve existing image/card nodes when another page is appended.
    function renderEntityBatch(container, key, items, scope, renderRow, emptyHtml, wrapperClass = '') {
      const previous = entityBatchStates.get(container);
      if (previous?.key === key && previous.count <= items.length && previous.root.isConnected) {
        previous.root.querySelector(`[data-progressive-more="${scope}"]`)?.remove();
        previous.root.insertAdjacentHTML('beforeend', items.slice(previous.count).map((item, index) => renderRow(item, previous.count + index)).join(''));
        previous.count = items.length;
        return previous.root;
      }
      container.innerHTML = items.length
        ? (wrapperClass ? `<div class="${wrapperClass}">${items.map(renderRow).join('')}</div>` : items.map(renderRow).join(''))
        : emptyHtml;
      const root = wrapperClass && items.length ? container.firstElementChild : container;
      entityBatchStates.set(container, { key, count: items.length, root });
      return root;
    }

    function entityHasRating(entry) {
      return isPersonalScale() ? hasPersonalRated(entry, myName) : hasRated(entry, myName);
    }

    function entityOwnScore(entry) {
      const value = isPersonalScale() ? personalScoreFor(entry, myName) : scoreFor(entry, myName);
      if (value === null || value === undefined || value === '') return null;
      return Number.isFinite(Number(value)) ? Number(value) : null;
    }

    function entityReleasePoint(entry) {
      const seasonOrder = { winter: 0, spring: 1, summer: 2, fall: 3 };
      const year = Number(entry?.year);
      const season = seasonOrder[entry?.season];
      return Number.isFinite(year) && season !== undefined ? year * 4 + season : null;
    }

    function compareEntityTracks(a, b, mode) {
      const titleDiff = compareNatural(a?.title, b?.title);
      if (mode === 'title_desc') return -titleDiff;
      if (mode === 'date_desc' || mode === 'date_asc') {
        const aPoint = entityReleasePoint(a);
        const bPoint = entityReleasePoint(b);
        if (aPoint === null && bPoint !== null) return 1;
        if (bPoint === null && aPoint !== null) return -1;
        if (aPoint !== bPoint) return mode === 'date_desc' ? bPoint - aPoint : aPoint - bPoint;
      }
      if (mode === 'score_desc' || mode === 'score_asc') {
        const aScore = entityOwnScore(a);
        const bScore = entityOwnScore(b);
        if (aScore === null && bScore !== null) return 1;
        if (bScore === null && aScore !== null) return -1;
        if (aScore !== bScore) return mode === 'score_desc' ? bScore - aScore : aScore - bScore;
      }
      if (mode === 'unrated') {
        const ratingDiff = Number(entityHasRating(a)) - Number(entityHasRating(b));
        if (ratingDiff) return ratingDiff;
      }
      return titleDiff;
    }

    function entityCardProgress(card, period = 'all') {
      const context = `${dataVersion}|${myName}|${ratingScale}`;
      if (entityProgressKey !== context) {
        entityProgressKey = context;
        entityProgressCache.clear();
      }
      const key = `${period}::${card.type}::${normalizedEntityValue(card.value)}`;
      if (entityProgressCache.has(key)) return entityProgressCache.get(key);
      const entries = entriesForEntity(card.type, card.value);
      const related = period === 'all' ? entries : entries.filter(e =>
        String(e.year) === period && (e.type === 'OP' || e.type === 'ED'));
      const rated = related.filter(entityHasRating).length;
      const progress = { related, rated, complete: related.length >= (period === 'all' ? ENTITY_MIN_TRACKS : 1) && rated === related.length };
      entityProgressCache.set(key, progress);
      return progress;
    }

    function eligibleEntityValues(type) {
      ensureEntityIndex();
      if (!entityEligibleCache.has(type)) {
        const groups = entityEntryIndex.get(type) || new Map();
        entityEligibleCache.set(type, [...groups.values()]
          .filter(group => group.entries.length >= ENTITY_MIN_TRACKS)
          .sort((a, b) => compareNatural(a.value, b.value))
          .map(group => ({ value: group.value, count: group.entries.length })));
      }
      return entityEligibleCache.get(type);
    }

    function resetEntityAlbumFilters() {
      entityFiltersExpanded = false;
      entityCardRenderLimit = 40;
      entityTrackRenderLimit = 30;
      if (entitySearchInput) entitySearchInput.value = '';
      if (entityTrackTypeSelect) entityTrackTypeSelect.value = '';
      if (entityTrackSortSelect) entityTrackSortSelect.value = 'title_asc';
      if (entityFromYearSelect) entityFromYearSelect.value = '';
      if (entityFromSeasonSelect) entityFromSeasonSelect.value = '';
      if (entityToYearSelect) entityToYearSelect.value = '';
      if (entityToSeasonSelect) entityToSeasonSelect.value = '';
      if (entityProgressSelect) entityProgressSelect.value = '';
      activeEntityFilteredEntries = [];
      if (entityTracksEl) { entityTracksEl.replaceChildren(); entityBatchStates.delete(entityTracksEl); }
    }

    let syncRankings;
    function renderEntityAlbums() {
      if (!entityPanel) return;
      syncRankings ||= mountRankings(entityPanel, entityCardProgress, (entry, type) => {
        if (type === 'performers') return songScoreFor(entry, myName);
        if (type === 'directors') return visualScoreFor(entry, myName);
        return entityOwnScore(entry);
      }, normalizeUrl, () => {
        entityCardRenderLimit = 40;
        entityTrackRenderLimit = 30;
        for (const field of [entityFromYearSelect, entityFromSeasonSelect, entityToYearSelect, entityToSeasonSelect]) field.value = '';
        renderEntityAlbums();
      });
      const detailed = ['performers','directors'].includes(activeEntityType);
      const period = syncRankings(myName ? JSON.stringify([currentPersonalUid(), myName]) : '',
        activeEntityType, firebaseEntityCards, firebaseEntityCards.find(c=>c.id === activeEntityCardId),
        detailed ? 10 : ratingMax());
      const meta = ENTITY_ALBUM_META[activeEntityType] || ENTITY_ALBUM_META.studios;
      const albumQuery = normalizedEntityValue(entityAlbumSearchInput?.value);
      const albumSort = String(entityAlbumSortSelect?.value || 'title');
      entityCreateForm.classList.toggle('hidden', Boolean(activeEntityCardId) || !isCatalogAdmin());
      entityBackBtn.classList.toggle('hidden',!activeEntityCardId);
      entityBackBtn.textContent = activeEntityCardId ? '← Ко всем альбомам' : '← На главную';
      entityGridEl.classList.toggle('hidden', Boolean(activeEntityCardId));
      entityAlbumTools?.classList.toggle('hidden', Boolean(activeEntityCardId));
      entityFiltersEl.classList.toggle('hidden', !activeEntityCardId);
      entityFiltersEl.classList.toggle('is-expanded', Boolean(activeEntityCardId && entityFiltersExpanded));
      if (entityFiltersToggle) {
        entityFiltersToggle.setAttribute('aria-expanded', entityFiltersExpanded ? 'true' : 'false');
        entityFiltersToggle.innerHTML = (entityFiltersExpanded ? 'Скрыть фильтры <span aria-hidden="true">⌃</span>' : 'Показать фильтры <span aria-hidden="true">⌄</span>');
      }
      entityTracksEl.classList.toggle('hidden', !activeEntityCardId);
      if (!activeEntityCardId && entityTracksEl.childNodes.length) {
        entityTracksEl.replaceChildren();
        entityBatchStates.delete(entityTracksEl);
      }

      if (activeEntityCardId) {
        const card = firebaseEntityCards.find(item => item.id === activeEntityCardId);
        if (!card) { activeEntityCardId = ''; renderEntityAlbums(); return; }
        const progress = entityCardProgress(card, period);
        entityTitleEl.textContent = card.value;
        entitySubtitleEl.textContent = progress.rated + ' из ' + progress.related.length + ' оценено';
        const search = normalizedEntityValue(entitySearchInput.value);
        const trackType = entityTrackTypeSelect.value;
        const fromYear = entityFromYearSelect.value;
        const fromSeason = entityFromSeasonSelect.value;
        const toYear = entityToYearSelect.value;
        const toSeason = entityToSeasonSelect.value;
        const progressFilter = entityProgressSelect.value;
        const trackSort = String(entityTrackSortSelect?.value || 'title_asc');
        const years = uniqueSorted(progress.related.map(entry => entry.year ? String(entry.year) : '')).sort((a, b) => Number(b) - Number(a));
        entityFromYearSelect.innerHTML = '<option value="">С начала</option>' + years.map(value =>
          '<option value="' + escapeHtml(value) + '"' + (value === fromYear ? ' selected' : '') + '>' + escapeHtml(value) + '</option>'
        ).join('');
        entityToYearSelect.innerHTML = '<option value="">По настоящее время</option>' + years.map(value =>
          '<option value="' + escapeHtml(value) + '"' + (value === toYear ? ' selected' : '') + '>' + escapeHtml(value) + '</option>'
        ).join('');
        const seasonOrder = { winter: 0, spring: 1, summer: 2, fall: 3 };
        const fromPoint = fromYear ? Number(fromYear) * 4 + (seasonOrder[fromSeason] ?? 0) : Number.NEGATIVE_INFINITY;
        const toPoint = toYear ? Number(toYear) * 4 + (seasonOrder[toSeason] ?? 3) : Number.POSITIVE_INFINITY;
        const rangeStart = Math.min(fromPoint, toPoint);
        const rangeEnd = Math.max(fromPoint, toPoint);
        const filtered = progress.related.filter(entry => {
          if (search && !normalizedEntityValue([entry.title, ...(entry.performers || []), ...(entry.directors || []), ...(entry.studios || []), ...(entry.franchises || [])].join(' ')).includes(search)) return false;
          if (trackType && entry.type !== trackType) return false;
          const entryYear = Number(entry.year);
          const entrySeason = seasonOrder[entry.season];
          if ((fromYear || toYear) && (!Number.isFinite(entryYear) || entrySeason === undefined)) return false;
          const entryPoint = entryYear * 4 + entrySeason;
          if (entryPoint < rangeStart || entryPoint > rangeEnd) return false;
          const rated = entityHasRating(entry);
          return progressFilter === 'rated' ? rated : progressFilter === 'unrated' ? !rated : true;
        }).sort((a, b) => compareEntityTracks(a, b, trackSort));
        activeEntityFilteredEntries = filtered;
        entityRateAllBtn.disabled = !filtered.length;
        const visibleTracks = filtered.slice(0, entityTrackRenderLimit);
        const trackKey = JSON.stringify([dataVersion, myName, ratingScale, activeEntityCardId, period, search, trackType, fromYear, fromSeason, toYear, toSeason, progressFilter, trackSort]);
        const trackRoot = renderEntityBatch(entityTracksEl, trackKey, visibleTracks, 'entity-tracks', (entry, index) =>
          renderUnifiedEntryCard(entry, {
            rankLabel: index + 1,
            className: entityHasRating(entry) ? 'oc-entity-track-rated' : '',
            controlsHtml: '<button class="oc-secondary-btn" type="button" data-entity-rate="' + escapeHtml(entry.id) + '">' + (entityHasRating(entry) ? 'Изменить оценку' : 'Оценить') + '</button>'
          })
        , '<div class="oc-empty">По этим фильтрам треков нет.</div>', 'oc-entity-track-list');
        trackRoot.insertAdjacentHTML('beforeend', progressiveMoreMarkup('entity-tracks', visibleTracks.length, filtered.length));
        installProgressiveAutoload(entityTracksEl, 'entity-tracks', () => {
          entityTrackRenderLimit += 30;
          renderEntityAlbums();
        });
        return;
      }

      const listKey = JSON.stringify([dataVersion, entityCardDataVersion, myName, ratingScale, activeEntityType, period, albumQuery, albumSort]);
      if (entityListCache.key !== listKey) {
        const cards = firebaseEntityCards.filter(card => card.type === activeEntityType)
          .filter(card => !albumQuery || normalizedEntityValue(card.value).includes(albumQuery))
          .map(card => ({ card, progress: entityCardProgress(card, period) }))
          .filter(row => period === 'all' || row.progress.related.length)
          .sort((a, b) => {
            if (albumSort === 'unfinished') {
              const completeDiff = Number(a.progress.complete) - Number(b.progress.complete);
              if (completeDiff) return completeDiff;
            } else if (albumSort === 'progress') {
              const aRatio = a.progress.related.length ? a.progress.rated / a.progress.related.length : 0;
              const bRatio = b.progress.related.length ? b.progress.rated / b.progress.related.length : 0;
              if (aRatio !== bRatio) return aRatio - bRatio;
            } else if (albumSort === 'tracks' && a.progress.related.length !== b.progress.related.length) {
              return b.progress.related.length - a.progress.related.length;
            }
            return compareNatural(a.card.value, b.card.value);
          })
          .map(row => row.card);
        entityListCache = { key: listKey, cards };
      }
      const cards = entityListCache.cards;
      if (isCatalogAdmin()) {
        const existing = new Set(firebaseEntityCards.filter(card => card.type === activeEntityType).map(card => normalizedEntityValue(card.value)));
        const optionsKey = `${dataVersion}|${activeEntityType}|${[...existing].sort().join('¦')}`;
        if (entityCreateOptionsKey !== optionsKey) {
          entityCreateOptionsKey = optionsKey;
          const selectedValue = entityValueSelect.value;
          entityValueSelect.innerHTML = '<option value="">Выберите ' + meta.one + ' (минимум ' + ENTITY_MIN_TRACKS + ' трека)</option>' +
            eligibleEntityValues(activeEntityType).filter(item => !existing.has(normalizedEntityValue(item.value)))
              .map(item => '<option value="' + escapeHtml(item.value) + '">' + escapeHtml(item.value) + ' · ' + item.count + '</option>').join('');
          entityValueSelect.value = selectedValue;
        }
      }
      entityTitleEl.textContent = meta.title;
      entitySubtitleEl.textContent = period !== 'all' ? `Опенинги и эндинги за ${period} год · Альбомов: ${cards.length}` : 'Альбомы с треками из каталога. Создать новый можно для объекта, у которого есть минимум ' + ENTITY_MIN_TRACKS + ' трека.';
      const visibleCards = cards.slice(0, entityCardRenderLimit);
      const gridKey = `${listKey}|${isCatalogAdmin()}`;
      const gridRoot = renderEntityBatch(entityGridEl, gridKey, visibleCards, 'entity-cards', card => {
        const progress = entityCardProgress(card, period);
        return '<article class="oc-entity-card' + (progress.complete ? ' complete' : '') + '" data-entity-open="' + escapeHtml(card.id) + '">' +
          '<div class="oc-entity-cover">' + (card.image ? '<img src="' + escapeHtml(normalizeUrl(card.image)) + '" alt="" loading="lazy" />' : '<span>' + meta.icon + '</span>') + '</div>' +
          '<div class="oc-entity-card-body"><h3>' + escapeHtml(card.value) + '</h3><p>' + progress.rated + ' из ' + progress.related.length + ' оценено</p>' +
          '<div class="oc-entity-progressbar"><i style="width:' + (progress.related.length ? Math.round(progress.rated / progress.related.length * 100) : 0) + '%"></i></div>' +
          (progress.complete ? '<span class="oc-entity-done">Всё просмотрено ✓</span>' : '') +
          (isCatalogAdmin() ? '<button class="oc-entity-edit" type="button" data-entity-edit="' + escapeHtml(card.id) + '" title="Редактировать альбом" aria-label="Редактировать альбом">✎</button>' : '') +
          (isCatalogAdmin() ? '<button class="oc-entity-delete" type="button" data-entity-delete="' + escapeHtml(card.id) + '" aria-label="Удалить альбом">×</button>' : '') +
          '</div></article>';
      }, `<div class="oc-empty">${albumQuery ? 'По этому запросу альбомов не найдено.' : period !== 'all' ? `За ${period} год нет опенингов и эндингов.` : 'Альбомов пока нет.'}</div>`);
      gridRoot.insertAdjacentHTML('beforeend', progressiveMoreMarkup('entity-cards', visibleCards.length, cards.length));
      installProgressiveAutoload(entityGridEl, 'entity-cards', () => {
        entityCardRenderLimit += 40;
        renderEntityAlbums();
      });
    }

    function startEntityRating() {
      const card = firebaseEntityCards.find(item => item.id === activeEntityCardId);
      if (!card || !ensureNickname()) return;
      const related = activeEntityFilteredEntries.slice();
      const remaining = related.filter(entry => !entityHasRating(entry));
      const queue = (remaining.length ? remaining : related).slice();
      if (!queue.length) return;
      startPersistentRatingQueue(queue, 'entity', card.value, {
        entityType: activeEntityType,
        entityId: activeEntityCardId,
        scale: ratingScale
      });
    }

    async function saveEntityAlbum(event) {
      event.preventDefault();
      if (!isCatalogAdmin()) return;
      const value = entityValueSelect.value;
      const image = String(entityImageInput.value || '').trim();
      if (!value || !image) { setStatus('Выберите объект и добавьте ссылку на обложку.', true); return; }
      try {
        await window.OPED_DB.saveEntityCard({ type: activeEntityType, value, image });
        entityCreateForm.reset();
        setStatus('Альбом создан ✓');
      } catch (error) {
        console.error(error);
        setStatus('Не удалось создать альбом. Проверьте доступ Firebase.', true);
      }
    }

    function saveCatalogPosition() {
      if (activeTab !== 'chart' || catalogRestorePending) return;
      catalogPosition = { page: chartPage, y: Math.max(0, window.scrollY) };
      try { sessionStorage.setItem(catalogPositionKey, JSON.stringify(catalogPosition)); } catch (_) {}
    }

    window.addEventListener('pagehide', () => {
      persistFilterStates();
      saveCatalogPosition();
    });

    window.addEventListener('oped:route-ready', event => {
      if (event.detail?.tab !== 'chart' || !catalogRestorePending) return;
      requestAnimationFrame(() => {
        if (activeTab !== 'chart' || !catalogRestorePending) return;
        catalogRestorePending = false;
        window.scrollTo({ top: catalogPosition.y, behavior: 'instant' });
      });
    });

    function switchTab(tab) {
      if (CATALOG_ADMIN_WORKSPACE && tab !== 'chart' && !(tab.startsWith('entity-') && Object.hasOwn(ENTITY_ALBUM_META, tab.slice(7)))) return;
      if (!['chart','profile'].includes(tab) && !requireAccount()) return;
      if (tab !== activeTab) {
        saveCatalogPosition();
        if (tab === 'chart') catalogRestorePending = true;
      }
      activeTab = tab;
      const rankingNav = document.querySelector('.ab-ranking');
      if (rankingNav) {
        rankingNav.hidden = !['top100','stats'].includes(tab);
        rankingNav.querySelectorAll('button').forEach(b=>b.classList.toggle('active', b.dataset.rank===tab));
      }
      document.querySelectorAll('[data-entity-home]').forEach(button => {
        const selected = tab === 'entity-' + button.dataset.entityHome;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
      });
      filters = tab === 'profile' ? profileFilters : catalogFilters;
      syncFilterControls();
      document.querySelectorAll('.oc-tab-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
      mainPanel.classList.toggle('hidden', tab !== 'chart');
      profilePanel.classList.toggle('hidden', tab !== 'profile');
      if (reratingPanel) reratingPanel.classList.toggle('hidden', tab !== 'rerating');
      if (discoveryPanel) discoveryPanel.classList.toggle('hidden', tab !== 'discovery');
      if (top100Panel) top100Panel.classList.toggle('hidden', tab !== 'top100');
      seasonPanel.classList.toggle('hidden', tab !== 'season');
      if (tierPanel) tierPanel.classList.toggle('hidden', tab !== 'tier');
      if (statsPanel) statsPanel.classList.toggle('hidden', tab !== 'stats');
      const entityTab = tab.startsWith('entity-');
      if (entityPanel) entityPanel.classList.toggle('hidden', !entityTab);
      if (entityTab) {
        const nextEntityType = tab.slice('entity-'.length);
        if (activeEntityType !== nextEntityType || activeEntityCardId) resetEntityAlbumFilters();
        activeEntityType = nextEntityType;
        activeEntityCardId = '';
        renderEntityAlbums();
      } else {
        activeEntityCardId = '';
        resetEntityAlbumFilters();
      }
      if (tab === 'season') renderSeasonViews();
      if (tab === 'profile') renderProfile();
      if (tab === 'top100') renderGlobalTop100();
      if (tab === 'tier') { populateFilterOptions(); renderTierList(); }
      if (tab === 'stats') renderStatsPage();
      if (tab === 'discovery') publishAppData('discovery-opened');
      void syncRouteDataSubscriptions(tab);
      dispatchAppEvent('oped:route-change', { tab });
    }

    function clampScore(value) {
      if (value === null || value === undefined || String(value).trim() === '') return null;
      const num = Number(value);
      if (!Number.isFinite(num)) return null;
      const step = scaleStep();
      const rounded = Math.round(num / step) * step;
      return Math.max(ratingMin(), Math.min(ratingMax(), Number(rounded.toFixed(1))));
    }

    const PERSISTENT_RATING_MODES = new Set(['season', 'season-all', 'season-rerate', 'rerate', 'entity', 'collection', 'coverage', 'rate-later']);

    function ratingSessionStorageKey() {
      return 'op-ed-rating-session-v2:' + manualUserSafeKey(myName);
    }

    function ratingSessionContextKey(mode, context = {}) {
      const clean = Object.keys(context || {}).sort().reduce((result, key) => {
        const value = context[key];
        if (value !== undefined && value !== null && value !== '') result[key] = String(value);
        return result;
      }, {});
      return `${mode}|${JSON.stringify(clean)}`;
    }

    function savedRatingSession() {
      try {
        const saved = JSON.parse(localStorage.getItem(ratingSessionStorageKey()) || 'null');
        if (!saved || (saved.ownerUid && saved.ownerUid !== currentPersonalUid()) || !PERSISTENT_RATING_MODES.has(String(saved.mode)) || !Array.isArray(saved.ids) || !saved.ids.length) return null;
        return saved;
      } catch (_) {
        return null;
      }
    }

    function persistRatingSession() {
      if (!PERSISTENT_RATING_MODES.has(evaluatorMode) || !seasonQueue.length) return;
      try {
        localStorage.setItem(ratingSessionStorageKey(), JSON.stringify({
          mode: evaluatorMode,
          ownerUid: currentPersonalUid(),
          label: activeEntityQueueLabel,
          context: activeRatingQueueContext,
          contextKey: ratingSessionContextKey(evaluatorMode, activeRatingQueueContext),
          ids: seasonQueue.map(entry => String(entry.id)),
          index: seasonQueueIndex,
          savedAt: Date.now()
        }));
      } catch (_) {}
    }

    function clearRatingSession() {
      try { localStorage.removeItem(ratingSessionStorageKey()); } catch (_) {}
    }

    function startPersistentRatingQueue(rows, mode, label, context = {}) {
      evaluatorMode = PERSISTENT_RATING_MODES.has(mode) ? mode : 'collection';
      activeEntityQueueLabel = String(label || 'Очередь оценки');
      activeRatingQueueContext = context && typeof context === 'object' ? { ...context } : {};
      const saved = savedRatingSession();
      const expectedKey = ratingSessionContextKey(evaluatorMode, activeRatingQueueContext);
      if (saved?.contextKey === expectedKey) {
        setResumedQueue(saved);
        if (!seasonQueue.length) {
          seasonQueue = rows.slice();
          seasonQueueIndex = 0;
        }
      } else {
        seasonQueue = rows.slice();
        seasonQueueIndex = 0;
      }
      persistRatingSession();
      renderEvaluator();
    }

    function startSeasonRating(includeAll = false) {
      if (!selectedSeason) return;
      if (!ensureNickname()) return;
      const mode = includeAll ? 'season-all' : 'season';
      const queue = includeAll
        ? openingListForSeason(selectedSeason.year, selectedSeason.season, seasonType).slice().sort((a, b) => compareNatural(a.title, b.title))
        : (isPersonalScale()
          ? personalOpeningQueueForSeason(selectedSeason.year, selectedSeason.season, seasonType)
          : openingQueueForSeason(selectedSeason.year, selectedSeason.season, seasonType));
      if (!queue.length) {
        setStatus(isPersonalScale()
          ? `У всех ${typeLabel(seasonType)} этого сезона уже есть твоя оценка ✓`
          : `Все ${typeLabel(seasonType)} этого сезона уже оценены с текущего ника ✓`);
        return;
      }
      startPersistentRatingQueue(queue, mode, `${typeLabel(seasonType)} · ${SEASON_LABEL[selectedSeason.season]} ${selectedSeason.year}`, {
        year: selectedSeason.year,
        season: selectedSeason.season,
        type: seasonType,
        includeAll: includeAll ? '1' : '0',
        scale: ratingScale
      });
    }

    function startSeasonRerating() {
      if (!selectedSeason) return;
      if (!ensureNickname()) return;
      const queue = openingListForSeason(selectedSeason.year, selectedSeason.season, seasonType)
        .filter(entry => {
          const value = isPersonalScale() ? personalScoreFor(entry, myName) : scoreFor(entry, myName);
          return value !== null;
        })
        .sort((a, b) => compareNatural(a.title, b.title));
      if (!queue.length) {
        setStatus(`В этом сезоне пока нет оценённых ${typeLabel(seasonType)}.`, true);
        return;
      }
      startPersistentRatingQueue(queue, 'season-rerate', `Переоценка · ${typeLabel(seasonType)} · ${SEASON_LABEL[selectedSeason.season]} ${selectedSeason.year}`, {
        year: selectedSeason.year,
        season: selectedSeason.season,
        type: seasonType,
        scale: ratingScale
      });
    }

    function startProfileRerating(ids = rerateIdsFor(myName)) {
      if (!ensureNickname()) return;
      const rows = Array.from(new Set((ids || []).map(String)))
        .map(id => entriesById.get(id))
        .filter(Boolean);
      if (!rows.length) {
        setStatus('Список переоценки пока пуст.', true);
        return;
      }
      startPersistentRatingQueue(rows, 'rerate', 'На переоценку', {
        owner: manualUserSafeKey(myName),
        scale: ratingScale,
        ids: rows.map(entry => String(entry.id)).join('|')
      });
    }

    function startOpeningRating(entryId) {
      if (!ensureNickname()) return;
      const entry = entriesById.get(String(entryId));
      if (!entry) return;
      evaluatorMode = 'single';
      seasonQueue = [entry];
      seasonQueueIndex = 0;
      renderEvaluator();
    }

    function closeEvaluator() {
      persistRatingSession();
      evaluatorEl.classList.add('hidden');
      evaluatorEl.innerHTML = '';
      seasonQueue = [];
      seasonQueueIndex = 0;
      blindPendingRating = null;
      blindSessionStats = null;
      dailyActiveKey = '';
      if (activeTab === 'profile') renderProfileResume();
      if (activeTab === "chart") renderHomeResume();
    }

    function blindSessionStorageKey() {
      return 'op-ed-blind-rerating-v1:' + manualUserSafeKey(myName);
    }

    function savedBlindSession() {
      try {
        const row = JSON.parse(localStorage.getItem(blindSessionStorageKey()) || 'null');
        if (!row || (row.ownerUid && row.ownerUid !== currentPersonalUid()) || !Array.isArray(row.ids) || !row.ids.length) return null;
        return row;
      } catch (_) {
        return null;
      }
    }

    function persistBlindSession() {
      if (evaluatorMode !== 'blind' || !seasonQueue.length) return;
      try {
        localStorage.setItem(blindSessionStorageKey(), JSON.stringify({
          ids: seasonQueue.map(entry => String(entry.id)),
          index: seasonQueueIndex,
          ownerUid: currentPersonalUid(),
          scale: ratingScale,
          pending: blindPendingRating,
          stats: blindSessionStats,
          savedAt: Date.now()
        }));
      } catch (_) {}
    }

    function clearBlindSession() {
      try { localStorage.removeItem(blindSessionStorageKey()); } catch (_) {}
    }

    function setResumedQueue(saved, queueEntries = entriesById) {
      const cursor = Math.max(0, Math.floor(Number(saved.index) || 0));
      seasonQueue = [];
      seasonQueueIndex = 0;
      saved.ids.forEach((id, index) => {
        const entry = queueEntries.get(String(id));
        if (!entry) return;
        if (index < cursor) seasonQueueIndex += 1;
        seasonQueue.push(entry);
      });
    }

    function resumeBlindRerating(saved = savedBlindSession(), queueEntries = entriesById) {
      if (!saved) return openBlindReratingSetup();
      setResumedQueue(saved, queueEntries);
      blindPendingRating = saved.pending?.entryId === String(seasonQueue[seasonQueueIndex]?.id)
        ? saved.pending : null;
      blindSessionStats = saved.stats || { replaced: 0, kept: 0, skipped: 0, total: seasonQueue.length };
      evaluatorMode = 'blind';
      persistBlindSession();
      renderEvaluator();
    }

    function openBlindReratingSetup() {
      if (!ensureNickname() || !myName) return;
      if (isPersonalScale()) {
        setStatus('Слепая переоценка пока работает с общей шкалой 1–10. Переключи шкалу в шапке.', true);
        return;
      }
      const candidates = entries.filter(entry => scoreFor(entry, myName) !== null);
      if (!candidates.length) {
        setStatus('По текущим фильтрам нет ранее оценённых треков.', true);
        return;
      }
      const savedSession = savedBlindSession();
      const years = [...new Set(candidates.map(entry => Number(entry.year)).filter(Number.isFinite))].sort((a, b) => a - b);
      const yearOptions = years.map(year => `<option value="${year}">${year}</option>`).join('');
      evaluatorMode = 'blind-setup';
      evaluatorEl.classList.remove('hidden');
      evaluatorEl.innerHTML = `<div class="oc-eval-modal oc-blind-setup">
        <div class="oc-eval-top">
          <div>
            <div class="oc-eval-progress">Слепая переоценка</div>
            <div class="oc-eval-title">Настройка выборки</div>
          </div>
          <button class="oc-eval-close" data-eval-action="close">Закрыть</button>
        </div>
        <div class="oc-blind-intro">Старые баллы будут скрыты до новой оценки. Ничего не перезапишется без отдельного подтверждения.</div>
        <div class="oc-blind-options">
          <label>Тип
            <select id="oc-blind-type">
              <option value="">OP и ED</option>
              <option value="OP">Только OP</option>
              <option value="ED">Только ED</option>
            </select>
          </label>
          <label>От года
            <select id="oc-blind-from-year"><option value="">Без ограничения</option>${yearOptions}</select>
          </label>
          <label>До года
            <select id="oc-blind-to-year"><option value="">Без ограничения</option>${yearOptions}</select>
          </label>
          <label>Количество
            <select id="oc-blind-count">
              <option value="5">5 треков</option>
              <option value="10" selected>10 треков</option>
              <option value="20">20 треков</option>
              <option value="50">50 треков</option>
            </select>
          </label>
        </div>
        <div class="oc-blind-candidate-count">Всего ранее оценено: <strong>${candidates.length}</strong></div>
        <div class="oc-eval-actions">
          <button class="oc-secondary-btn" data-eval-action="close">Отмена</button>
          ${savedSession ? '<button class="oc-secondary-btn" data-eval-action="blind-resume">Продолжить сохранённую</button>' : ''}
          <button class="oc-addbtn" data-eval-action="blind-start">Начать заново</button>
        </div>
      </div>`;
    }

    function startBlindRerating() {
      const type = String($('#oc-blind-type')?.value || '');
      const requested = Math.max(1, Number($('#oc-blind-count')?.value || 10));
      const fromYear = Number($('#oc-blind-from-year')?.value || 0);
      const toYear = Number($('#oc-blind-to-year')?.value || 0);
      const candidates = entries
        .filter(entry => scoreFor(entry, myName) !== null)
        .filter(entry => !type || entry.type === type)
        .filter(entry => !fromYear || Number(entry.year) >= fromYear)
        .filter(entry => !toYear || Number(entry.year) <= toYear);
      for (let index = candidates.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [candidates[index], candidates[swap]] = [candidates[swap], candidates[index]];
      }
      seasonQueue = candidates.slice(0, requested);
      seasonQueueIndex = 0;
      blindPendingRating = null;
      blindSessionStats = { replaced: 0, kept: 0, skipped: 0, total: seasonQueue.length };
      if (!seasonQueue.length) {
        closeEvaluator();
        setStatus('Для выбранного типа по текущим фильтрам нет оценённых треков.', true);
        return;
      }
      evaluatorMode = 'blind';
      renderEvaluator();
    }

    function renderBlindComparison(entry) {
      const pending = blindPendingRating;
      if (!pending || pending.entryId !== String(entry.id)) return false;
      const detailSettings = detailedRatingSettings(myName, entry.type);
      const scoreLine = (label, oldValue, newValue) => `<div class="oc-blind-compare-row"><span>${label}</span><strong>${formatScore(oldValue)}</strong><span aria-hidden="true">→</span><strong class="${Number(oldValue) === Number(newValue) ? 'same' : Number(newValue) > Number(oldValue) ? 'up' : 'down'}">${formatScore(newValue)}</strong></div>`;
      evaluatorEl.classList.remove('hidden');
      evaluatorEl.innerHTML = `<div class="oc-eval-modal oc-blind-review">
        <div class="oc-eval-top">
          <div>
            <div class="oc-eval-progress">Слепая переоценка · сравнение · ${seasonQueueIndex + 1} из ${seasonQueue.length}</div>
            <div class="oc-eval-title">${escapeHtml(entry.title)} ${animeLinks(entry)}</div>
          </div>
          <button class="oc-eval-close" data-eval-action="close">Закрыть</button>
        </div>
        <div class="oc-blind-compare">
          <div class="oc-blind-compare-head"><span></span><span>Было</span><span></span><span>Стало</span></div>
          ${scoreLine('Итог', pending.old.score, pending.next.score)}
          ${detailSettings.enabled ? `${scoreLine(detailSettings.songLabel, pending.old.songScore, pending.next.songScore)}${scoreLine(detailSettings.visualLabel, pending.old.visualScore, pending.next.visualScore)}${detailSettings.fields.map(field => scoreLine(field.label, pending.old.customScores?.[field.id], pending.next.customScores?.[field.id])).join('')}` : ''}
          ${pending.next.comment ? `<div class="oc-blind-new-comment">💬 Новый комментарий: ${escapeHtml(pending.next.comment)}</div>` : ''}
        </div>
        <div class="oc-eval-actions">
          <button class="oc-secondary-btn" data-eval-action="blind-skip">Пропустить</button>
          <button class="oc-secondary-btn" data-eval-action="blind-keep">Оставить старую</button>
          <button class="oc-addbtn" data-eval-action="blind-replace">Заменить новой</button>
        </div>
      </div>`;
      return true;
    }

    async function resolveBlindRating(action) {
      const entry = seasonQueue[seasonQueueIndex];
      const pending = blindPendingRating;
      if (!entry || !pending) return;
      try {
        if (action === 'replace') {
          const next = pending.next;
          const draft = next.comment ? next : ratingCommentDraft(entry);
          await persistCompleteRating(entry, { ...next, comment: draft.comment, privateComment: draft.privateComment, rerating: true });
          blindSessionStats.replaced += 1;
        } else if (action === 'keep') {
          blindSessionStats.kept += 1;
        } else {
          blindSessionStats.skipped += 1;
        }
        blindPendingRating = null;
        seasonQueueIndex += 1;
        persistBlindSession();
        render();
        if (activeTab === 'profile') renderProfile();
        renderEvaluator();
      } catch (error) {
        console.error(error);
        setStatus('Не удалось сохранить результат переоценки.', true);
      }
    }

    function renderEvaluator() {
      if (!seasonQueue.length || seasonQueueIndex >= seasonQueue.length) {
        const completedMode = evaluatorMode;
        const completedDailyKey = dailyActiveKey;
        const completedBlindStats = blindSessionStats ? { ...blindSessionStats } : null;
        closeEvaluator();
        if (PERSISTENT_RATING_MODES.has(completedMode)) clearRatingSession();
        if (completedMode === 'blind') clearBlindSession();
        if (activeTab === 'profile') renderProfileResume();
        if (activeTab === "chart") renderHomeResume();
        renderSeasonViews();
        if (completedMode === 'entity') renderEntityAlbums();
        if (completedMode === 'daily') {
          finalizeDaily(completedDailyKey).catch(error => { console.error(error); setStatus('Не удалось завершить дейлик.', true); });
          return;
        }
        if (completedMode === 'blind') {
          const stats = completedBlindStats;
          setStatus(stats ? `Слепая переоценка завершена: заменено ${stats.replaced}, оставлено ${stats.kept}, пропущено ${stats.skipped} ✓` : 'Слепая переоценка завершена ✓');
          return;
        }
        setStatus(completedMode === 'entity'
          ? 'Альбом полностью просмотрен ✓'
          : ['season-rerate', 'rerate'].includes(completedMode)
            ? 'Переоценка завершена ✓'
          : ['collection', 'coverage', 'rate-later'].includes(completedMode)
            ? `${activeEntityQueueLabel || 'Очередь'} полностью оценена ✓`
          : isPersonalScale()
            ? (completedMode === 'single' ? 'Оценка сохранена ✓' : 'Оценки сезона проставлены ✓')
            : (completedMode === 'single' ? 'Оценка сохранена ✓' : 'Сезонная оценка завершена ✓'));
        return;
      }
      const entry = seasonQueue[seasonQueueIndex];
      persistRatingSession();
      if (evaluatorMode === 'blind' && renderBlindComparison(entry)) return;
      const existingScore = isPersonalScale() ? personalScoreFor(entry, myName) : scoreFor(entry, myName);
      const blindMode = evaluatorMode === 'blind';
      const savedScore = blindMode ? defaultScore() : (existingScore !== null ? clampScore(existingScore) : defaultScore());
      const savedSongScore = blindMode ? null : songScoreFor(entry, myName);
      const savedVisualScore = blindMode ? null : visualScoreFor(entry, myName);
      const savedComment = blindMode ? { comment: '', privateComment: false } : ratingCommentDraft(entry);
      const optionalPublicParts = !isPersonalScale();
      const canFlagForRerating = ['season', 'season-all'].includes(evaluatorMode);
      const flaggedForRerating = rerateIdsFor(myName).includes(String(entry.id));
      const inputMin = ratingMin();
      const inputMax = ratingMax();
      const inputStep = scaleStep();
      const progressText = evaluatorMode === 'blind'
        ? `Слепая переоценка · ${seasonQueueIndex + 1} из ${seasonQueue.length}`
        : ['season-rerate', 'rerate'].includes(evaluatorMode)
        ? `${activeEntityQueueLabel} · ${seasonQueueIndex + 1} из ${seasonQueue.length}`
        : ['entity', 'collection', 'coverage', 'rate-later'].includes(evaluatorMode)
        ? `${activeEntityQueueLabel} · ${seasonQueueIndex + 1} из ${seasonQueue.length}`
        : evaluatorMode === 'single'
        ? `Переоценка · ${entry.year || 'год не указан'}${entry.season ? ' · ' + SEASON_LABEL[entry.season] : ''}`
        : evaluatorMode === 'daily'
          ? `Ежедневная оценка · ${entry.type === 'ED' ? 'ED — эндинг' : 'OP — опенинг'} · ${seasonQueueIndex + 1} из ${seasonQueue.length} оставшихся`
          : `${seasonQueueIndex + 1} из ${seasonQueue.length} · ${SEASON_LABEL[selectedSeason.season]} ${selectedSeason.year}`;
      evaluatorEl.classList.remove('hidden');
      evaluatorEl.innerHTML = `<div class="oc-eval-modal" data-entry-id="${escapeHtml(entry.id)}">
        <div class="oc-eval-top">
          <div>
            <div class="oc-eval-progress">${escapeHtml(progressText)}</div>
            <div class="oc-eval-title">${escapeHtml(entry.title)} ${animeLinks(entry)}</div>
          </div>
          <button class="oc-eval-close" data-eval-action="close">Закрыть</button>
        </div>
        ${renderOpeningVideoBlock(entry)}
        <div class="oc-eval-grid">
          <label>Оценка
            <input id="oc-eval-range" type="range" min="${inputMin}" max="${inputMax}" step="${inputStep}" value="${savedScore}" />
            <div class="oc-score-word" id="oc-eval-word">${escapeHtml(formatInputScore(savedScore))}</div>
          </label>
          <label>${isPersonalScale() ? 'Значение' : 'Итог'}
            <input id="oc-eval-score" type="number" min="${inputMin}" max="${inputMax}" step="${inputStep}" value="${savedScore}" />
          </label>
          ${optionalPublicParts ? `${detailedRatingMarkup(entry, 'oc-eval', savedSongScore, savedVisualScore)}
          ${ratingCommentEditorMarkup('oc-eval', savedComment)}
          ${blindMode ? '<div class="oc-blind-comment-hint">Пустое поле сохранит прежний комментарий.</div>' : ''}` : ''}
        </div>
        ${canFlagForRerating ? `<label class="oc-eval-rerate-flag"><input id="oc-eval-rerate" type="checkbox" ${flaggedForRerating ? 'checked' : ''}><span><b>⚑ На будущую переоценку</b><small>Трек появится в одноимённой вкладке профиля.</small></span></label>` : ''}
        <div class="oc-eval-actions">
          ${blindMode ? '' : '<button class="oc-addbtn" data-eval-action="save-stay">Сохранить оценку</button>'}
          <button class="oc-secondary-btn" data-eval-action="save-next">${blindMode ? 'Показать сравнение' : evaluatorMode === 'single' ? 'Сохранить и закрыть' : 'Сохранить и дальше'}</button>
          <button class="oc-secondary-btn" data-eval-action="skip">${evaluatorMode === 'single' ? 'Закрыть без оценки' : 'Дальше без оценки'}</button>
          ${existingScore !== null && !blindMode ? `<button class="oc-secondary-btn" data-eval-action="delete-current">${isPersonalScale() ? 'Удалить отметку' : 'Удалить оценку'}</button>` : ''}
          <button class="oc-secondary-btn oc-top-candidate-btn${window.OC_APP_BRIDGE?.isTopCandidate?.(entry.id, entry.type) ? ' active' : ''}" ${blindMode ? 'style="display:none"' : ''} data-eval-action="toggle-candidate">${window.OC_APP_BRIDGE?.isTopCandidate?.(entry.id, entry.type) ? 'Кандидат в топ‑100 ✓' : 'Кандидат в топ‑100'}</button>
          <span role="status" data-eval-feedback></span>
        </div>
      </div>`;
      const range = $('#oc-eval-range');
      const score = $('#oc-eval-score');
      const word = $('#oc-eval-word');
      const updateWord = (val) => { if (word) word.textContent = formatInputScore(val); };
      range.addEventListener('input', () => { score.value = range.value; updateWord(range.value); });
      score.addEventListener('input', () => {
        const val = clampScore(score.value);
        if (val !== null) { range.value = String(val); updateWord(val); }
      });
      bindDetailedRatingSuggestion(evaluatorEl, 'oc-eval');
      bindVideoEmbeds(evaluatorEl);
    }

    async function saveEvaluatorScore(advance = true) {
      const entry = seasonQueue[seasonQueueIndex];
      if (!entry) return;
      const score = clampScore($('#oc-eval-score').value);
      const draft = isPersonalScale() ? {} : readRatingCommentFields(evaluatorEl, 'oc-eval');
      const detailed = readDetailedRating(evaluatorEl, entry, 'oc-eval');
      const { songScore, visualScore, customScores } = detailed;
      const rerateCheckbox = $('#oc-eval-rerate');
      const rerateAfterSave = rerateCheckbox ? Boolean(rerateCheckbox.checked) : null;
      if (score === null) { setStatus(`Введите оценку от ${formatScore(ratingMin())} до ${formatScore(ratingMax())}.`, true); return; }
      if (detailed.error) { setStatus(detailed.error, true); return; }
      if (evaluatorMode === 'blind') {
        blindPendingRating = {
          entryId: String(entry.id),
          old: {
            score: scoreFor(entry, myName),
            songScore: songScoreFor(entry, myName),
            visualScore: visualScoreFor(entry, myName),
            customScores: customScoresFor(entry, myName)
          },
          next: { score, songScore, visualScore, customScores, ...draft }
        };
        persistBlindSession();
        renderEvaluator();
        return;
      }
      try {
        let result;
        if (isPersonalScale()) {
          entry.personalScores = entry.personalScores || {};
          entry.personalScores[myName] = score;
          result = await saveRatingExtras(entry.id, myName, { personalScore: score });
          await removeRateLaterEntry(entry.id);
        } else {
          result = await persistCompleteRating(entry, { score, songScore, visualScore, customScores, ...draft, rerating: ['rerate', 'season-rerate'].includes(evaluatorMode) });
        }
        if (rerateAfterSave !== null) await setRerateEntry(entry.id, rerateAfterSave);
        else if (['season-rerate', 'rerate'].includes(evaluatorMode)) await removeRerateEntry(entry.id);
        touchEntryCache(entry);
        markRatingDataChanged();
        if (evaluatorMode === 'daily') await markDailyEntryDone(entry.id);
        setStatus(result.pending ? 'Оценка ждёт отправки в Firebase.' : 'Оценка сохранена ✓');
        render();
        renderSeasonViews();
        if (activeTab === 'profile') renderProfile();
        if (!advance && seasonQueue[seasonQueueIndex] === entry) {
          const feedback = evaluatorEl.querySelector('[data-eval-feedback]');
          if (feedback) feedback.textContent = result.pending ? 'Ожидает отправки' : 'Сохранено ✓';
        }
        if (!advance || evaluatorEl.classList.contains('hidden') || seasonQueue[seasonQueueIndex] !== entry) return;
        seasonQueueIndex += 1;
        renderEvaluator();
      } catch (e) {
        console.error(e);
        setStatus(ratingSaveErrorMessage(e), true);
      }
    }


    let titleRequest, titleMap = {};
    function songFile(link) {
      return /^https:\/\/na[ew]dist\.animemusicquiz\.com\/([\w.-]+\.webm)(?:[?#]|$)/i.exec(String(link || '').trim())?.[1] || '';
    }
    function loadSongTitles() {
      if (!titleRequest) titleRequest = fetch(new URL('./song-titles.json?v=1', import.meta.url))
        .then(r => { if (!r.ok) throw Error('Song titles unavailable'); return r.json(); })
        .then(data => titleMap = data)
        .catch(err => { titleRequest = null; throw err; });
      return titleRequest;
    }
    const songSeasons = new Map();
    async function findSongTitle(file, year, season) {
      if (!file) return '';
      const known = (await loadSongTitles().catch(() => ({})))[file];
      if (known) return known[0];
      if (!/^\d{4}$/.test(year) || !['winter','spring','summer','fall'].includes(season)) return '';
      const period = season[0].toUpperCase() + season.slice(1) + ' ' + year;
      if (!songSeasons.has(period)) {
        const request = fetch('https://anisongdb.com/api/season_request', {
          method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
          headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(6000),
          body:JSON.stringify({season:period, filters:{broadcasts:['normal','dub','rebroadcast']}})
        }).then(async r => {
          if (!r.ok) throw Error('Season unavailable');
          const names = new Map();
          for (const row of await r.json()) for (const key of [row.HQ,row.MQ]) {
            if (!key || !row.songName) continue;
            const name = row.songName.trim();
            names.set(key, names.has(key) && names.get(key) !== name ? '' : name);
          }
          return names;
        }).catch(err => { songSeasons.delete(period); throw err; });
        if (songSeasons.size >= 8) songSeasons.delete(songSeasons.keys().next().value);
        songSeasons.set(period, request);
      }
      return (await songSeasons.get(period)).get(file) || '';
    }
    const songTimers = new WeakMap();
    async function suggestSong(scope) {
      const field = name => scope.querySelector((scope === document ? '#oc-add-' : '.oc-e-') + name);
      const input = field('song-title');
      if (!input) return '';
      clearTimeout(songTimers.get(input));
      const link = field('link').value.trim(), file = songFile(link);
      const year = field('year').value, season = field('season').value;
      if (input.dataset.auto && input.dataset.auto !== link) {
        input.value = '';
        delete input.dataset.auto;
      }
      if (input.value.trim()) return input.value.trim();
      input.placeholder = file ? 'Ищу название песни…' : 'Название песни';
      const name = await findSongTitle(file,year,season).catch(() => '');
      if (field('link').value.trim() !== link || field('year').value !== year || field('season').value !== season) return '';
      if (!input.value.trim() && name) {
        input.value = name;
        input.dataset.auto = link;
      }
      input.placeholder = file && !name ? 'Название песни — введи вручную' : 'Название песни';
      return input.value.trim();
    }
    document.addEventListener('input', event => {
      const target = event.target;
      if (target.matches('#oc-add-song-title,.oc-e-song-title')) { delete target.dataset.auto; return; }
      if (!target.matches('#oc-add-link,#oc-add-season,#oc-add-year,.oc-e-link,.oc-e-season,.oc-e-year')) return;
      const scope = target.closest('.oc-editcard') || document;
      const input = scope.querySelector(scope === document ? '#oc-add-song-title' : '.oc-e-song-title');
      if (!input) return;
      if (input.dataset.auto && target.matches('#oc-add-link,.oc-e-link')) {
        input.value = ''; delete input.dataset.auto;
      }
      clearTimeout(songTimers.get(input));
      songTimers.set(input,setTimeout(() => suggestSong(scope),350));
    });
    document.addEventListener('focusin',event => {
      if (event.target.matches('.oc-e-song-title,.oc-e-link')) suggestSong(event.target.closest('.oc-editcard'));
    });

    function renderEditCard(entry) {
      if (!entry.songTitle && songFile(entry.link)) loadSongTitles().then(data => {
        const input = document.querySelector('.oc-editcard[data-id="' + CSS.escape(String(entry.id)) + '"] .oc-e-song-title');
        if (input && !input.value && input.dataset.auto === entry.link) input.value = data[songFile(entry.link)]?.[0] || '';
      }).catch(() => {});
      const seasonOptions = ['', 'winter', 'spring', 'summer', 'fall'].map(s => {
        const label = s === '' ? 'Сезон —' : SEASON_LABEL[s];
        const sel = entry.season === s ? 'selected' : '';
        return `<option value="${s}" ${sel}>${label}</option>`;
      }).join('');

      return `
        <div class="oc-editcard" data-id="${entry.id}">
          <div class="oc-section-label">редактирование трека</div>
          <div class="oc-editgrid">
            <input class="oc-e-title" type="text" autocomplete="off" value="${escapeHtml(entry.title)}" placeholder="Название" />
            <select class="oc-e-type">
              <option value="OP" ${entry.type === 'OP' ? 'selected' : ''}>OP</option>
              <option value="ED" ${entry.type === 'ED' ? 'selected' : ''}>ED</option>
            </select>
            <input class="oc-e-year" type="number" min="1960" max="2100" value="${entry.year || ''}" placeholder="Год" />
            <select class="oc-e-season">${seasonOptions}</select>
            <label>Дата выхода трека (необязательно) <input class="oc-e-release" type="date" value="${escapeHtml(entry.releaseDate || '')}" /></label>
          </div>
          <div class="oc-editgrid2">
            <input class="oc-e-studio" type="text" list="oc-dl-studios" autocomplete="off" value="${escapeHtml((entry.studios || []).join(', '))}" placeholder="Студии (через запятую)" />
            <div class="oc-edit-field-with-status"><input class="oc-e-director" type="text" list="oc-dl-directors" autocomplete="off" value="${escapeHtml((entry.directors || []).join(', '))}" placeholder="Режиссёры опа (через запятую)" /><label class="oc-uncertain-edit-toggle" title="Неуверенный режиссёр"><input class="oc-e-uncertain-director" type="checkbox" tabindex="-1" ${entry.uncertainDirector ? 'checked' : ''} />❓</label></div>
            <div class="oc-edit-field-with-status"><input class="oc-e-performer" type="text" list="oc-dl-performers" autocomplete="off" value="${escapeHtml((entry.performers || []).join(', '))}" placeholder="Исполнители (через запятую)" /><label class="oc-uncertain-edit-toggle" title="Неуверенный исполнитель"><input class="oc-e-uncertain-performer" type="checkbox" tabindex="-1" ${entry.uncertainPerformer ? 'checked' : ''} />❓</label></div>
            <textarea class="oc-e-franchise" autocomplete="off" placeholder="Франшизы: одна строка = одна франшиза. Пустое поле удалит франшизу">${escapeHtml((entry.franchises || []).join('\n'))}</textarea>
            <input class="oc-e-same-song" type="text" list="oc-dl-same-songs" autocomplete="off" value="${escapeHtml(entry.sameSongTitle || '')}" placeholder="Одинаковая песня — введи одинаковое общее название у связанных OP/ED" />
          </div>
          <div class="oc-editgrid3">
            <div class="oc-edit-field-with-status"><input class="oc-e-image" type="text" value="${escapeHtml(entry.image || '')}" placeholder="Основная картинка / постер (URL)" /><label class="oc-uncertain-edit-toggle" title="Неуверенное основное изображение"><input class="oc-e-uncertain-image" type="checkbox" tabindex="-1" ${entry.uncertainImage ? 'checked' : ''} />❓</label></div>
            <input class="oc-e-fallback-image" type="text" value="${escapeHtml(entry.fallbackImage || '')}" placeholder="Запасная картинка (URL или images/файл.webp)" />
            <input class="oc-e-song-title" type="text" aria-label="Название песни" placeholder="Название песни" value="${escapeHtml(entry.songTitle || titleMap[songFile(entry.link)]?.[0] || '')}" data-auto="${escapeHtml(!entry.songTitle || entry.songTitleAuto ? entry.link || '' : '')}" />
            <input class="oc-e-link" type="text" value="${escapeHtml(entry.link || '')}" placeholder="Ссылка (anisongdb.com и т.п.)" />
            <input class="oc-e-notes" type="text" value="${escapeHtml(entry.notes || '')}" placeholder="Заметка (необязательно)" />
          </div>
          <details class="oc-track-crop">
            <summary>Предпросмотр обложки · 16:9</summary>
            <div class="oc-track-crop-grid" hidden>
              <figure><figcaption>Исходник</figcaption><div class="oc-track-crop-source">
                <img alt="" data-crop-source />
              </div></figure>
              <figure><figcaption>На сайте · 16:9</figcaption><div class="oc-track-crop-preview">
                <img alt="Предпросмотр кадра" data-crop-preview />
              </div></figure>
            </div>
            <label class="oc-track-crop-controls">
              <input aria-label="Положение по вертикали" class="oc-e-cover-y" type="range" min="0" max="100" step="1" value="${normalizeCoverPosition(entry.coverPositionY)}" />
              <output data-crop-status></output>
            </label>
          </details>
          <div class="oc-editgrid3">
            <textarea class="oc-e-alt-titles" placeholder="Альтернативные названия — каждое с новой строки или через ;. Можно оставить пустым">${escapeHtml((entry.alternativeTitles || []).join('\n'))}</textarea>
          </div>
          <div class="oc-edit-flags">
            <label class="oc-flag-check"><input class="oc-e-chinese" type="checkbox" ${entryIsChinese(entry) ? 'checked' : ''} /> Китайский OP/ED</label>
            <label class="oc-flag-check"><input class="oc-e-movie" type="checkbox" ${entryIsMovie(entry) ? 'checked' : ''} /> OP/ED фильма</label>
            <label class="oc-flag-check"><input class="oc-e-shortened" type="checkbox" ${entryIsShortened(entry) ? 'checked' : ''} /> Укороченный OP/ED</label>
          </div>
          <div class="oc-edit-actions">
            <button class="oc-cancel-btn" data-action="cancel-edit" data-id="${entry.id}">Отмена</button>
            <button class="oc-save-btn" data-action="save-edit" data-id="${entry.id}">Сохранить</button>
          </div>
        </div>`;
    }

    function updateTrackCropPreview(editor) {
      if (!editor.open) return;
      const card = editor.closest('.oc-editcard');
      const original = editor.querySelector('[data-crop-source]');
      const preview = editor.querySelector('[data-crop-preview]');
      const grid = editor.querySelector('.oc-track-crop-grid');
      const output = editor.querySelector('[data-crop-status]');
      const range = editor.querySelector('.oc-e-cover-y');
      const source = normalizeUrl(card.querySelector('.oc-e-image').value);
      const fallback = normalizeUrl(card.querySelector('.oc-e-fallback-image').value);
      const firstChoice = source || fallback;
      if (editor.dataset.cropAsset !== JSON.stringify([source, fallback])) {
        editor.dataset.cropAsset = JSON.stringify([source, fallback]);
        delete original.dataset.cropFallback;
        delete preview.dataset.cropFallback;
        if (firstChoice) { original.src = firstChoice; preview.src = firstChoice; }
        else { original.removeAttribute('src'); preview.removeAttribute('src'); }
      }
      const position = normalizeCoverPosition(range.value);
      const ratio = original.complete && original.naturalWidth ? original.naturalWidth / original.naturalHeight : 0;
      const unchanged = card.querySelector('.oc-e-image').value.trim() === (entriesById.get(card.dataset.id)?.image || '');
      range.disabled = !unchanged || ratio <= 16 / 9;
      range.hidden = range.disabled;
      grid.hidden = !ratio;
      original.parentElement.style.aspectRatio = ratio ? String(ratio) : '';
      preview.parentElement.style.setProperty('--oc-cover-y', range.disabled ? '50%' : position + '%');
      output.textContent = !ratio
        ? (firstChoice ? (original.complete ? 'Изображение недоступно' : 'Загружаю изображение…') : 'Укажи ссылку на изображение')
        : ratio === 16/9 ? 'Исходник уже в формате 16:9'
        : ratio < 16/9 ? 'Чёрные поля по бокам' : 'Чёрные поля сверху и снизу';
    }

    document.addEventListener('toggle', event => {
      if (event.target.matches?.('.oc-track-crop')) updateTrackCropPreview(event.target);
    }, true);
    document.addEventListener('input', event => {
      if (!event.target.matches?.('.oc-e-image, .oc-e-fallback-image, .oc-e-cover-y')) return;
      const editor = event.target.closest('.oc-editcard')?.querySelector('.oc-track-crop[open]');
      if (editor) updateTrackCropPreview(editor);
    });
    document.addEventListener('load', event => {
      if (event.target.matches?.('[data-crop-source]')) updateTrackCropPreview(event.target.closest('.oc-track-crop'));
    }, true);
    document.addEventListener('error', event => {
      const image = event.target;
      if (!image.matches?.('[data-crop-source], [data-crop-preview]')) return;
      const card = image.closest('.oc-editcard');
      const fallback = normalizeUrl(card.querySelector('.oc-e-fallback-image').value);
      if (fallback && fallback !== image.getAttribute('src') && !image.dataset.cropFallback) {
        image.dataset.cropFallback = '1';
        image.src = fallback;
      }
      if (image.matches('[data-crop-source]')) updateTrackCropPreview(image.closest('.oc-track-crop'));
    }, true);

    async function saveExternalTrackEditor(id, card) {
      if (!ensureCatalogAdmin()) return false;
      const entry = entriesById.get(String(id || ''));
      if (!entry || !(card instanceof Element)) throw new Error('Редактор трека не найден.');
      const value = selector => String(card.querySelector(selector)?.value || '').trim();
      const title = value('.oc-e-title');
      const type = value('.oc-e-type') === 'ED' ? 'ED' : 'OP';
      if (!title) throw new Error('Название не может быть пустым.');
      if (isDuplicateTitle(title, type, id)) throw new Error(`Такой ${type} уже есть.`);
      const updatedEntry = {
        ...entry,
        title,
        type,
        year: value('.oc-e-year') ? Number(value('.oc-e-year')) : null,
        season: value('.oc-e-season'),
        releaseDate: value('.oc-e-release'),
        studios: parseList(value('.oc-e-studio')),
        directors: parseList(value('.oc-e-director')),
        performers: parseList(value('.oc-e-performer')),
        franchises: uniqueFranchiseList(cleanFranchiseList(value('.oc-e-franchise'))),
        ...sameSongFields(value('.oc-e-same-song')),
        image: value('.oc-e-image'),
        fallbackImage: value('.oc-e-fallback-image'),
        coverPositionY: normalizeCoverPosition(value('.oc-e-cover-y')),
        songTitle: await suggestSong(card),
            songTitleAuto: Boolean(card.querySelector('.oc-e-song-title')?.dataset.auto),
        link: value('.oc-e-link'),
        notes: value('.oc-e-notes'),
        alternativeTitles: alternativeTitlesForSave(title, value('.oc-e-alt-titles')),
        isChinese: Boolean(card.querySelector('.oc-e-chinese')?.checked),
        isMovie: Boolean(card.querySelector('.oc-e-movie')?.checked),
        isShortened: Boolean(card.querySelector('.oc-e-shortened')?.checked),
        uncertainPerformer: Boolean(card.querySelector('.oc-e-uncertain-performer')?.checked),
        uncertainDirector: Boolean(card.querySelector('.oc-e-uncertain-director')?.checked),
        uncertainImage: Boolean(card.querySelector('.oc-e-uncertain-image')?.checked)
      };
      if (updatedEntry.image !== entry.image) await prepareCover(updatedEntry);
      await window.OPED_DB.updateOpening(id, updatedEntry);
      if (updatedEntry.image !== entry.image) updatedEntry.coverHasCredits = false;
      Object.assign(entry, updatedEntry);
      touchEntryCache(entry);
      populateFilterOptions();
      render();
      publishAppData('catalog-inline-edit-saved');
      setStatus('Изменения сохранены ✓');
      return true;
    }

    // ---------- manual (user-curated) top-100 ----------
    function sanitizeTopPins(values) {
      const byRank = new Map();
      (Array.isArray(values) ? values : []).forEach(value => {
        const id = String(value?.id || '').trim();
        const rank = Math.round(Number(value?.rank) || 0);
        if (id && rank >= 1 && rank <= 100) byRank.set(rank, { id, rank });
      });
      return [...byRank.values()].sort((a, b) => a.rank - b.rank);
    }

    function applyTopPins(values, pins) {
      const cleanPins = sanitizeTopPins(pins);
      const pinnedIds = new Set(cleanPins.map(pin => pin.id));
      const remaining = Array.from(new Set((values || []).map(String).filter(id => id && !pinnedIds.has(id))));
      const result = Array(100).fill(null);
      cleanPins.forEach(pin => { result[pin.rank - 1] = pin.id; });
      let cursor = 0;
      for (let index = 0; index < result.length && cursor < remaining.length; index += 1) {
        if (!result[index]) result[index] = remaining[cursor++];
      }
      return result.filter(Boolean).slice(0, 100);
    }

    function manualUserSafeKey(user) {
      const raw = String(user || '').trim();
      if (!raw) return '';
      if (window.OPED_DB && typeof window.OPED_DB.normalizeNickname === 'function') return window.OPED_DB.normalizeNickname(raw);
      return safeDocPart(raw);
    }

    function manualCandidateKeys(user) {
      const raw = String(user || '').trim();
      if (!raw) return [];
      const safe = manualUserSafeKey(raw);
      const lower = raw.toLowerCase();
      const keys = [raw, safe, lower].filter(Boolean);
      Object.keys(manualRanks || {}).forEach(k => {
        const kk = String(k || '').trim();
        if (!kk) return;
        const row = manualRanks[kk] || {};
        const rowNick = String(row.nickname || row.displayName || row.name || '').trim();
        const rowSafe = String(row.nicknameKey || '').trim();
        if (kk.toLowerCase() === lower || manualUserSafeKey(kk) === safe || rowNick.toLowerCase() === lower || rowSafe === safe) {
          keys.push(kk, rowNick, rowSafe);
        }
      });
      return Array.from(new Set(keys.filter(Boolean)));
    }

    function manualSameUser(a, b) {
      const aa = String(a || '').trim();
      const bb = String(b || '').trim();
      if (!aa || !bb) return false;
      const aKeys = manualCandidateKeys(aa).map(x => String(x).trim()).filter(Boolean);
      const bKeys = manualCandidateKeys(bb).map(x => String(x).trim()).filter(Boolean);
      const bLower = new Set(bKeys.map(x => x.toLowerCase()));
      const bSafe = new Set(bKeys.map(x => manualUserSafeKey(x)).filter(Boolean));
      return aKeys.some(x => bLower.has(x.toLowerCase()) || bSafe.has(manualUserSafeKey(x)));
    }

    function valueForUserMap(map, user) {
      if (!map || !user) return undefined;
      const raw = String(user).trim();
      if (Object.prototype.hasOwnProperty.call(map, raw)) return map[raw];
      const keys = manualCandidateKeys(raw);
      for (const key of keys) {
        if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
      }
      const safe = manualUserSafeKey(raw);
      const lower = raw.toLowerCase();
      for (const key of Object.keys(map)) {
        const k = String(key || '').trim();
        if (!k) continue;
        if (k.toLowerCase() === lower || manualUserSafeKey(k) === safe) return map[key];
      }
      return undefined;
    }

    function manualRankRowHasTop(row, type) {
      return !!(row && Array.isArray(row[type]) && row[type].length);
    }

    function getManualRanksForUser(user) {
      const keys = manualCandidateKeys(user);
      const merged = {};
      let found = false;
      keys.forEach(key => {
        const row = manualRanks && manualRanks[key];
        if (!row) return;
        found = true;
        const op = Array.isArray(row.OP) ? row.OP.map(String)
          : (Array.isArray(row.manualOP) ? row.manualOP.map(String)
          : (Array.isArray(row.op) ? row.op.map(String) : null));
        const ed = Array.isArray(row.ED) ? row.ED.map(String)
          : (Array.isArray(row.manualED) ? row.manualED.map(String)
          : (Array.isArray(row.ed) ? row.ed.map(String) : null));
        const excludedOP = Array.isArray(row.excludedOP) ? row.excludedOP.map(String) : null;
        const excludedED = Array.isArray(row.excludedED) ? row.excludedED.map(String) : null;
        Object.keys(row).forEach(k => {
          if (['OP','ED','op','ed','manualOP','manualED','excludedOP','excludedED'].includes(k)) return;
          if (row[k] !== undefined && row[k] !== null && row[k] !== '') merged[k] = row[k];
        });
        if (op && (op.length || !Array.isArray(merged.OP))) merged.OP = op;
        if (ed && (ed.length || !Array.isArray(merged.ED))) merged.ED = ed;
        if (excludedOP && (excludedOP.length || !Array.isArray(merged.excludedOP))) merged.excludedOP = Array.from(new Set([...(merged.excludedOP || []), ...excludedOP]));
        if (excludedED && (excludedED.length || !Array.isArray(merged.excludedED))) merged.excludedED = Array.from(new Set([...(merged.excludedED || []), ...excludedED]));
      });
      return found ? merged : {};
    }

    function rememberManualRanksForUser(user, ranks) {
      const raw = String(user || '').trim();
      if (!raw || !ranks) return;
      const safe = manualUserSafeKey(raw);
      const profileRow = {
        ...(manualRanks[raw] || {}),
        ...ranks,
        nickname: ranks.nickname || raw,
        nicknameKey: ranks.nicknameKey || safe
      };
      manualRanks[raw] = profileRow;
      if (safe && safe !== raw) manualRanks[safe] = profileRow;
    }

    function manualExcludedField(type) {
      return String(type || '').toUpperCase() === 'ED' ? 'excludedED' : 'excludedOP';
    }

    function manualExcludedSet(user, type) {
      const row = getManualRanksForUser(user) || {};
      const field = manualExcludedField(type);
      return new Set((Array.isArray(row[field]) ? row[field] : []).map(String));
    }

    function setManualExcluded(user, type, ids) {
      const row = getManualRanksForUser(user) || {};
      const field = manualExcludedField(type);
      const clean = Array.from(new Set((ids || []).map(String).filter(Boolean)));
      rememberManualRanksForUser(user, { ...row, [field]: clean });
    }

    function removeManualExcluded(user, type, id) {
      const excluded = manualExcludedSet(user, type);
      const before = excluded.size;
      excluded.delete(String(id));
      if (excluded.size !== before) setManualExcluded(user, type, Array.from(excluded));
    }

    function manualHiddenKey(user, type) {
      return `${manualUserSafeKey(user)}|${String(type || '').toUpperCase()}`;
    }

    function manualHiddenSet(user, type) {
      const key = manualHiddenKey(user, type);
      if (!manualHiddenForEdit[key]) manualHiddenForEdit[key] = [];
      return new Set(manualHiddenForEdit[key].map(String));
    }

    function isManualHidden(user, type, id) {
      return manualHiddenSet(user, type).has(String(id));
    }

    function hideManualCandidate(user, type, id) {
      const key = manualHiddenKey(user, type);
      const set = manualHiddenSet(user, type);
      set.add(String(id));
      manualHiddenForEdit[key] = Array.from(set);
    }

    function unhideManualCandidate(user, type, id) {
      const key = manualHiddenKey(user, type);
      const set = manualHiddenSet(user, type);
      set.delete(String(id));
      manualHiddenForEdit[key] = Array.from(set);
    }

    function manualHiddenCount(user) {
      return ['OP','ED'].reduce((sum, type) => sum + manualHiddenSet(user, type).size, 0);
    }

    function ratedIdsForManual(user, type) {
      return entries
        .filter(e => e.type === type && scoreFor(e, user) !== null)
        .sort((a, b) => {
          const scoreDiff = (scoreFor(b, user) || 0) - (scoreFor(a, user) || 0);
          if (scoreDiff !== 0) return scoreDiff;
          return compareNatural(a.title, b.title);
        })
        .map(e => e.id);
    }

    function savedManualOrderFor(user, type) {
      if (!user) return [];
      const row = getManualRanksForUser(user);
      const created = row?.manualCreated === true || CONFIRMED_LEGACY_MANUAL_TOP_KEYS.has(manualUserSafeKey(user));
      const saved = created && Array.isArray(row[type]) ? row[type].map(String) : [];
      const valid = new Set(entries.filter(e => e.type === type).map(e => String(e.id)));
      const seen = new Set();
      return saved.filter(id => valid.has(String(id)) && !seen.has(String(id)) && (seen.add(String(id)) || true));
    }

    function ensureManualOrderForEditing(user, type) {
      // Opening the editor must never turn ratings into a manual top.
      return savedManualOrderFor(user, type);
    }

    function manualOrderFor(user, type, includeMissing = false) {
      return includeMissing ? ensureManualOrderForEditing(user, type) : savedManualOrderFor(user, type);
    }

    function manualPositionFor(user, type, id, includeMissing = false) {
      const order = manualOrderFor(user, type, includeMissing);
      const idx = order.indexOf(id);
      return idx === -1 ? null : idx + 1;
    }

    function markManualDirty() {
      if (myName) rememberManualRanksForUser(myName, { ...getManualRanksForUser(myName), manualCreated: true });
      manualDirty = true;
      const saveBtn = $('#oc-manual-save-btn');
      if (saveBtn) saveBtn.classList.add('active');
    }

    function swapManualRank(user, type, idA, idB) {
      const order = ensureManualOrderForEditing(user, type);
      const ia = order.indexOf(idA);
      const ib = order.indexOf(idB);
      if (ia === -1 || ib === -1) return false;
      const tmp = order[ia];
      order[ia] = order[ib];
      order[ib] = tmp;
      rememberManualRanksForUser(user, { ...getManualRanksForUser(user), [type]: order });
      markManualDirty();
      return true;
    }

    function moveManualRankByOffset(user, type, id, offset) {
      const order = ensureManualOrderForEditing(user, type).slice();
      const from = order.indexOf(id);
      const to = from + offset;
      if (from === -1 || to < 0 || to >= order.length) return false;
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      rememberManualRanksForUser(user, { ...getManualRanksForUser(user), [type]: order });
      markManualDirty();
      return true;
    }

    function moveManualRankTo(user, type, id, place) {
      const order = ensureManualOrderForEditing(user, type).slice();
      const from = order.indexOf(id);
      const targetNum = Number(place);
      if (from === -1 || !Number.isFinite(targetNum)) return false;
      const to = Math.max(0, Math.min(order.length - 1, Math.round(targetNum) - 1));
      if (from === to) return false;
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      rememberManualRanksForUser(user, { ...getManualRanksForUser(user), [type]: order });
      markManualDirty();
      return true;
    }

    function promptManualRank(user, type, id) {
      const order = ensureManualOrderForEditing(user, type);
      const current = order.indexOf(id) + 1;
      if (!current) return false;
      const raw = window.prompt(
        `Введите место в ручном топе ${type} от 1 до ${order.length}.\n1–100 попадает в Топ-100, 101+ уйдёт ниже топа.`,
        String(current)
      );
      if (raw === null) return false;
      const place = Number(raw.replace(',', '.'));
      if (!Number.isFinite(place)) {
        setStatus('Нужно ввести число места.', true);
        return false;
      }
      return moveManualRankTo(user, type, id, place);
    }

    function moveManualRankToTop100(user, type, id) {
      const cleanId = String(id || '').trim();
      if (!cleanId) return false;
      removeManualExcluded(user, type, cleanId);
      let order = ensureManualOrderForEditing(user, type).slice();
      let from = order.indexOf(cleanId);
      if (from === -1) {
        order.push(cleanId);
        from = order.length - 1;
      }
      const to = Math.min(99, Math.max(0, order.length - 1));
      if (from === to) {
        rememberManualRanksForUser(user, { ...getManualRanksForUser(user), [type]: order });
        markManualDirty();
        return true;
      }
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      rememberManualRanksForUser(user, { ...getManualRanksForUser(user), [type]: order });
      markManualDirty();
      return true;
    }

    function removeManualRankFromTop100(user, type, id) {
      const cleanId = String(id || '').trim();
      if (!cleanId) return false;
      const order = ensureManualOrderForEditing(user, type).slice().filter(x => String(x) !== cleanId);
      const excluded = manualExcludedSet(user, type);
      excluded.add(cleanId);
      rememberManualRanksForUser(user, {
        ...getManualRanksForUser(user),
        [type]: order,
        [manualExcludedField(type)]: Array.from(excluded)
      });
      markManualDirty();
      return true;
    }

    function ratedListFor(user, list) {
      return list
        .map(e => ({ entry: e, score: scoreFor(e, user) }))
        .filter(r => r.score !== null);
    }

    function collectStatsGroups(getKeys, tracks) {
      const groups = new Map();
      for (const row of tracks) {
        for (const key of getKeys(row.entry)) {
          if (!key) continue;
          if (!groups.has(key)) groups.set(key, { key, total: 0, count: 0, covers: [] });
          const group = groups.get(key);
          group.count += 1;
          group.total += row.score;
          if (row.entry.image || row.entry.fallbackImage) {
            group.covers.push(row);
            group.covers.sort((a, b) => b.score - a.score || compareNatural(a.entry.title, b.entry.title));
            if (group.covers.length > 4) group.covers.pop();
          }
        }
      }
      return [...groups.values()].filter(row => row.count >= MIN_PUBLIC_VOTES)
        .map(row => ({ ...row, mean: row.total / row.count }));
    }

    function computeProfileStats(user, list) {
      const rated = ratedListFor(user, list);
      const opRated = rated.filter(row => row.entry.type === 'OP');
      const edRated = rated.filter(row => row.entry.type === 'ED');
      const songRated = ratedListForMetric(user, list, 'song');

      const groupRows = (getKeys, rows) => collectStatsGroups(entry => new Set(getKeys(entry)), rows);

      return {
        studios: groupRows(e => e.studios || [], rated),
        opStudios: groupRows(e => e.studios || [], opRated),
        edStudios: groupRows(e => e.studios || [], edRated),
        topDirectors: groupRows(e => e.directors || [], rated),
        topPerformers: groupRows(e => e.performers || [], rated),
        opFranchises: groupRows(e => e.franchises || [], opRated),
        edFranchises: groupRows(e => e.franchises || [], edRated),
        topSongPerformers: groupRows(e => e.performers || [], songRated),
        topSeasonYears: groupRows(e => (e.year && e.season) ? [`${SEASON_LABEL[e.season]} ${e.year}`] : [], rated),
        topEdSeasonYears: groupRows(e => (e.year && e.season) ? [`${SEASON_LABEL[e.season]} ${e.year}`] : [], edRated)
      };
    }

    function profileCover(entry, showTitle = false) {
      return `<button type="button" class="oc-profile-cover" data-profile-track="${escapeHtml(entry.id)}" aria-label="${escapeHtml(entry.title)}">
        ${imgHtml({ ...entry, link: '', image: entry.image || entry.fallbackImage }, 'oc-profile-cover-image')}
        ${showTitle ? `<span>${escapeHtml(entry.title)}</span>` : ''}
      </button>`;
    }

    function renderProfileOverview(user, list) {
      const root = $('#oc-profile-overview');
      const rated = ratedListFor(user, list);
      const summary = ['OP', 'ED'].map(type => {
        const rows = rated.filter(row => row.entry.type === type);
        const mean = rows.length ? rows.reduce((total, row) => total + row.score, 0) / rows.length : null;
        const extraScores = list.filter(entry => entry.type === type)
          .map(entry => type === 'OP' ? songScoreFor(entry, user) : visualScoreFor(entry, user))
          .filter(score => score !== null);
        const extraMean = extraScores.length ? extraScores.reduce((total, score) => total + score, 0) / extraScores.length : null;
        const milestone = Math.max(500, Math.ceil(rows.length / 500) * 500);
        return `<section class="oc-profile-summary" data-kind="${type}">
          <h3>${type === 'OP' ? 'Опенинги' : 'Эндинги'} <small>${type}</small></h3>
          <dl><div><dt>Оценено</dt><dd>${rows.length.toLocaleString('ru-RU')}</dd></div>
          <div><dt>Средняя</dt><dd>${formatScore(mean)}</dd></div>
          <div><dt>${type === 'OP' ? 'Средняя за песню' : 'Средняя за визуал'}</dt><dd>${formatScore(extraMean)}</dd></div></dl>
          <progress value="${rows.length}" max="${milestone}" aria-label="Прогресс до ${milestone} оценок"></progress>
          <div class="oc-profile-progress-caption"><span>${rows.length} / ${milestone}</span></div>
        </section>`;
      }).join('');
      const favorites = ['OP', 'ED'].map(type => {
        const picks = manualOrderFor(user, type).map(id => entriesById.get(String(id)))
          .filter(entry => entry?.type === type).slice(0, 10);
        return `<section class="oc-profile-favorites" data-kind="${type}">
          <header><h3>${type === 'OP' ? 'Любимые опенинги' : 'Любимые эндинги'}</h3>
          <button type="button" class="oc-soft-btn" data-profile-jump="top100">Топ-100</button></header>
          ${picks.length ? `<div class="oc-profile-favorite-grid">${picks.map(entry => profileCover(entry, true)).join('')}</div>` : '<p>Здесь появятся первые треки из ручного топа.</p>'}
        </section>`;
      }).join('');
      const recent = rated.map(row => ({ ...row, date: ratingTimestampFor(row.entry, user) }))
        .filter(row => row.date > 0).sort((a, b) => b.date - a.date).slice(0, 8);
      root.innerHTML = `<div class="oc-profile-summary-grid">${summary}</div>
        <div class="oc-profile-favorites-grid">${favorites}</div>
        <section class="oc-profile-activity">
          <header><h3>Недавняя активность</h3><button type="button" class="oc-soft-btn" data-profile-jump="ratings">Все оценки</button></header>
          ${recent.length ? `<ul>${recent.map(({ entry, score, date }) => `<li data-kind="${entry.type}">${profileCover(entry)}
            <div><button type="button" data-profile-track="${escapeHtml(entry.id)}">${escapeHtml(entry.title)}</button>
            <time datetime="${new Date(date).toISOString()}">${formatRatingDate(date)}</time></div>
            <b>${formatScore(score)}</b></li>`).join('')}</ul>` : '<p>Пока нет оценок с известной датой.</p>'}
        </section>`;
    }

    function renderProfileStats(stats, user) {
      renderCategoryStats($('#oc-profile-stats'), [
        ['Исполнители', stats.topPerformers], ['Исполнители по песне', stats.topSongPerformers],
        ['Режиссёры', stats.topDirectors], ['Студии OP и ED', stats.studios],
        ['Студии OP', stats.opStudios], ['Студии ED', stats.edStudios],
        ['Франшизы OP', stats.opFranchises], ['Франшизы ED', stats.edFranchises],
        ['Сезоны', stats.topSeasonYears], ['Сезоны ED', stats.topEdSeasonYears]
      ], { scope: user });
    }

    function renderCategoryStats(root, groups, { scope, defaultSort = 'count', empty }) {
      if (!root) return;
      const initialLimit = 12;
      const id = root.id;
      let expanded = root.dataset.statsScope === scope
        && root.querySelector('[data-stats-toggle]')?.getAttribute('aria-expanded') === 'true';
      root.dataset.statsScope = scope;
      const activeGroup = Number(root.querySelector('[data-stats-category]')?.value || 0);
      const activeSort = root.querySelector('[data-stats-sort]')?.value || defaultSort;
      root.innerHTML = `<div class="oc-profile-stats-layout">
        <aside><label for="${id}-category">Категория</label><select id="${id}-category" data-stats-category>
          ${groups.map(([label], index) => `<option value="${index}">${label}</option>`).join('')}
        </select></aside>
        <section><header><h3 data-stats-title></h3>
        <label>Сортировка <select data-stats-sort><option value="count">По количеству</option><option value="mean">По средней оценке</option></select></label></header>
        <div class="oc-profile-category-grid" id="${id}-grid" data-stats-grid></div>
        <button type="button" class="oc-soft-btn oc-stats-category-toggle" data-stats-toggle
          aria-controls="${id}-grid" aria-expanded="false" hidden></button></section>
      </div>`;
      const category = root.querySelector('[data-stats-category]');
      const sort = root.querySelector('[data-stats-sort]');
      const grid = root.querySelector('[data-stats-grid]');
      const toggle = root.querySelector('[data-stats-toggle]');
      category.value = String(activeGroup);
      sort.value = activeSort;
      function draw() {
        const [title, rows, kind] = groups[Number(category.value)] || groups[0];
        root.querySelector('[data-stats-title]').textContent = title;
        const ordering = sort.value === 'mean' ? ['mean', 'count'] : ['count', 'mean'];
        const ordered = [...rows].sort((a, b) => b[ordering[0]] - a[ordering[0]]
          || b[ordering[1]] - a[ordering[1]] || compareNatural(a.key, b.key));
        const canExpand = ordered.length > initialLimit;
        expanded = canExpand && expanded;
        const visibleRows = expanded ? ordered : ordered.slice(0, initialLimit);
        grid.innerHTML = visibleRows.length
          ? visibleRows.map((row, i) => `<article class="oc-profile-category-card"><header><h4>${kind
              ? `<button type="button" class="oc-stats-catalog-link" data-stats-catalog-kind="${kind}" data-stats-catalog-value="${escapeHtml(row.key)}" title="Открыть в каталоге">${escapeHtml(row.key)}</button>`
              : escapeHtml(row.key)}</h4><small>${i + 1}</small></header>
              <dl><div><dt>Оценено</dt><dd>${row.count}</dd></div><div><dt>Средняя</dt><dd>${formatScore(row.mean)}</dd></div></dl>
              ${row.covers.length ? `<div class="oc-profile-category-covers">${row.covers.map(({ entry }) => profileCover(entry)).join('')}</div>` : ''}</article>`).join('')
          : `<p class="oc-empty">${escapeHtml(empty || 'Для категории нужно минимум три оценённых трека.')}</p>`;
        toggle.hidden = !canExpand;
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = canExpand ? (expanded ? 'Свернуть' : `Показать ещё ${ordered.length - initialLimit}`) : '';
      }
      category.addEventListener('change', () => {
        expanded = false;
        draw();
      });
      sort.addEventListener('change', draw);
      toggle.addEventListener('click', () => {
        expanded = !expanded;
        draw();
        if (!expanded) toggle.scrollIntoView({ block: 'nearest' });
      });
      draw();
    }

    for (const panel of [profilePanel, statsPanel]) {
      panel?.addEventListener('click', event => {
        const track = event.target.closest('[data-profile-track]');
        if (track) openCardModal(track.dataset.profileTrack);
      });
    }

    function populateArScoreOptions(user, list) {
      const sel = $('#oc-ar-score');
      if (!sel) return;
      const rated = ratedListForMetric(user, list, arScoreMetric);
      const values = Array.from(new Set(rated.map(r => r.score))).sort((a, b) => a - b);
      const prev = sel.value;
      sel.innerHTML = `<option value="">Любая ${metricLabel(arScoreMetric)}</option>` + values.map(v => `<option value="${v}">${formatScore(v)}</option>`).join('');
      sel.value = values.map(String).includes(prev) ? prev : '';
      arScoreFilter = sel.value;
    }

    function ratingTimestampFor(entry, user) {
      const values = entry?.ratingUpdatedAt || {};
      const direct = values[user];
      if (direct) return entryTimestamp({ createdAt: direct });
      const normalizedUser = normalizedAccountName(user);
      const matchedKey = Object.keys(values).find(key => normalizedAccountName(key) === normalizedUser);
      return matchedKey ? entryTimestamp({ createdAt: values[matchedKey] }) : 0;
    }

    function formatRatingDate(timestamp) {
      if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
      return new Intl.DateTimeFormat('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
      }).format(new Date(timestamp));
    }

    function updateAllRatingsSortLabel() {
      const button = $('#oc-ar-sort');
      if (!button) return;
      const descending = arSortDir === 'desc';
      const labels = {
        score: descending ? 'Сначала высокие ↓' : 'Сначала низкие ↑',
        recent: descending ? 'Сначала новые ↓' : 'Сначала старые ↑',
        title: descending ? 'От Я до А ↓' : 'От А до Я ↑',
        release: descending ? 'Сначала новые ↓' : 'Сначала старые ↑'
      };
      button.textContent = labels[arSortMode] || labels.score;
    }

    function renderAllRatings(user, list) {
      const root = $('#oc-allratings-list');
      if (!root) return;
      if (!user) {
        root.innerHTML = '<div class="oc-empty">Выберите пользователя</div>';
        return;
      }

      const editable = topMode === 'manual' && manualEditMode && !!myName && manualSameUser(user, myName);
      let rated = ratedListForMetric(user, list, arScoreMetric);
      if (editable) {
        ['OP', 'ED'].forEach(type => ensureManualOrderForEditing(user, type));
        if (!manualShowHidden) rated = rated.filter(({ entry }) => !isManualHidden(user, entry.type, entry.id));
      }
      if (arScoreFilter !== '') rated = rated.filter(r => String(r.score) === String(arScoreFilter));
      rated.sort((a, b) => {
        const direction = arSortDir === 'asc' ? 1 : -1;
        if (arSortMode === 'recent') {
          const timeDiff = ratingTimestampFor(a.entry, user) - ratingTimestampFor(b.entry, user);
          if (timeDiff !== 0) return timeDiff * direction;
        } else if (arSortMode === 'title') {
          const titleDiff = compareNatural(a.entry.title, b.entry.title);
          if (titleDiff !== 0) return titleDiff * direction;
        } else if (arSortMode === 'release') {
          const yearDiff = (Number(a.entry.year) || 0) - (Number(b.entry.year) || 0);
          if (yearDiff !== 0) return yearDiff * direction;
          const seasonDiff = SEASON_ORDER.indexOf(a.entry.season) - SEASON_ORDER.indexOf(b.entry.season);
          if (seasonDiff !== 0) return seasonDiff * direction;
        } else {
          const scoreDiff = a.score - b.score;
          if (scoreDiff !== 0) return scoreDiff * direction;
        }
        return compareNatural(a.entry.title, b.entry.title);
      });

      if (!rated.length) {
        root.innerHTML = '<div class="oc-empty">Нет оценок по выбранным фильтрам</div>';
        return;
      }

      const ratingsPageSize = 50;
      allRatingsPage = clampPage(allRatingsPage, rated.length, ratingsPageSize);
      const page = pageSlice(rated, allRatingsPage, ratingsPageSize);
      const rowsHtml = page.items.map(r => {
        const e = r.entry;
        const pos = manualPositionFor(user, e.type, e.id, editable);
        const canDeleteRating = !!myName && manualSameUser(user, myName);
        const hiddenInEditor = editable && isManualHidden(user, e.type, e.id);
        const manualControls = editable ? `
            ${hiddenInEditor ? `<button type="button" class="oc-ar-top-btn" data-action="all-unhide-manual" data-type="${e.type}" data-id="${e.id}" title="Вернуть в список редактирования">Вернуть</button>` : `
              <button type="button" class="oc-ar-rank-btn" data-action="all-set-rank" data-type="${e.type}" data-id="${e.id}" title="Ввести точное место в ручном топе">№ ${pos || '—'}</button>
              ${(!pos || pos > 100) ? `<button type="button" class="oc-ar-top-btn" data-action="all-to-top100" data-type="${e.type}" data-id="${e.id}" title="Поставить на 100-е место и вытолкнуть текущий 100-й ниже">В топ-100</button>` : ''}
              <button type="button" class="oc-ar-top-btn" data-action="all-hide-manual" data-type="${e.type}" data-id="${e.id}" title="Скрыть только из списка редактирования">Скрыть</button>
            `}` : '';
        const deleteControl = canDeleteRating ? `<button type="button" class="oc-ar-top-btn" data-action="all-delete-rating" data-id="${e.id}" title="Удалить твою оценку">Удалить оценку</button>` : '';
        const controls = manualControls + deleteControl;
        const detailBits = [];
        const totalVal = scoreFor(e, user);
        const songVal = songScoreFor(e, user);
        const visualVal = visualScoreFor(e, user);
        if (arScoreMetric !== 'total' && totalVal !== null) detailBits.push('общая: ' + formatScore(totalVal));
        if (arScoreMetric !== 'song' && songVal !== null) detailBits.push('песня: ' + formatScore(songVal));
        if (arScoreMetric !== 'visual' && visualVal !== null) detailBits.push('визуал: ' + formatScore(visualVal));
        if (arSortMode === 'recent') {
          const ratedAt = formatRatingDate(ratingTimestampFor(e, user));
          if (ratedAt) detailBits.push('оценено: ' + ratedAt);
        }
        const comment = ratingCommentFor(e, user);
        const extraHtml = (detailBits.length ? `<div class="oc-profile-meta">${escapeHtml(detailBits.join(' · '))}</div>` : '') +
          (comment ? `<div class="oc-profile-rating-comment">💬 ${escapeHtml(comment)}</div>` : '');
        return renderUnifiedEntryCard(e, {
          scoreText: formatScore(r.score),
          scoreSub: metricLabel(arScoreMetric),
          fields: ['performers'],
          extraHtml,
          controlsHtml: controls,
          showMissingLink: false,
          className: `compact allratings-card${editable ? ' editable' : ''}${controls ? ' has-controls' : ''}`
        });
      }).join('');

      const scope = 'allratings';
      const pager = paginationHtml(scope, allRatingsPage, rated.length, ratingsPageSize);
      root.innerHTML = pager + '<div class="oc-compact-ratings-grid">' + rowsHtml + '</div>' + pager;
      bindPagination(root, scope, () => allRatingsPage, value => {
        allRatingsPage = clampPage(value, rated.length, ratingsPageSize);
      }, () => renderAllRatings(user, list));

      root.querySelectorAll('[data-action="open-card"]').forEach(el => el.addEventListener('click', () => openCardModal(el.getAttribute('data-id'))));

      if (editable) {
        root.querySelectorAll('[data-action="all-set-rank"]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const type = btn.getAttribute('data-type');
            if (promptManualRank(user, type, id)) {
              renderProfile();
              setStatus('Место в ручном топе обновлено. Нажми «Сохранить топ-100», чтобы отправить всем.');
            }
          });
        });
        root.querySelectorAll('[data-action="all-to-top100"]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const type = btn.getAttribute('data-type');
            if (moveManualRankToTop100(user, type, id)) {
              renderProfile();
              setStatus('Трек добавлен в Топ-100 локально. Нажми «Сохранить топ-100».');
            }
          });
        });
        root.querySelectorAll('[data-action="all-hide-manual"]').forEach(btn => {
          btn.addEventListener('click', () => {
            hideManualCandidate(user, btn.getAttribute('data-type'), btn.getAttribute('data-id'));
            renderProfile();
            setStatus('Скрыто из списка редактирования. Это не удаляет оценку и не влияет на сохранённый топ.');
          });
        });
        root.querySelectorAll('[data-action="all-unhide-manual"]').forEach(btn => {
          btn.addEventListener('click', () => {
            unhideManualCandidate(user, btn.getAttribute('data-type'), btn.getAttribute('data-id'));
            renderProfile();
            setStatus('Вернул в список редактирования.');
          });
        });
      }
      root.querySelectorAll('[data-action="all-delete-rating"]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-id');
          if (!window.confirm('Удалить твою оценку?')) return;
          await deleteCurrentRating(id, myName, 'public');
        });
      });
    }

    function renderProfileList(containerId, list, user, opts) {
      opts = opts || {};
      const container = $(containerId);
      if (!container) return;
      if (!user) {
        container.innerHTML = '<div class="oc-empty">Выберите пользователя</div>';
        return;
      }
      if (!list.length) {
        const manualEmpty = opts && opts.manual;
        container.innerHTML = `<div class="oc-empty">${manualEmpty ? 'Нет сохранённого ручного топа для этого типа' : 'Нет треков'}</div>`;
        return;
      }
      const editable = !!opts.editable;
      const type = opts.type || 'OP';
      const fullOrder = editable ? manualOrderFor(user, type, true) : [];
      const visibleList = list.slice(0, 100);
      const html = visibleList.map((item, idx) => {
        const absoluteIdx = idx;
        const rankClass = absoluteIdx === 0 ? 'gold' : absoluteIdx === 1 ? 'silver' : absoluteIdx === 2 ? 'bronze' : '';
        const e = item.entry;
        const absolutePos = editable ? manualPositionFor(user, type, e.id, true) : (absoluteIdx + 1);
        const rankLabel = editable ? absolutePos : (absoluteIdx < 3 ? ['①','②','③'][absoluteIdx] : (absoluteIdx + 1));
        const yearBit = e.year ? `${e.year}${e.season ? ' · ' + SEASON_LABEL[e.season] : ''}` : '';
        const orderIdx = editable ? fullOrder.indexOf(e.id) : -1;
        const moveButtons = editable ? `
            <div class="oc-move-btns">
              <button class="oc-move-btn" data-action="move-up" data-type="${type}" data-id="${e.id}" ${orderIdx <= 0 ? 'disabled' : ''} title="Выше">▲</button>
              <button class="oc-move-btn" data-action="move-down" data-type="${type}" data-id="${e.id}" ${(orderIdx === -1 || orderIdx >= fullOrder.length - 1) ? 'disabled' : ''} title="Ниже">▼</button>
            </div>` : '';
        const rowActions = editable ? `
            <div class="oc-manual-row-actions">
              <button type="button" class="oc-ar-top-btn" data-action="remove-from-top" data-type="${type}" data-id="${e.id}" title="Убрать из текущего топ-100, оценки при этом останутся">Удалить из топа</button>
            </div>` : '';
        const rankHtml = editable
          ? `<button type="button" class="oc-rank-jump-btn" data-action="set-rank" data-type="${type}" data-id="${e.id}" title="Кликните, чтобы ввести место вручную">${rankLabel}</button>`
          : `<div class="oc-profile-rank ${rankClass}">${rankLabel}</div>`;
        return `
          <div class="oc-profile-item${editable ? ' manual' : ''}">
            ${rankHtml}
            ${imgHtml(e, 'oc-profile-thumb')}
            <div>
              <div class="oc-profile-name"><span class="oc-clickable-title" data-action="open-card" data-id="${e.id}">${escapeHtml(e.title)}</span> ${animeLinks(e)}</div>
              ${yearBit ? `<div class="oc-profile-meta">${escapeHtml(yearBit)}</div>` : ''}
              ${ratingCommentFor(e, user) ? `<div class="oc-profile-rating-comment">💬 ${escapeHtml(ratingCommentFor(e, user))}</div>` : ''}
            </div>
            ${moveButtons}
            ${rowActions}
          </div>
        `;
      }).join('');
      container.innerHTML = html;
      container.querySelectorAll('[data-action="open-card"]').forEach(el => el.addEventListener('click', () => openCardModal(el.getAttribute('data-id'))));

      if (editable) {
        container.querySelectorAll('[data-action="set-rank"]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const type = btn.getAttribute('data-type');
            if (promptManualRank(user, type, id)) {
              renderProfile();
              setStatus('Место в ручном топе обновлено. Нажми «Сохранить топ-100», чтобы отправить всем.');
            }
          });
        });
        container.querySelectorAll('[data-action="move-up"]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const type = btn.getAttribute('data-type');
            if (moveManualRankByOffset(user, type, id, -1)) {
              renderProfile();
            }
          });
        });
        container.querySelectorAll('[data-action="move-down"]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const type = btn.getAttribute('data-type');
            if (moveManualRankByOffset(user, type, id, 1)) {
              renderProfile();
            }
          });
        });
        container.querySelectorAll('[data-action="remove-from-top"]').forEach(btn => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-id');
            const type = btn.getAttribute('data-type');
            if (!window.confirm('Убрать из текущего топ-100? Оценка останется, трек можно будет вернуть кнопкой «В топ-100».')) return;
            if (removeManualRankFromTop100(user, type, id)) {
              renderProfile();
              setStatus('Удалено из топ-100 локально. Нажми «Сохранить топ-100».');
            }
          });
        });
      }
    }

    function renderProfileRerate(user) {
      if (!profileReratePanel) return;
      if (!user) {
        profileReratePanel.innerHTML = '<div class="oc-empty">Выберите пользователя.</div>';
        return;
      }
      const own = Boolean(myName && manualSameUser(user, myName));
      if (!own) {
        profileReratePanel.innerHTML = '<div class="oc-empty">Список переоценки виден только владельцу профиля.</div>';
        return;
      }
      const rows = rerateIdsFor(user).map(id => entriesById.get(String(id))).filter(Boolean);
      if (!rows.length) {
        profileReratePanel.innerHTML = `<div class="oc-rerate-profile-head"><div><h2>На переоценку</h2><p>Отмечай уже оценённые треки флажком в разделе сезонов — они появятся здесь.</p></div></div><div class="oc-empty">Флажков пока нет.</div>`;
        return;
      }
      const cards = rows.map(entry => {
        const publicScore = scoreFor(entry, user);
        const personalScore = personalScoreFor(entry, user);
        const usesPersonalScore = isPersonalScale() && personalScore !== null;
        const visibleScore = usesPersonalScore ? personalScore : (publicScore !== null ? publicScore : personalScore);
        const scoreText = visibleScore === null ? '—' : (usesPersonalScore ? formatFiveScore(visibleScore) : formatScore(visibleScore));
        return renderUnifiedEntryCard(entry, {
          scoreText,
          scoreSub: usesPersonalScore ? 'личная шкала' : 'твоя оценка',
          fields: ['performers'],
          showMissingLink: false,
          controlsHtml: `<button type="button" class="oc-secondary-btn" data-profile-rerate-one="${escapeHtml(entry.id)}">Переоценить</button><button type="button" class="oc-secondary-btn oc-rerate-remove-btn" data-profile-rerate-remove="${escapeHtml(entry.id)}">Снять флажок</button>`,
          className: 'compact rerate-profile-card has-controls'
        });
      }).join('');
      profileReratePanel.innerHTML = `<div class="oc-rerate-profile-head"><div><h2>На переоценку · ${rows.length}</h2><p>После сохранённой повторной оценки флажок снимается автоматически.</p></div><button type="button" class="oc-addbtn" data-profile-rerate-start>Начать переоценку</button></div><div class="oc-rerate-profile-list">${cards}</div>`;
      profileReratePanel.querySelectorAll('[data-action="open-card"]').forEach(element => {
        element.addEventListener('click', () => openCardModal(element.getAttribute('data-id')));
      });
    }

    function resumeActivities() {
      const uid = currentPersonalUid();
      if (!uid) return [];
      const rating = savedRatingSession();
      const blind = savedBlindSession();
      const game = readGameActivity(uid);
      return [
        rating && { kind: 'rating', label: rating.label || 'Очередь оценки', saved: rating },
        blind && { kind: 'blind', label: 'Слепая переоценка', saved: blind },
        game && { kind: 'game', label: resumableGames[game.mode], saved: game }
      ].filter(activity => activity && (activity.kind === 'game'
        || activity.saved.ids.length > Math.max(0, Number(activity.saved.index) || 0)))
        .sort((a, b) => (Number(b.saved.savedAt) || 0) - (Number(a.saved.savedAt) || 0));
    }

    function profileResumeActivity() {
      return manualSameUser(profileUser, myName) ? resumeActivities()[0] : null;
    }

    function renderHomeResume() {
      const panel = $('#oc-continue');
      if (!panel) return;
      panel.replaceChildren();
      panel.hidden = !currentPersonalUid() || !myName;
      if (panel.hidden) return;
      const add = (label, action) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.addEventListener('click', action);
        panel.append(button);
      };
      const activities = resumeActivities();
      for (const activity of activities) {
        const { saved, kind, label } = activity;
        const progress = kind === 'game' ? '' : ' · ' + (Number(saved.index || 0) + 1) + '/' + saved.ids.length;
        add('Продолжить · ' + label + progress, event => resumeProfileActivity(event, activity));
      }
      const later = rateLaterIdsFor().filter(id => entriesById.has(id));
      if (later.length && !activities.some(a => a.saved.mode === 'rate-later')) {
        add('Оценить позже · ' + later.length, () => window.OC_APP_BRIDGE.startRatingQueue(later, {
          mode: 'rate-later', label: 'Оценить позже'
        }));
      }
      const daily = dailyCurrentState();
      if (daily.available && !daily.done) add('Дейлик · ' + daily.ids.length, () => startDailyRating());
      try {
        const uid = currentPersonalUid();
        const code = localStorage.getItem('aboba-tournament:' + uid);
        if (code && /^[a-z0-9]{1,12}$/i.test(code)) {
          add('Вернуться в турнир · ' + code, () => location.assign('events.html?mode=tournaments&tournament=' + code));
        }
        for (const type of ['OP', 'ED']) {
          const key = weekInfo().key + '-' + type;
          const saved = JSON.parse(localStorage.getItem('aboba-weekly-v1:' + uid + ':' + key));
          if (saved?.weekly?.owner === uid && !saved.completed && saved.answers?.length < 30) {
            add('Продолжить ' + type + ' · ' + saved.answers.length + '/30', () =>
              location.assign('events.html?mode=guess&weekly=' + type));
          }
        }
      } catch (_) {}
      const weekly = document.createElement('a');
      weekly.href = 'events.html?mode=guess#weekly';
      weekly.textContent = 'Угадайка недели · OP / ED';
      panel.append(weekly);
    }

    function renderProfileResume() {
      const panel = $('#oc-profile-resume');
      if (!panel) return;
      const activity = profileResumeActivity();
      panel.hidden = !activity;
      if (!activity) return;
      panel.querySelector('[data-resume-label]').textContent = activity.label;
      panel.querySelector('[data-resume-progress]').textContent = activity.kind === 'game'
        ? '' : `Трек ${Math.max(0, Number(activity.saved.index) || 0) + 1} из ${activity.saved.ids.length}`;
    }

    async function readResumeEntries(saved) {
      const result = new Map(saved.ids.map(id => [String(id), entriesById.get(String(id))]).filter(([, entry]) => entry));
      const missing = [...new Set(saved.ids.map(String).filter(id => !result.has(id)))];
      if (!missing.length) return result;
      const db = await waitForFirebaseDb();
      const rows = await new Promise((resolve, reject) => {
        const stop = db.watchOpeningsByIds(missing, (data, meta) => {
          stop();
          if (meta?.error) reject(new Error('Не удалось загрузить сохранённые треки.'));
          else resolve(data);
        });
      });
      const loaded = new Map(rows.map(row => [String(row.id), normalizeEntryFromFirebase(row)]));
      mergeOpeningRatings(loaded);
      loaded.forEach((entry, id) => result.set(id, entry));
      return result;
    }

    async function resumeProfileActivity(event, homeActivity) {
      const activity = homeActivity || profileResumeActivity();
      if (!activity) return;
      const { saved, kind } = activity;
      if (kind === 'game') {
        location.assign(`events.html?mode=${encodeURIComponent(saved.mode)}&resume=1`);
        return;
      }
      const uid = currentPersonalUid();
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const queueEntries = await readResumeEntries(saved);
        if (uid !== currentPersonalUid()) return;
        if (homeActivity ? activeTab !== 'chart' : activeTab !== 'profile' || !manualSameUser(profileUser, myName)) return;
        const scale = kind === 'blind' ? (saved.scale === 'half' ? 'half' : 'int') : saved.context?.scale;
        if (['int', 'half', 'five'].includes(scale) && scale !== ratingScale) {
          void saveScale(scale);
          if (scaleSelect) scaleSelect.value = scale;
        }
        if (kind === 'blind') { resumeBlindRerating(saved, queueEntries); return; }
        evaluatorMode = saved.mode;
        activeEntityQueueLabel = activity.label;
        activeRatingQueueContext = saved.context || {};
        if (activeRatingQueueContext.year && SEASON_LABEL[activeRatingQueueContext.season]) {
          selectedSeason = { year: Number(activeRatingQueueContext.year), season: activeRatingQueueContext.season };
        }
        setResumedQueue(saved, queueEntries);
        renderEvaluator();
      } catch (error) {
        setStatus(error?.message || 'Не удалось открыть сохранённую очередь.', true);
      } finally {
        button.disabled = false;
      }
    }

    $('#oc-profile-resume button')?.addEventListener('click', resumeProfileActivity);
    window.addEventListener('pageshow', () => { if (activeTab === 'profile') renderProfileResume(); else if (activeTab === 'chart') renderHomeResume(); });

    $('#oc-create-profile')?.addEventListener('click',showRegistrationModal);
    $('#oc-tier-return')?.addEventListener('click', () => {
      const {year,season,type} = tierSelection;
      selectedSeason = {year:Number(year),season};
      expandedYear = Number(year);
      seasonType = type;
      document.querySelector('[data-tab="season"]').click();
    });
    document.querySelectorAll('[data-rank]').forEach(button => button.onclick = () =>
      document.querySelector('.oc-tab-btn[data-tab="' + button.dataset.rank + '"]').click());
    let profileOverviewRenderKey = '';
    function renderProfile() {
      populateProfileUsers();
      profileUser = profileUserSelect.value;
      const view = profilePanel?.dataset.profileView || 'overview';
      renderProfileResume();
      renderProfileAppearance(profileUser, dailyProfileFor(profileUser), Boolean(currentPersonalUid() && manualSameUser(profileUser, myName)));
      const top100Only = view === 'top100';
      if (registerNameInput && (!registerNameInput.value || normalizedAccountName(registerNameInput.value) === normalizedAccountName(myName))) {
        registerNameInput.value = myName || '';
      }
      if (profilePanel && !top100Only) {
        profilePanel.dataset.profileRatingsReady = String(
          firebaseRatingsScope !== 'none' && remoteDataState.ratings.ready && remoteDataState.openings.ready
        );
        if (view === 'overview' || view === 'comparison') {
          profilePanel.dataset.profileRatingCount = String(ratedListFor(profileUser, entries).length);
        }
      }
      if (!top100Only) {
        if (view === 'overview' || view === 'statistics') {
          const key = JSON.stringify([view, dataVersion, manualRanksVersion, profileUser, ratingScale]);
          if (profileOverviewRenderKey !== key) {
            if (view === 'overview') renderProfileOverview(profileUser, entries);
            else renderProfileStats(computeProfileStats(profileUser, entries), profileUser);
            profileOverviewRenderKey = key;
          }
        } else if (view === 'ratings') {
          const list = applyFilters(entries);
          populateArScoreOptions(profileUser, list);
          renderAllRatings(profileUser, list);
        } else if (view === 'rerate') {
          renderProfileRerate(profileUser);
        } else if (view === 'daily') {
          renderDailyProfilePanel();
        }
        // Comparison and invitations have their own route modules.
        return;
      }
      const topFiltered = applyFiltersIgnoringType(entries);

      function topForScore(type) {
        const manualOrder = manualOrderFor(profileUser, type);
        const manualIndex = new Map(manualOrder.map((id, idx) => [id, idx]));
        const list = topFiltered
          .filter(e => e.type === type && e.scores && profileUser && e.scores[profileUser] !== undefined)
          .map(e => ({ entry: e, score: e.scores[profileUser] }));
        list.sort((a, b) => {
          const scoreDiff = b.score - a.score;
          if (scoreDiff !== 0) return scoreDiff;
          const ai = manualIndex.has(a.entry.id) ? manualIndex.get(a.entry.id) : Number.POSITIVE_INFINITY;
          const bi = manualIndex.has(b.entry.id) ? manualIndex.get(b.entry.id) : Number.POSITIVE_INFINITY;
          if (ai !== bi) return ai - bi;
          return compareNatural(a.entry.title, b.entry.title);
        });
        return list.slice(0, 100);
      }

      let topFilteredById = null;
      function topForManual(type) {
        const ownProfile = !!myName && manualSameUser(profileUser, myName);
        const order = manualOrderFor(profileUser, type, manualEditMode && ownProfile);
        topFilteredById ||= new Map(topFiltered.map(entry => [String(entry.id), entry]));
        return order
          .map(id => {
            const entry = topFilteredById.get(String(id));
            const e = entry?.type === type ? entry : null;
            return e ? { entry: e, score: scoreFor(e, profileUser) } : null;
          })
          .filter(Boolean)
          .slice(0, 100);
      }

      const isOwnProfile = !!myName && manualSameUser(profileUser, myName);
      const canEdit = topMode === 'manual' && manualEditMode && isOwnProfile;
      const opList = topMode === 'manual' ? topForManual('OP') : topForScore('OP');
      const edList = topMode === 'manual' ? topForManual('ED') : topForScore('ED');

      renderProfileList('#oc-profile-op', opList, profileUser, { editable: canEdit, type: 'OP', manual: topMode === 'manual' });
      renderProfileList('#oc-profile-ed', edList, profileUser, { editable: canEdit, type: 'ED', manual: topMode === 'manual' });

      const labelText = '(вручную)';
      $('#oc-topmode-label-op').textContent = labelText;
      $('#oc-topmode-label-ed').textContent = labelText;
      const hintEl = $('#oc-topmode-hint');
      if (topMode === 'manual') {
        hintEl.style.display = 'block';
        hintEl.textContent = canEdit
          ? 'Режим редактирования: меняй места, затем нажми «Сохранить топ-100», чтобы порядок стал виден всем.'
          : `Показан сохранённый ручной топ пользователя — порядок статичный, не пересчитывается сам по оценке.`;
      } else {
        hintEl.style.display = 'none';
        hintEl.textContent = '';
      }

      const manualEditBtn = $('#oc-manual-edit-btn');
      const manualSaveBtn = $('#oc-manual-save-btn');
      const isOwnManual = !!myName && manualSameUser(profileUser, myName) && topMode === 'manual';
      if (manualEditBtn) {
        manualEditBtn.disabled = !isOwnManual;
        manualEditBtn.classList.toggle('active', canEdit);
        manualEditBtn.textContent = canEdit ? 'Просмотр' : 'Редактировать';
      }
      if (manualSaveBtn) {
        manualSaveBtn.disabled = !isOwnManual;
        manualSaveBtn.classList.toggle('active', manualDirty);
      }
      if (manualHiddenToggleBtn) {
        const hiddenCount = manualHiddenCount(profileUser);
        manualHiddenToggleBtn.disabled = !canEdit || hiddenCount === 0;
        manualHiddenToggleBtn.style.display = canEdit ? '' : 'none';
        manualHiddenToggleBtn.classList.toggle('active', manualShowHidden);
        manualHiddenToggleBtn.textContent = manualShowHidden ? `Скрыть скрытые (${hiddenCount})` : `Показать скрытые (${hiddenCount})`;
      }

    }

    function setTopMode(mode) {
      topMode = mode;
      manualEditMode = false;
      profileTopPage = { OP: 1, ED: 1 };
      allRatingsPage = 1;
      $('#oc-topmode-score').classList.toggle('active', mode === 'score');
      $('#oc-topmode-manual').classList.toggle('active', mode === 'manual');
      renderProfile();
    }


    function computeGlobalScoreTop(type, scope = 'all') {
      const minVotes = scope === 'admins' ? 1 : MIN_PUBLIC_VOTES;
      const rows = entries
        .filter(e => e.type === type && !entryIsMovie(e))
        .map(e => ({
          entry: e,
          avgScore: scope === 'admins' ? adminAvg(e.scores, minVotes) : avg(e.scores, minVotes),
          count: scope === 'admins' ? adminRatingCount(e.scores) : ratingCount(e.scores),
          mode: 'score'
        }))
        .filter(r => r.avgScore !== null)
        .sort((a, b) => b.avgScore - a.avgScore || b.count - a.count || compareNatural(a.entry.title, b.entry.title));
      if (rows.length <= 100) return rows;
      const cutoff = rows[99].avgScore;
      return rows.filter((row, idx) => idx < 100 || Math.abs(row.avgScore - cutoff) < 0.0001);
    }

    function cachedGlobalTop(type, scope) {
      const key = `${type}|${scope}|${dataVersion}`;
      if (globalTopCache.has(key)) return globalTopCache.get(key);
      const rows = computeGlobalScoreTop(type, scope);
      globalTopCache.set(key, rows);
      return rows;
    }

    function renderGlobalTop100() {
      const listEl = $('#oc-globaltop-list');
      const summaryEl = $('#oc-globaltop-summary');
      if (!listEl) return;
      if (!isAdmin()) globalTopScope = 'all';
      document.querySelectorAll('[data-globaltop-type]').forEach(btn => btn.classList.toggle('active', btn.dataset.globaltopType === globalTopType));
      document.querySelectorAll('[data-globaltop-scope]').forEach(btn => btn.classList.toggle('active', btn.dataset.globaltopScope === globalTopScope));
      const rows = cachedGlobalTop(globalTopType, globalTopScope);
      const scopeLabel = globalTopScope === 'admins' ? 'Только администраторы.' : 'Все пользователи, включая администраторов.';
      if (summaryEl) summaryEl.textContent = `${scopeLabel} ${globalTopType} · Треков: ${rows.length}`;
      if (!rows.length) {
        listEl.innerHTML = '<div class="oc-empty">Пока нет треков с достаточным числом оценок.</div>';
        return;
      }
      const visibleRows = rows.slice(0, globalTopRenderLimit);
      listEl.innerHTML = `<div class="oc-profile-list">${visibleRows.map((row, idx) => {
        const e = row.entry;
        const rankClass = idx === 0 ? 'gold' : idx === 1 ? 'silver' : idx === 2 ? 'bronze' : '';
        const yearBit = e.year ? `${e.year}${e.season ? ' · ' + SEASON_LABEL[e.season] : ''}` : '';
        const metric = `<div class="oc-profile-score">${formatScore(row.avgScore)}</div><div class="oc-globaltop-details">Оценок: ${row.count}</div>`;
        return `<div class="oc-profile-item">
          <div class="oc-profile-rank ${rankClass}">${idx + 1}</div>
          ${imgHtml(e, 'oc-profile-thumb')}
          <div>
            <div class="oc-profile-name"><span class="oc-clickable-title" data-action="open-card" data-id="${e.id}">${escapeHtml(e.title)}</span> ${animeLinks(e)}</div>
            ${yearBit ? `<div class="oc-profile-meta">${escapeHtml(yearBit)}</div>` : ''}
          </div>
          <div class="oc-globaltop-metrics">${metric}</div>
        </div>`;
      }).join('')}${progressiveMoreMarkup('global-top', visibleRows.length, rows.length)}</div>`;
      listEl.querySelectorAll('[data-action="open-card"]').forEach(el => el.addEventListener('click', () => openCardModal(el.getAttribute('data-id'))));
      installProgressiveAutoload(listEl, 'global-top', () => {
        globalTopRenderLimit += 30;
        renderGlobalTop100();
      });
    }

    function ratingStepsDesc() {
      const steps = [];
      for (let v = 10; v >= 1; v--) steps.push(v);
      return steps;
    }

    function tierStepsDesc() {
      if (isPersonalScale()) return [5, 4, 3, 2, 1];
      return ratingStepsDesc();
    }

    function tierScoreForEntry(entry, user) {
      return isPersonalScale() ? personalScoreFor(entry, user) : scoreFor(entry, user);
    }

    function tierItemPriority(entry, user, row) {
      const value = tierScoreForEntry(entry, user);
      return isPersonalScale() || value === Number(row) ? 1 : value > Number(row) ? 0 : 2;
    }

    function baseTierRowForScore(score) {
      if (isPersonalScale()) {
        const num = normalizeOptionalNumber(score);
        if (num === null) return null;
        return Math.max(1, Math.min(5, Math.round(num)));
      }
      const num = normalizePublicScore(score);
      if (num === null) return null;
      return Math.max(1, Math.min(10, Math.floor(num)));
    }

    function allowedTierRowsForScore(score) {
      if (isPersonalScale()) {
        const row = baseTierRowForScore(score);
        return row === null ? [] : [row];
      }
      const num = normalizePublicScore(score);
      if (num === null) return [];
      if (Math.abs(num - Math.round(num)) < 0.0001) return [Math.max(1, Math.min(10, Math.round(num)))];
      const low = Math.max(1, Math.min(10, Math.floor(num)));
      const high = Math.max(1, Math.min(10, Math.ceil(num)));
      return Array.from(new Set([low, high]));
    }

    function tierRowForEntry(user, type, year, season, entry) {
      const score = tierScoreForEntry(entry, user);
      const allowed = allowedTierRowsForScore(score);
      if (!allowed.length) return null;
      const placements = tierPlacementsForContext(user, type, year, season);
      const custom = placements && placements[entry.id] !== undefined ? Number(placements[entry.id]) : null;
      return custom !== null && allowed.includes(custom) ? custom : allowed[0];
    }

    const tierPalette = ['#fa7077', '#ff887d', '#f4a278', '#f6bc72', '#f1cc6e', '#e7dc72', '#d2e675', '#a8dd79', '#8dd57d', '#7ed382'];

    function tierRowStyle(score) {
      const index = isPersonalScale() ? Math.round((score - 1) * 9 / 4) : score - 1;
      return `--tier-accent: ${tierPalette[index]};`;
    }

    function tierBoardTitle(type) {
      return `АБОБА: тир-лист ${type === 'ED' ? 'эндингов' : 'опенингов'}`;
    }

    function tierBoardCaption(season, year, count) {
      return `${SEASON_LABEL[season]} ${year}, ${myName}. Оценено: ${count}`;
    }

    function tierOrderForContext(user, type, year, season, score) {
      const keys = manualCandidateKeys(user);
      for (const candidate of keys) {
        const val = tierOrders[tierOrderKey(candidate, type, year, season, score)];
        if (Array.isArray(val)) return val;
      }
      return tierOrders[tierOrderKey(user, type, year, season, score)] || [];
    }

    function tierPlacementsForContext(user, type, year, season) {
      const keys = manualCandidateKeys(user);
      for (const candidate of keys) {
        const val = tierPlacements[tierContextKey(candidate, type, year, season)];
        if (val && typeof val === 'object') return val;
      }
      return tierPlacements[tierContextKey(user, type, year, season)] || {};
    }

    function orderedTierItems(user, type, year, season, score) {
      const items = entries.filter(e =>
        e.type === type &&
        Number(e.year) === Number(year) &&
        e.season === season &&
        tierScoreForEntry(e, user) !== null &&
        tierRowForEntry(user, type, year, season, e) === Number(score)
      );
      const saved = tierOrderForContext(user, type, year, season, score);
      const byId = new Map(items.map(e => [e.id, e]));
      const ordered = saved.filter(id => byId.has(id)).map(id => byId.get(id));
      const used = new Set(ordered.map(e => e.id));
      const rest = items.filter(e => !used.has(e.id)).sort((a, b) => compareNatural(a.title, b.title));
      return ordered.concat(rest).sort((a, b) => tierItemPriority(a, user, score) - tierItemPriority(b, user, score));
    }

    function renderTierList() {
      const container = $('#oc-tier-list');
      if (!container) return;
      const typeSel = $('#oc-tier-type');
      const yearSel = $('#oc-tier-year');
      const seasonSel = $('#oc-tier-season');
      if (typeSel) typeSel.value = tierSelection.type;
      if (yearSel) yearSel.value = String(tierSelection.year);
      if (seasonSel) seasonSel.value = tierSelection.season;
      if (!myName) {
        container.innerHTML = '<div class="oc-empty">Введите никнейм, чтобы строить личный тир-лист.</div>';
        return;
      }
      const seasonItems = entries.filter(e => e.type === tierSelection.type && Number(e.year) === Number(tierSelection.year) && e.season === tierSelection.season);
      const ratedCount = seasonItems.filter(e => tierScoreForEntry(e, myName) !== null).length;
      if (!seasonItems.length) {
        container.innerHTML = '<div class="oc-empty">В этом сезоне нет треков выбранного типа.</div>';
        return;
      }
      if (!ratedCount) {
        container.innerHTML = isPersonalScale()
          ? '<div class="oc-empty">У тебя пока нет отметок 1–5 в этом сезоне. Оцени сезон по пятибалльному чеклисту — и карточки сами появятся в нужных рядах.</div>'
          : '<div class="oc-empty">У тебя пока нет оценок в этом сезоне. Оцени сезон — и карточки сами появятся в нужных рядах.</div>';
        return;
      }
      const rows = tierStepsDesc().map(score => {
        const items = orderedTierItems(myName, tierSelection.type, tierSelection.year, tierSelection.season, score);
        const cards = items.map(e => {
          const title = escapeHtml(e.title);
          const source = escapeHtml(normalizeUrl(e.image || ''));
          const fallback = escapeHtml(normalizeUrl(e.fallbackImage || ''));
          const bg = source || fallback ? `<img class="oc-track-image"${coverPositionAttribute(e)} loading="lazy" decoding="async" draggable="false" src="${source || fallback}" data-fallback="${fallback}" alt="" referrerpolicy="no-referrer">` : `<span>${escapeHtml(e.type)}</span>`;
          return `<div class="oc-tier-card" draggable="true" tabindex="0" aria-label="${title}. Перемещение: влево и вправо" data-tier-card="1" data-id="${escapeHtml(e.id)}" data-score="${score}" data-tier-priority="${tierItemPriority(e, myName, score)}" title="${title}">
            ${bg}<div class="oc-tier-card-title">${title}</div>
          </div>`;
        }).join('');
        const label = tierLabelFor(myName, tierSelection.type, tierSelection.year, tierSelection.season, score);
        const labelIsCustom = label !== tierDefaultLabel(score);
        return `<div class="oc-tier-row" data-tier-score="${score}" style="${tierRowStyle(score)}">
          <button type="button" class="oc-tier-label" data-tier-label="1" data-score="${score}" title="Переименовать тир">
            <span class="${labelIsCustom ? 'oc-tier-label-custom' : 'oc-tier-label-score'}">${escapeHtml(label)}</span>
            <span class="oc-tier-label-count" data-tier-count>${items.length} шт.</span>
          </button>
          <div class="oc-tier-dropzone" data-tier-drop="1" data-score="${score}">${cards}</div>
        </div>`;
      }).join('');
      const { season, year, type } = tierSelection;
      const subtitle = tierBoardCaption(season, year, ratedCount);
      container.innerHTML = `<div class="oc-tier-board"><header class="oc-tier-board-head"><strong>${tierBoardTitle(type)}</strong><span>${escapeHtml(subtitle)}</span></header>${rows}</div>`;
      bindTierDnD();
      bindTierLabels();
    }

    function canDropTierCardToScore(entryId, targetScore) {
      const entry = entriesById.get(String(entryId));
      if (!entry) return false;
      return allowedTierRowsForScore(tierScoreForEntry(entry, myName)).includes(Number(targetScore));
    }

    async function saveTierPlacement(user, type, year, season, entryId, targetScore) {
      const entry = entriesById.get(String(entryId));
      if (!entry) return;
      const allowed = allowedTierRowsForScore(tierScoreForEntry(entry, user));
      const target = Number(targetScore);
      if (!allowed.includes(target)) return;
      const ctx = tierContextKey(user, type, year, season);
      tierPlacements[ctx] = tierPlacements[ctx] || {};
      if (target === allowed[0]) delete tierPlacements[ctx][entryId];
      else tierPlacements[ctx][entryId] = target;
      if (!Object.keys(tierPlacements[ctx]).length) delete tierPlacements[ctx];
      await saveTierPlacements(user, type, year, season);
    }

    function bindTierLabels() {
      const container = $('#oc-tier-list');
      if (!container) return;
      container.querySelectorAll('[data-tier-label]').forEach(label => {
        label.addEventListener('click', async () => {
          const score = Number(label.getAttribute('data-score'));
          const current = tierLabelFor(myName, tierSelection.type, tierSelection.year, tierSelection.season, score);
          const fallback = tierDefaultLabel(score);
          const raw = window.prompt(`Название тира ${fallback}.\nОставь пустым, чтобы вернуть стандартное название.`, current === fallback ? '' : current);
          if (raw === null) return;
          await saveTierLabel(myName, tierSelection.type, tierSelection.year, tierSelection.season, score, raw);
          renderTierList();
          setStatus(raw.trim() ? 'Название тира сохранено ✓' : 'Название тира сброшено ✓');
        });
      });
    }

    function bindTierDnD() {
      const container = $('#oc-tier-list');
      if (!container) return;
      let drag = null;

      function moveDraggedCard(zone, event) {
        const cards = [...zone.querySelectorAll('[data-tier-card]')].filter(card => card !== drag.card);
        const after = getDragAfterElement(cards, event.clientX, event.clientY);
        const position = after ? cards.indexOf(after) : cards.length;
        const priority = tierItemPriority(entriesById.get(drag.card.dataset.id),myName,zone.dataset.score);
        const first = cards.filter(c => Number(c.dataset.tierPriority) < priority).length;
        const last = cards.filter(c => Number(c.dataset.tierPriority) <= priority).length;
        const allowedPosition = Math.max(first,Math.min(position,last));
        const next = cards[allowedPosition] || null;
        if (drag.card.parentElement !== zone || drag.card.nextElementSibling !== next) {
          zone.insertBefore(drag.card, next);
        }
      }

      async function shiftWithinTier(card, delta) {
        const zone = card.closest('[data-tier-drop]');
        const cards = [...zone.querySelectorAll('[data-tier-card]')];
        const from = cards.indexOf(card);
        const to = from + delta;
        if (cards[from].dataset.tierPriority !== cards[to]?.dataset.tierPriority) return;
        const id = card.dataset.id;
        const order = cards.map(item => item.dataset.id);
        order.splice(from, 1);
        order.splice(to, 0, id);
        try {
          await saveTierOrder(myName, tierSelection.type, tierSelection.year, tierSelection.season, Number(zone.dataset.score), order);
          renderTierList();
          [...container.querySelectorAll('[data-tier-card]')].find(item => item.dataset.id === id)?.focus({ preventScroll: true });
          setStatus('Порядок в тире сохранён ✓');
        } catch (error) {
          console.error(error);
          setStatus('Не удалось сохранить порядок тир-листа.', true);
        }
      }

      container.querySelectorAll('[data-tier-card]').forEach(card => {
        card.addEventListener('keydown', event => {
          if (event.target !== card || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
          event.preventDefault();
          void shiftWithinTier(card, event.key === 'ArrowLeft' ? -1 : 1);
        });
        card.addEventListener('click', event => {
          if (event.pointerType !== 'touch') return;
          const previous = container.querySelector('.oc-tier-picked');
          if (previous && previous !== card && previous.parentElement === card.parentElement) {
            const cards = [...card.parentElement.querySelectorAll('[data-tier-card]')];
            const delta = cards.indexOf(card) - cards.indexOf(previous);
            if (previous.dataset.tierPriority === card.dataset.tierPriority) {
              previous.classList.remove('oc-tier-picked');
              void shiftWithinTier(previous, delta);
              return;
            }
          }
          previous?.classList.remove('oc-tier-picked');
          if (previous !== card) {
            card.classList.add('oc-tier-picked');
            setStatus('Нажми на карточку, к которой хочешь переместить выбранный трек.');
          }
        });
        card.addEventListener('dragstart', event => {
          drag = { card, zone: card.parentElement, next: card.nextElementSibling, dropped: false };
          card.classList.add('dragging');
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', card.dataset.id);
        });
        card.addEventListener('dragend', () => {
          card.classList.remove('dragging');
          if (!drag || drag.card !== card) return;
          if (!drag.dropped) drag.zone.insertBefore(card, drag.next);
          drag = null;
          container.querySelectorAll('.drag-over').forEach(zone => zone.classList.remove('drag-over'));
        });
      });
      container.querySelectorAll('[data-tier-drop]').forEach(zone => {
        zone.addEventListener('dragover', (e) => {
          const targetScore = Number(zone.getAttribute('data-score'));
          if (!drag || !canDropTierCardToScore(drag.card.dataset.id, targetScore)) return;
          e.preventDefault();
          zone.classList.add('drag-over');
          moveDraggedCard(zone, e);
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
        zone.addEventListener('drop', async (e) => {
          const dropScore = Number(zone.getAttribute('data-score'));
          if (!drag || !canDropTierCardToScore(drag.card.dataset.id, dropScore)) return;
          e.preventDefault();
          zone.classList.remove('drag-over');
          const { card } = drag;
          moveDraggedCard(zone, e);
          drag.dropped = true;
          if (drag.zone === zone && drag.next === card.nextElementSibling) return;
          const oldScore = Number(drag.zone.dataset.score);
          card.dataset.score = String(dropScore);
          const user = myName;
          const { type, year, season } = tierSelection;
          const orders = [...new Set([drag.zone, zone])].map(row => {
            const ids = [...row.querySelectorAll('[data-tier-card]')].map(item => item.dataset.id);
            row.closest('[data-tier-score]').querySelector('[data-tier-count]').textContent = `${ids.length} шт.`;
            return { score: Number(row.dataset.score), ids };
          });
          try {
            if (oldScore !== dropScore) {
              await saveTierPlacement(user, type, year, season, card.dataset.id, dropScore);
            }
            for (const { score, ids } of orders) {
              await saveTierOrder(user, type, year, season, score, ids);
            }
            setStatus(oldScore === dropScore ? 'Порядок в тире сохранён ✓' : 'Карточка перенесена в допустимый тир ✓');
          } catch (err) {
            console.error(err);
            setStatus('Не удалось сохранить порядок тир-листа.', true);
          }
        });
      });
    }

    function getDragAfterElement(cards, x, y) {
      for (const child of cards) {
        const box = child.getBoundingClientRect();
        const rowStart = box.top;
        const midX = box.left + box.width / 2;
        if (y < rowStart) return child;
        if (y < box.bottom && x < midX) return child;
      }
      return null;
    }

    function publicEntryAvg(entry) {
      return avg(entry.scores, MIN_PUBLIC_VOTES);
    }

    let generalStatsRenderKey = '';
    function renderStatsPage() {
      const key = `${dataVersion}|${statsTypeFilter}`;
      if (generalStatsRenderKey === key) return;
      generalStatsRenderKey = key;
      const base = entries.filter(entry => !statsTypeFilter || entry.type === statsTypeFilter);
      const rated = base.map(entry => ({ entry, score: publicEntryAvg(entry) })).filter(row => row.score !== null);
      const songs = base.map(entry => ({ entry, score: avgAny(entry.songScores || {}) })).filter(row => row.score !== null);
      const group = (field, rows = rated) => collectStatsGroups(entry => entry[field] || [], rows);
      const season = entry => entry.year && entry.season ? [`${SEASON_LABEL[entry.season]} ${entry.year}`] : [];
      renderCategoryStats($('#oc-general-stats'), [
        ['Исполнители', group('performers'), 'performer'],
        ['Исполнители по песне', group('performers', songs), 'performer'],
        ['Режиссёры', group('directors'), 'director'],
        ['Студии', group('studios'), 'studio'],
        ['Франшизы', group('franchises'), 'franchise'],
        ['Сезоны', collectStatsGroups(season, rated), 'season']
      ], { scope: statsTypeFilter, defaultSort: 'mean', empty: 'Пока нет групп с тремя подходящими треками.' });
    }

    function openingModalInputBounds() {
      return {
        min: ratingScale === 'half' ? 0.5 : 1,
        max: 10,
        step: ratingScale === 'half' ? 0.5 : 1
      };
    }

    function clampOpeningModalScore(value) {
      const raw = String(value ?? '').trim();
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num)) return null;
      const bounds = openingModalInputBounds();
      return Math.max(bounds.min, Math.min(bounds.max, Number(num.toFixed(1))));
    }

    function cardScoreRowsMarkup(entry, detailSettings) {
      const score = avg(entry.scores);
      const adminScore = adminAvg(entry.scores);
      const adminCount = adminRatingCount(entry.scores);
      const avgSong = avgAny(entry.songScores || {});
      const avgVisual = avgAny(entry.visualScores || {});
      const stat = (value, label) => `<div class="oc-detail-box"><div class="oc-detail-value">${formatScore(value)}</div><div class="oc-detail-label">${escapeHtml(label)}</div></div>`;
      return [
        stat(score, `Общая средняя (${ratingCount(entry.scores)} из ${MIN_PUBLIC_VOTES}+ оценок)`),
        isAdmin() ? stat(adminScore, `Средняя админов (${adminCount})`) : '',
        detailSettings.enabled ? stat(avgSong, `${detailSettings.songLabel} (${ratingCount(entry.songScores)})`) : '',
        detailSettings.enabled ? stat(avgVisual, `${detailSettings.visualLabel} (${ratingCount(entry.visualScores)})`) : ''
      ].join('');
    }

    function cardVotesMarkup(entry, detailSettings, voterProfiles = new Map(), voterIdentities = new Map()) {
      const votes = Object.entries(entry.scores || {}).sort((a,b) => Number(b[1]) - Number(a[1]));
      return votes.length ? votes.map(([voter, value], index) => {
        const identity = voterIdentities.get(voter);
        const key = identity?.key || manualUserSafeKey(voter);
        const profile = dailyProfileFor(key) || voterProfiles.get(key) || dailyProfileFor(voter);
        const image = profileImage(profile?.avatarImage);
        const emoji = [profile?.avatar, identity?.avatar, avatarFor(voter)]
          .map(item => String(item || '').trim()).find(Boolean) || '🙂';
        const avatar = `<span class="oc-vote-avatar" aria-hidden="true">${escapeHtml(emoji)}${image
          ? `<img src="${escapeHtml(image)}" alt="" decoding="async">` : ''}</span>`;
        const name = escapeHtml(voter);
        const score = formatScore(value);
        const content = `${avatar}<span class="oc-vote-name" title="${name}">${name}</span><strong>${score}</strong>`;
        const chipClass = `oc-chip${voter === myName ? ' mine' : ''}`;
        const parts = [
          [detailSettings.songLabel || 'Песня', songScoreFor(entry, voter)],
          [detailSettings.visualLabel || 'Визуал', visualScoreFor(entry, voter)]
        ].filter(([, part]) => part !== null);
        if (!parts.length) return `<span class="${chipClass}">${content}</span>`;
        const id = `oc-card-score-details-${index}`;
        const breakdown = [['Общая оценка', value], ...parts].map(([label, part]) =>
          `<div><dt>${escapeHtml(label)}</dt><dd>${formatScore(part)}</dd></div>`).join('');
        return `<button class="${chipClass}" type="button" popovertarget="${id}" aria-label="${name}, общая оценка ${score}. Подробности оценки">${content}<span class="oc-card-chevron" aria-hidden="true"></span></button>
          <div class="oc-card-popover oc-vote-score-details" id="${id}" popover="auto"><strong>${name}</strong><dl>${breakdown}</dl></div>`;
      }).join('') : '<span class="oc-chip">Оценок пока нет</span>';
    }

    function positionCardPopover(panel) {
      if (!panel.matches(':popover-open')) return;
      const trigger = openingModal.querySelector(`[popovertarget="${panel.id}"]`);
      if (!trigger) return;
      const anchor = trigger.getBoundingClientRect();
      const card = panel.closest('.oc-opening-detail-modal').getBoundingClientRect();
      const region = trigger.closest('.oc-votes, .oc-opening-body').getBoundingClientRect();
      if (anchor.bottom <= Math.max(card.top, region.top) || anchor.top >= Math.min(card.bottom, region.bottom)) {
        panel.hidePopover();
        return;
      }
      const gap = 8;
      const left = Math.max(gap, Math.min(anchor.left, document.documentElement.clientWidth - panel.offsetWidth - gap));
      const above = anchor.top - panel.offsetHeight - gap;
      const below = anchor.bottom + gap;
      const top = above >= gap ? above : Math.max(gap, Math.min(below, window.innerHeight - panel.offsetHeight - gap));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    }

    function cardCommentRows(entry, rows) {
      const byAuthor = new Map();
      for (const row of rows) {
        const name = String(row.nickname || row.nicknameKey || '').trim();
        const key = manualUserSafeKey(row.nicknameKey || name);
        if (!name || !key) continue;
        const canonical = row.id === `${key}__${entry.id}`;
        const updatedAt = entryTimestamp({ updatedAt: row.updatedAt || row.createdAt });
        const previous = byAuthor.get(key);
        if (!previous || canonical || (!previous.canonical && updatedAt > previous.updatedAt)) {
          byAuthor.set(key, {
            row, name, key, canonical, updatedAt,
            comment: String(row.comment || '').trim(),
            writtenAt: entryTimestamp({ createdAt: row.commentCreatedAt })
          });
        }
      }
      return [...byAuthor.values()].filter(item => item.comment)
        .sort((a, b) => (b.writtenAt || b.updatedAt) - (a.writtenAt || a.updatedAt) || a.name.localeCompare(b.name, 'ru'));
    }

    function cardCommentMarkup(item, topPosition) {
      const scores = [['Общая оценка', item.row.score], ['Песня', item.row.songScore], ['Визуал', item.row.visualScore]]
        .map(([label, value]) => [label, normalizePublicScore(value)])
        .filter(([, value]) => value !== null)
        .map(([label, value]) => `<span>${label} <strong>${formatScore(value)}</strong></span>`).join('');
      const timestamp = new Date(item.writtenAt || item.updatedAt);
      const date = Number.isFinite(timestamp.getTime()) && timestamp.getTime() > 0
        ? `<time datetime="${timestamp.toISOString()}"${item.writtenAt ? '' : ' title="Дата оценки"'}>${timestamp.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</time>` : '';
      return `<article class="oc-opening-comment">
        <div class="oc-opening-comment-author"><strong>${escapeHtml(item.name)}</strong>${date}</div>
        <div class="oc-opening-comment-meta">
          ${scores}
          ${item.row.wasRerated === true ? '<span>Переоценено</span>' : ''}
          ${topPosition ? `<span>В топ-100 · №${topPosition}</span>` : ''}
        </div>
        <p>${escapeHtml(item.comment)}</p>
      </article>`;
    }

    function watchCardComments(entry, section, db, current) {
      if (!section) return null;
      const pageSize = 5;
      const count = section.querySelector('[data-comment-count]');
      const list = section.querySelector('[data-comment-list]');
      const pages = section.querySelector('[data-comment-pages]');
      const previous = section.querySelector('[data-comment-prev]');
      const next = section.querySelector('[data-comment-next]');
      const pageLabel = section.querySelector('[data-comment-page-label]');
      let rows = null;
      let failed = false;
      let page = 0;
      let watchedKeys = '';
      let stopTopWatch = null;
      let stopCommentWatch = null;
      let positions = new Map();
      const pageRows = () => rows?.slice(page * pageSize, (page + 1) * pageSize) || [];
      const stopTop = () => {
        stopTopWatch?.();
        stopTopWatch = null;
        watchedKeys = '';
        positions = new Map();
      };
      const render = () => {
        if (!current() || !section.open) return;
        const totalPages = Math.max(1, Math.ceil((rows?.length || 0) / pageSize));
        list.innerHTML = failed ? '<p>Не удалось загрузить комментарии.</p>'
          : rows === null ? '<p>Загружаем комментарии…</p>'
          : rows.length ? pageRows().map(item => cardCommentMarkup(item, positions.get(item.key))).join('')
          : '<p>Комментариев пока нет.</p>';
        pages.hidden = totalPages === 1;
        previous.disabled = page === 0;
        next.disabled = page >= totalPages - 1;
        pageLabel.textContent = `${page + 1} из ${totalPages}`;
      };
      const update = () => {
        if (!current() || !section.open) return;
        const keys = [...new Set(pageRows().map(item => item.key))].sort();
        const signature = keys.join('\n');
        if (signature !== watchedKeys) {
          stopTop();
          watchedKeys = signature;
          stopTopWatch = keys.length ? db.watchManualRanksForUsers?.(keys, ranks => {
            if (!current() || !section.open || signature !== watchedKeys) return;
            const type = entry.type === 'ED' ? 'ED' : 'OP';
            positions = new Map();
            for (const rank of ranks) {
              const { safeKey } = manualRankRowIdentity(rank);
              if (rank.manualCreated !== true && !CONFIRMED_LEGACY_MANUAL_TOP_KEYS.has(safeKey)) continue;
              const order = rank[type] || rank[`manual${type}`] || rank[type.toLowerCase()];
              const index = Array.isArray(order) ? order.slice(0, 100).map(String).indexOf(String(entry.id)) : -1;
              if (index >= 0) positions.set(safeKey, index + 1);
            }
            render();
          }) : null;
        }
        render();
      };
      section.addEventListener('toggle', () => {
        if (!current()) return;
        if (!section.open) {
          stopCommentWatch?.();
          stopCommentWatch = null;
          stopTop();
          return;
        }
        failed = false;
        update();
        if (stopCommentWatch) return;
        if (!db?.watchRatingsForOpening) {
          failed = true;
          render();
          return;
        }
        stopCommentWatch = db.watchRatingsForOpening(entry.id, ratings => {
          if (!current() || !section.open) return;
          rows = cardCommentRows(entry, ratings);
          page = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
          count.textContent = ` · ${rows.length}`;
          failed = false;
          update();
        }, error => {
          if (!current() || !section.open) return;
          console.error('Track comments load failed', error);
          failed = true;
          render();
        });
      });
      const changePage = step => {
        const target = page + step;
        if (target < 0 || target * pageSize >= (rows?.length || 0)) return;
        page = target;
        list.scrollTop = 0;
        update();
      };
      previous.addEventListener('click', () => changePage(-1));
      next.addEventListener('click', () => changePage(1));
      return () => {
        stopCommentWatch?.();
        stopTop();
      };
    }

    let stopCardRatingsWatcher = null;
    let cardRatingsGeneration = 0;

    function stopCardRatings() {
      cardRatingsGeneration += 1;
      stopCardRatingsWatcher?.();
      stopCardRatingsWatcher = null;
    }

    function startCardRatings(entry, detailSettings) {
      stopCardRatings();
      const db = window.OPED_DB;
      const generation = cardRatingsGeneration;
      const current = () => generation === cardRatingsGeneration
        && !openingModal.classList.contains('hidden')
        && openingModal.querySelector('[data-entry-id]')?.dataset.entryId === String(entry.id);
      const stopComments = watchCardComments(entry, openingModal.querySelector('.oc-opening-comments'), db, current);
      if (!db?.watchOpeningVotes) {
        stopCardRatingsWatcher = stopComments;
        return;
      }
      const votes = openingModal.querySelector('.oc-votes');
      if (votes) votes.innerHTML = '<span class="oc-chip">Загружаем оценки пользователей…</span>';
      let stopVoterProfiles = null;
      let voterKeys = '';
      let voterProfiles = new Map();
      let voterIdentities = new Map();
      let publicEntry = null;
      const renderVotes = () => {
        if (current() && votes && publicEntry) {
          votes.innerHTML = cardVotesMarkup(publicEntry, detailSettings, voterProfiles, voterIdentities);
        }
      };
      let stopRatings = null;
      let observer = null;
      const loadVotes = () => {
        if (!current() || stopRatings) return;
        observer?.disconnect();
        stopRatings = db.watchOpeningVotes(entry.id, (rows, info) => {
          if (!current()) return;
          const cachedVotes = Boolean(info?.cached);
          publicEntry = { ...entry, scores: Object.create(null), songScores: Object.create(null), visualScores: Object.create(null) };
          voterIdentities = new Map();
          rows.forEach(row => {
            const nickname = String(row.nickname || row.nicknameKey || '').trim();
            if (!nickname) return;
            for (const [field, source] of [['scores', 'score'], ['songScores', 'songScore'], ['visualScores', 'visualScore']]) {
              const value = normalizeOptionalNumber(row[source]);
              if (Number.isFinite(value)) publicEntry[field][nickname] = value;
            }
            if (Number.isFinite(normalizeOptionalNumber(row.score))) {
              voterIdentities.set(nickname, {
                key: manualUserSafeKey(row.nicknameKey || nickname),
                avatar: String(row.avatar || '').trim()
              });
            }
          });
          // An offline ballot can be incomplete. Keep the published totals, but
          // resolve avatars for the visible voters from local profiles as usual.
          if (!cachedVotes) {
            const count = openingModal.querySelector('[data-opening-rating-count]');
            if (count) count.textContent = ratingCount(publicEntry.scores);
            const strip = openingModal.querySelector('.oc-opening-score-strip .oc-detail-grid');
            if (strip) strip.innerHTML = cardScoreRowsMarkup(publicEntry, detailSettings);
          }

          const keys = [...new Set([...voterIdentities.values()].map(voter => voter.key).filter(Boolean))].sort();
          const missing = keys.filter(key => !dailyProfileFor(key));
          const signature = JSON.stringify([cachedVotes, missing]);
          if (signature !== voterKeys) {
            stopVoterProfiles?.();
            voterKeys = signature;
            voterProfiles = new Map(missing.filter(key => voterProfiles.has(key)).map(key => [key, voterProfiles.get(key)]));
            const getProfiles = db.loadVoterProfiles || (!cachedVotes && db.watchUserProfilesForUsers);
            stopVoterProfiles = missing.length && getProfiles ? getProfiles(missing, profiles => {
              if (!current() || signature !== voterKeys) return;
              voterProfiles = new Map(profiles.map(profile => [manualUserSafeKey(profile.id || profile.nicknameKey || profile.nickname), profile]));
              renderVotes();
            }, { cacheOnly: cachedVotes }) : null;
          }
          renderVotes();
        }, error => {
          if (!current()) return;
          publicEntry = null;
          stopVoterProfiles?.();
          stopVoterProfiles = null;
          voterKeys = '';
          console.error('Track public ratings load failed', error);
          const reason = /429|quota|resource.exhausted/i.test(error?.message || '')
            ? 'Исчерпан лимит чтения базы.' : 'Нет связи с базой.';
          if (votes) votes.innerHTML = '<span class="oc-chip">Не удалось загрузить все оценки. ' + reason + '</span>'
            + (Object.keys(entry.scores || {}).length ? cardVotesMarkup(entry, detailSettings) : '');
        });
      };
      // On small screens the votes may be far below the video and rating form.
      if (!votes) {
        stopCardRatingsWatcher = stopComments;
        return;
      }
      if (typeof IntersectionObserver === 'function') {
        observer = new IntersectionObserver(items => {
          if (items.some(item => item.isIntersecting)) loadVotes();
        }, { rootMargin: '100px 0px' });
        observer.observe(votes);
      } else loadVotes();
      stopCardRatingsWatcher = () => {
        observer?.disconnect();
        stopRatings?.();
        stopVoterProfiles?.();
        stopComments?.();
      };
    }

    function openCardModal(id, queue = null) {
      if (!requireAccount('Войди в аккаунт, чтобы открыть карточку и выставлять оценки.')) return;
      const entry = entriesById.get(String(id));
      if (!entry || !openingModal) return;
      if (!queue) {
        const list = activeTab === 'chart' ? applySort(applyFilters(entries))
          : activeTab === 'season' && selectedSeason ? openingListForSeason(selectedSeason.year,selectedSeason.season,seasonType)
          : activeTab.startsWith('entity-') ? activeEntityFilteredEntries : [];
        queue = list.length ? list.map(e=>String(e.id)) : [...new Set([...document.querySelectorAll('.oc-tab-panel:not(.hidden) [data-action="open-card"][data-id]')].map(el=>el.dataset.id))];
      }
      const position = queue.indexOf(String(id));
      const nextId = position >= 0 && queue[position+1];
      const detailSettings = detailedRatingSettings(myName, entry.type);
      const arrayValue = (arr, kind) => (arr || []).filter(Boolean).length ? entityFilterValuesMarkup(kind, arr) : '—';
      const scoreRows = cardScoreRowsMarkup(entry, detailSettings);
      const totals = statistics(firebaseUserProfiles);
      const result = totals.get(entry.id);
      const level = difficulty(entry, popularity(entry.id), ratingCount(entry.scores), totals);
      const hitRate = result ? ' · ' + Math.round(100 * result.hits / result.count) + '% из ' + result.count : '';
      const detailRows = `
        <div class="oc-detail-box"><div class="oc-detail-label">Угадайка недели</div><div class="oc-detail-value">${levels[level - 1]}${hitRate}</div></div>
        <div class="oc-detail-box"><div class="oc-detail-label">студии</div><div class="oc-detail-value">${arrayValue(entry.studios, 'studios')}</div></div>
        <div class="oc-detail-box"><div class="oc-detail-label">режиссёры</div><div class="oc-detail-value">${arrayValue(entry.directors, 'directors')}</div></div>
        <div class="oc-detail-box"><div class="oc-detail-label">исполнители</div><div class="oc-detail-value">${arrayValue(entry.performers, 'performers')}</div></div>
        <div class="oc-detail-box"><div class="oc-detail-label">франшизы</div><div class="oc-detail-value">${arrayValue(entry.franchises, 'franchises')}</div></div>
        <div class="oc-detail-box"><div class="oc-detail-label">альт. названия</div><div class="oc-detail-value">${escapeHtml((entry.alternativeTitles || []).filter(Boolean).join(', ') || '—')}</div></div>
        <div class="oc-detail-box"><div class="oc-detail-label">Общих оценок</div><div class="oc-detail-value" data-opening-rating-count>${ratingCount(entry.scores)}</div></div>
      `;
      const imageHtml = renderOpeningVideoBlock(entry);
      const seasonText = [SEASON_LABEL[entry.season], entry.year].filter(Boolean).join(' ');
      const bounds = openingModalInputBounds();
      const myPublicScore = scoreFor(entry, myName);
      const mySongScore = songScoreFor(entry, myName);
      const myVisualScore = visualScoreFor(entry, myName);
      const myComment = ratingCommentDraft(entry);
      const savedScore = myPublicScore !== null ? clampOpeningModalScore(myPublicScore) : 5;
      const hasAnyMyRating = myPublicScore !== null || mySongScore !== null || myVisualScore !== null;
      const rerateActive = rerateIdsFor(myName).includes(String(entry.id));
      const candidateActive = Boolean(window.OC_APP_BRIDGE?.isTopCandidate?.(entry.id, entry.type));
      const queuedForLater = rateLaterIdsFor().includes(String(entry.id));
      const ratingCriteria = detailedRatingMarkup(entry, 'oc-card', mySongScore, myVisualScore);
      openingModal.classList.remove('hidden');
      openingModal.innerHTML = `<div class="oc-eval-modal oc-opening-detail-modal" data-track-type="${entry.type === 'ED' ? 'ED' : 'OP'}" data-entry-id="${escapeHtml(entry.id)}">
        <div class="oc-opening-body">
          <div class="oc-opening-content">
            ${imageHtml}
            ${videoStatus(entry)}
            ${isAdmin() ? `<details class="oc-quick-cover">
              <summary>Обложка трека</summary>
              <label style="margin:6px 0" hidden><input type="checkbox" data-credits /> Обложка с титрами</label>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" hidden>
              <button type="button" class="oc-soft-btn" data-select-cover>Загрузить файл</button>
              ${entry.image && !managedFallbackImagePath(entry.image).startsWith('images/cover-169-') ? '<button type="button" class="oc-soft-btn" data-convert-cover>Вписать в 16:9 · WebP</button>' : ''}
              <button type="button" class="oc-soft-btn" data-clean-cover ${entry.image || entry.fallbackImage ? '' : 'hidden'}>Убрать титры</button>
              <output aria-live="polite">Можно вставить картинку через Ctrl+V. Перед сохранением откроется предпросмотр.</output>
            </details>` : ''}
            <div class="oc-eval-top">
              <div class="oc-opening-title-block">
                <h2 class="oc-eval-title" id="oc-card-title">${escapeHtml(entry.title)}</h2>
                <div class="oc-eval-progress"><span class="oc-card-track-type">${escapeHtml(entry.type || 'OP')}</span>${escapeHtml(seasonText)} ${animeLinks(entry)}</div>
              </div>
              <button type="button" class="oc-card-info-button" popovertarget="oc-card-track-info">О треке<span class="oc-card-chevron" aria-hidden="true"></span></button>
              <div class="oc-card-popover oc-opening-info-panel" id="oc-card-track-info" popover="auto">
                <div class="oc-detail-grid">${detailRows}</div>
                ${entry.notes ? `<div class="oc-notes">${escapeHtml(entry.notes)}</div>` : ''}
              </div>
            </div>
          </div>
          <div class="oc-opening-sidebar">
            <button type="button" class="oc-eval-close" data-modal-close="1" aria-label="Закрыть карточку">×</button>
            <div class="oc-opening-rate-panel">
              <div class="oc-opening-rate-heading">
                <label for="oc-card-score">Твоя оценка</label>
                <input id="oc-card-score" type="number" min="${bounds.min}" max="${bounds.max}" step="${bounds.step}" value="${savedScore}" />
              </div>
              <div class="oc-eval-grid">
                <input id="oc-card-range" aria-label="Шкала оценки" type="range" min="${bounds.min}" max="${bounds.max}" step="${bounds.step}" value="${savedScore}" />
                ${ratingCriteria ? `<div class="oc-card-rating-criteria">${ratingCriteria}</div>` : ''}
                <div class="oc-card-comment-field">${ratingCommentFields('oc-card', myComment, 2)}</div>
              </div>
              <div class="oc-opening-rate-actions">
                <button type="button" class="oc-addbtn" data-card-action="save-rating">Сохранить оценку</button>
                <button type="button" class="oc-secondary-btn" data-card-action="save-next">${nextId?'Сохранить и дальше':'Сохранить и закрыть'}</button>
                <button type="button" class="oc-secondary-btn" data-card-action="skip">${nextId?'Дальше без оценки':'Закрыть без оценки'}</button>
                <button type="button" class="oc-secondary-btn oc-top-candidate-btn${candidateActive ? ' active' : ''}" data-card-action="toggle-candidate" aria-pressed="${candidateActive}">${candidateActive ? 'Кандидат в топ‑100 ✓' : 'Кандидат в топ‑100'}</button>
                <button type="button" class="oc-secondary-btn${queuedForLater ? ' active' : ''}" data-card-action="toggle-rate-later" aria-pressed="${queuedForLater}">${queuedForLater ? 'Оценить позже ✓' : 'Оценить позже'}</button>
                ${hasAnyMyRating ? `<button type="button" class="oc-secondary-btn oc-rerate-flag${rerateActive ? ' active' : ''}" data-card-action="toggle-rerate" aria-pressed="${rerateActive}">${rerateActive ? '⚑ На переоценке ✓' : '⚐ На переоценку'}</button>` : ''}
                ${hasAnyMyRating ? '<button type="button" class="oc-secondary-btn" data-card-action="delete-rating">Удалить оценку</button>' : ''}
              </div>
              <p class="oc-eval-progress" data-card-rating-status role="status" hidden></p>
            </div>
          </div>
        </div>
        <div class="oc-opening-feedback">
          <section class="oc-opening-score-strip" aria-label="Средние оценки">
            <div class="oc-detail-grid">${scoreRows}</div>
          </section>
          <section class="oc-opening-user-votes" aria-labelledby="oc-card-votes-title">
            <h3 id="oc-card-votes-title">Оценки пользователей</h3>
            <div class="oc-votes">${cardVotesMarkup(entry, detailSettings)}</div>
          </section>
        </div>
        <details class="oc-opening-comments">
          <summary><span>Комментарии пользователей<small data-comment-count></small></span><span class="oc-card-chevron" aria-hidden="true"></span></summary>
          <div class="oc-opening-comment-list" data-comment-list tabindex="0" role="region" aria-label="Список комментариев"></div>
          <nav class="oc-opening-comment-pages" aria-label="Страницы комментариев" data-comment-pages hidden>
            <button type="button" class="oc-secondary-btn" data-comment-prev>Новее</button>
            <span data-comment-page-label aria-live="polite"></span>
            <button type="button" class="oc-secondary-btn" data-comment-next>Старее</button>
          </nav>
        </details>
      </div>`;

      bindQuickCover(entry);
      startCardRatings(entry, detailSettings);
      bindOpeningVideoEmbed();
      bindDetailedRatingSuggestion(openingModal, 'oc-card');
      const range = $('#oc-card-range');
      const scoreInput = $('#oc-card-score');
      const syncSlider = () => range.style.setProperty('--oc-score-progress', `${(Number(range.value) - bounds.min) / (bounds.max - bounds.min) * 100}%`);
      syncSlider();
      range.addEventListener('input', () => { scoreInput.value = range.value; syncSlider(); });
      scoreInput.addEventListener('input', () => {
        const val = clampOpeningModalScore(scoreInput.value);
        if (val !== null) { range.value = String(val); syncSlider(); }
      });
      openingModal.querySelector('[data-modal-close]').focus({ preventScroll: true });
      const saveBtn = openingModal.querySelector('[data-card-action="save-rating"]');
      const rateLaterBtn = openingModal.querySelector('[data-card-action="toggle-rate-later"]');
      const nextBtn = openingModal.querySelector('[data-card-action="save-next"]');
      const skipBtn = openingModal.querySelector('[data-card-action="skip"]');
      const advanceCard = () => {
        const url = new URL(location.href);
        if (url.searchParams.has('track')) {
          if (nextId) url.searchParams.set('track',nextId);
          else url.searchParams.delete('track');
          history.replaceState(history.state,'',url);
        }
        if (nextId) openCardModal(nextId,queue);
        else closeCardModal();
      };
      skipBtn.onclick = advanceCard;
      nextBtn.onclick = () => whileUpdatingRating(async () => {
        if (await saveCardModalRating(entry.id) && nextBtn.isConnected) advanceCard();
      });
      async function whileUpdatingRating(action) {
        nextBtn.disabled = skipBtn.disabled = true;
        saveBtn.disabled = true;
        rateLaterBtn.disabled = true;
        try {
          await action();
        } finally {
          nextBtn.disabled = skipBtn.disabled = false;
          saveBtn.disabled = false;
          rateLaterBtn.disabled = false;
        }
      }
      saveBtn.addEventListener('click', () => whileUpdatingRating(() => saveCardModalRating(entry.id)));
      const rerateBtn = openingModal.querySelector('[data-card-action="toggle-rerate"]');
      if (rerateBtn) rerateBtn.addEventListener('click', async () => {
        rerateBtn.disabled = true;
        try {
          const active = await toggleRerateEntry(entry.id);
          rerateBtn.classList.toggle('active', Boolean(active));
          rerateBtn.setAttribute('aria-pressed', String(Boolean(active)));
          rerateBtn.textContent = active ? '⚑ На переоценке ✓' : '⚐ На переоценку';
          renderSeasonViews();
          if (activeTab === 'profile') renderProfile();
          setStatus(active ? 'Добавлено на переоценку ✓' : 'Флажок переоценки снят ✓');
        } catch (error) {
          console.error(error);
          setStatus(error?.message || 'Не удалось изменить список переоценки.', true);
        } finally {
          rerateBtn.disabled = false;
        }
      });
      const candidateBtn = openingModal.querySelector('[data-card-action="toggle-candidate"]');
      if (candidateBtn) candidateBtn.addEventListener('click', async () => {
        candidateBtn.disabled = true;
        try {
          const active = await window.OC_APP_BRIDGE?.toggleTopCandidate?.(entry.id, entry.type);
          candidateBtn.classList.toggle('active', Boolean(active));
          candidateBtn.setAttribute('aria-pressed', String(Boolean(active)));
          candidateBtn.textContent = active ? 'Кандидат в топ‑100 ✓' : 'Кандидат в топ‑100';
        } catch (error) {
          setStatus(error?.message || 'Не удалось изменить кандидата.', true);
        } finally {
          candidateBtn.disabled = false;
        }
      });
      rateLaterBtn.addEventListener('click', () => whileUpdatingRating(async () => {
        try {
          const active = await toggleRateLaterEntry(entry.id);
          rateLaterBtn.classList.toggle('active', active);
          rateLaterBtn.setAttribute('aria-pressed', String(active));
          rateLaterBtn.textContent = active ? 'Оценить позже ✓' : 'Оценить позже';
          setStatus(active ? 'Трек добавлен в очередь «Оценить позже»' : 'Трек убран из очереди «Оценить позже»');
        } catch (error) {
          setStatus(error?.message || 'Не удалось изменить очередь.', true);
        }
      }));
      const deleteBtn = openingModal.querySelector('[data-card-action="delete-rating"]');
      if (deleteBtn) deleteBtn.addEventListener('click', async () => {
        if (!ensureNickname()) return;
        if (!window.confirm('Удалить твою общую оценку, песню и визуал?')) return;
        await deleteCurrentRating(entry.id, myName, 'public');
        openCardModal(entry.id);
      });
    }

    async function saveCardModalRating(id) {
      const entry = entriesById.get(String(id));
      if (!entry || !openingModal) return;
      if (!ensureNickname()) return;
      const card = openingModal.querySelector('.oc-opening-detail-modal');
      const status = card.querySelector('[data-card-rating-status]');
      const report = message => {
        status.hidden = !message;
        status.textContent = message;
      };
      const scoreInput = $('#oc-card-score');
      const draft = readRatingCommentFields(openingModal, 'oc-card');
      const score = clampOpeningModalScore(scoreInput ? scoreInput.value : '');
      const detailed = readDetailedRating(openingModal, entry, 'oc-card');
      const { songScore, visualScore, customScores } = detailed;
      const bounds = openingModalInputBounds();
      if (score === null) { report(`Введите общую оценку от ${formatScore(bounds.min)} до ${formatScore(bounds.max)}.`); return; }
      if (detailed.error) { report(detailed.error); return; }
      report('Сохраняем оценку…');
      const pendingTimer = setTimeout(() => report('Ждём подтверждения от базы. Оценка пока не подтверждена.'), 8000);
      try {
        const result = await persistCompleteRating(entry, { score, songScore, visualScore, customScores, ...draft });
        render();
        renderSeasonViews();
        if (activeTab === 'profile') renderProfile();
        if (activeTab === 'tier') renderTierList();
        if (activeTab === 'stats') renderStatsPage();
        if (activeTab === 'top100') renderGlobalTop100();
        const message = result.pending ? 'Оценка ждёт отправки в Firebase.' : 'Оценка сохранена ✓';
        if (card.isConnected) report(message);
        setStatus(message);
        return true;
      } catch (err) {
        console.error(err);
        report(ratingSaveErrorMessage(err));
      } finally {
        clearTimeout(pendingTimer);
      }
    }

    function closeCardModal() {
      stopCardRatings();
      if (!openingModal) return;
      openingModal.classList.add('hidden');
      openingModal.innerHTML = '';
    }

    let catalogPreviewRows = [];
    let publicCatalogFailed = false;
    const catalogRetryMarkup = '<button type="button" class="oc-soft-btn" data-catalog-retry>Повторить загрузку</button>';

    function useCatalogPreview(rows) {
      if (entries.length || activeTab !== 'chart' || !rows?.length) return;
      catalogPreviewRows = rows.map(normalizeEntryFromFirebase);
      renderCatalogPreview();
    }

    function startPublicCatalog() {
      const store = window.OC_CATALOG_STORE;
      if (!store?.readPublished) return;
      const show = snapshot => {
        if (!snapshot?.rows?.length || activeTab !== 'chart' || remoteDataState.openings.started) return;
        openingsScopeKey = 'all';
        firebaseOpenings = snapshot.rows;
        rebuildEntriesFromFirebase();
      };
      void store.readPreview().then(useCatalogPreview);
      void store.readCached().then(snapshot => { if (!entries.length) show(snapshot); });
      void store.readPublished().then(show, () => {
        publicCatalogFailed = true;
        if (activeTab === 'chart' && !entries.length) render();
      });
    }

    listContainer?.addEventListener('click', event => {
      if (event.target.closest('[data-catalog-retry]')) location.reload();
    });

    function renderCatalogPreview() {
      if (myScoreFilterActive() || !catalogPreviewRows.length || chartPage !== 1 || sortMode !== 'added_desc'
        || filters.search || filters.type || filters.fromYear || filters.toYear || filters.scoreCmp || filters.missingOnly
        || filters.studios.length || filters.directors.length || filters.performers.length || filters.franchises.length) return false;
      const cards = applySort(applyFilters(catalogPreviewRows)).slice(0, PAGE_SIZE);
      if (!cards.length) return false;
      const failed = publicCatalogFailed || coverageCatalogError;
      resultCountEl.textContent = failed ? 'Последние добавленные треки' : 'Загружаю весь каталог…';
      listContainer.innerHTML = `${failed ? `<div class="oc-empty">Весь каталог пока недоступен. ${catalogRetryMarkup}</div>` : ''}
        <div class="oc-list oc-catalog-preview ${catalogView === 'compact' ? 'oc-list-compact' : ''}" aria-busy="${!failed}">${cards.map((entry, index) =>
        renderUnifiedEntryCard({ ...entry, link: '' }, {
          rankLabel: index + 1,
          scoreSub: 'средняя',
          className: 'main-card',
          showMissingLink: false,
          preview: true
        })
      ).join('')}</div>`;
      return true;
    }

    function render() {
      const myCmp = $('#oc-f-my-score-cmp');
      const myValue = $('#oc-f-my-score-value');
      if (myCmp && myValue) {
        myCmp.disabled = myValue.disabled = !myName;
        myCmp.title = myValue.title = !myName ? 'Войдите, чтобы фильтровать по своей оценке' : '';
        myValue.min = myValue.step = isPersonalScale() ? '1' : '0.5';
        myValue.max = String(ratingMax());
        myValue.placeholder = isPersonalScale() ? 'напр. 4' : 'напр. 8';
      }
      populateProfileUsers();
      updateAccountDashboard();
      if (activeTab !== 'chart') {
        renderSeasonViews();
        if (activeTab === 'profile') renderProfile();
        if (activeTab === 'tier') renderTierList();
        if (activeTab === 'stats') renderStatsPage();
        if (activeTab === 'top100') renderGlobalTop100();
        return;
      }
      const topPager = $('#oc-catalog-page-top');
      topPager.innerHTML = '';
      if (!entries.length || openingsScopeKey !== 'all') {
        if (renderCatalogPreview()) return;
        if (publicCatalogFailed || coverageCatalogError) {
          resultCountEl.textContent = 'Каталог недоступен';
          listContainer.innerHTML = `<div class="oc-empty">Не удалось загрузить каталог. ${catalogRetryMarkup}</div>`;
          return;
        }
        listContainer.innerHTML = '<div class="oc-inline-loader" role="status" aria-label="Загрузка данных"><img src="https://www.image2url.com/r2/default/gifs/1785398081496-70cb3d2d-c6f9-49e7-9840-d635f8c2157e.gif" alt="Загрузка данных" referrerpolicy="no-referrer" /></div>';
        return;
      }

      catalogPreviewRows = [];
      const filtered = applyFilters(entries);
      const sorted = applySort(filtered);
      chartPage = clampPage(chartPage, sorted.length);
      const page = pageSlice(sorted, chartPage);
      resultCountEl.textContent = sorted.length
        ? `Показано: ${page.start + 1}–${Math.min(sorted.length, page.start + PAGE_SIZE)} из ${sorted.length}`
        : 'Ничего не найдено';
      renderFilterStat(filtered);
      if (!sorted.length) {
        listContainer.innerHTML = '<div class="oc-empty">Ничего не найдено по этим фильтрам.</div>';
        return;
      }

      const html = page.items.map((entry, idx) => {
        const absoluteIdx = page.start + idx;
        if (entry.id === editingId) return renderEditCard(entry);
        const score = avg(entry.scores);
        const scoreText = visibleAverageMarkup(entry, score);
        const showRank = sortMode === 'score';
        const rankClass = showRank && absoluteIdx === 0 ? 'gold' : showRank && absoluteIdx === 1 ? 'silver' : showRank && absoluteIdx === 2 ? 'bronze' : '';
        const rankLabel = showRank ? (absoluteIdx < 3 ? ['①','②','③'][absoluteIdx] : (absoluteIdx + 1)) : (absoluteIdx + 1);
        const chips = Object.entries(entry.scores || {}).map(([voter, val]) => {
          const mine = voter === myName ? ' mine' : '';
          return `<span class="oc-chip${mine}">${escapeHtml(avatarFor(voter))} ${escapeHtml(voter)}: ${formatScore(val)}</span>`;
        }).join('');
        const myPublicScore = scoreFor(entry, myName);
        const myPersonalScore = personalScoreFor(entry, myName);
        const myVal = isPersonalScale() ? (myPersonalScore || defaultScore()) : (myPublicScore || defaultScore());
        const extraBits = [];
        if (ratingCount(entry.scores) > 0 && ratingCount(entry.scores) < MIN_PUBLIC_VOTES) extraBits.push(`<div class="oc-song-small">средняя появится после ${MIN_PUBLIC_VOTES} оценок · сейчас ${ratingCount(entry.scores)}/${MIN_PUBLIC_VOTES}</div>`);
        if (myPersonalScore !== null) extraBits.push(`<div class="oc-song-small">твоя оценка: ${escapeHtml(formatFiveScore(myPersonalScore))}</div>`);
        const hasSavedScore = isPersonalScale() ? myPersonalScore !== null : myPublicScore !== null;
        const controlsHtml = `
          <div class="oc-rate-control ${hasSavedScore ? 'is-saved' : 'is-empty'}" data-saved="${hasSavedScore ? escapeHtml(String(myVal)) : ''}">
          <div class="oc-rate-row">
            <input type="range" min="${ratingMin()}" max="${ratingMax()}" step="${scaleStep()}" value="${myVal}" class="oc-slider" data-id="${entry.id}" />
            <span class="oc-rate-val">${escapeHtml(formatInputScore(myVal))}</span>
          </div>
          </div>
          <button type="button" class="oc-rate-btn" data-action="rate" data-id="${entry.id}">${hasSavedScore ? 'Обновить' : 'Оценить'}</button>
          <button type="button" class="oc-open-btn" data-action="open-card" data-id="${entry.id}">Карточка</button>
          <button type="button" class="oc-secondary-btn${hasSavedScore ? '' : ' hidden'}" data-action="delete-rating" data-id="${entry.id}">${isPersonalScale() ? 'удалить отметку' : 'удалить оценку'}</button>
          ${isCatalogAdmin() ? `<button type="button" class="oc-edit-btn" data-action="edit" data-id="${entry.id}">✎ редактировать</button>
          <button type="button" class="oc-del" data-action="delete" data-id="${entry.id}">удалить трек</button>` : ''}`;
        return renderUnifiedEntryCard(entry, {
          rankLabel,
          rankClass,
          scoreText,
          fields: ['studios', 'directors', 'performers', 'franchises'],
          notes: true,
          extraHtml: extraBits.join(''),
          votesHtml: `<div class="oc-votes">${chips}</div>`,
          controlsHtml,
          className: `main-card ${(myPublicScore !== null || myPersonalScore !== null) ? 'oc-card-rated' : ''}`
        });
      }).join('');

      const pager = paginationHtml('chart', chartPage, sorted.length);
      topPager.innerHTML = pager;
      listContainer.innerHTML = `<div class="oc-list ${catalogView === 'compact' ? 'oc-list-compact' : ''}">${html}</div>${pager}`;
      [topPager, listContainer].forEach(container => {
        bindPagination(container, 'chart', () => chartPage, value => { chartPage = clampPage(value, sorted.length); }, render);
      });

      listContainer.querySelectorAll('.oc-slider').forEach(slider => {
        slider.addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          const control = e.target.closest('.oc-rate-control');
          control?.classList.add('is-dirty');
          e.target.parentElement.querySelector('.oc-rate-val').textContent = formatInputScore(val);
        });
      });

      listContainer.querySelectorAll('[data-action="rate"]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          if (!ensureNickname()) return;
          const id = btn.getAttribute('data-id');
          const slider = listContainer.querySelector(`.oc-slider[data-id="${id}"]`);
          const val = clampScore(slider.value);
          const entry = entriesById.get(String(id));
          if (!entry || val === null) return;
          try {
            suppressChartRatingRefreshUntil = Date.now() + 3000;
            let result;
            if (isPersonalScale()) {
              result = await saveRatingExtras(entry.id, myName, { personalScore: val });
              entry.personalScores = entry.personalScores || {};
              entry.personalScores[myName] = val;
            } else {
              result = await saveRatingExtras(entry.id, myName, { score: val });
              entry.scores = entry.scores || {};
              entry.scores[myName] = val;
            }
            touchEntryCache(entry);
            markRatingDataChanged();
            const card = btn.closest('.oc-unified-card');
            const control = btn.closest('.oc-card-actions')?.querySelector('.oc-rate-control');
            if (control) {
              control.classList.remove('is-empty', 'is-dirty');
              control.classList.add('is-saved');
              control.dataset.saved = String(val);
            }
            if (card) {
              card.classList.add('oc-card-rated','rated');
              const scoreNode = card.querySelector('.oc-season-score');
              if (scoreNode) scoreNode.innerHTML = `${visibleAverageMarkup(entry, avg(entry.scores))}<span class="oc-season-score-sub">средняя</span>`;
              const votesNode = card.querySelector('.oc-votes');
              if (votesNode) {
                votesNode.innerHTML = Object.entries(entry.scores || {}).map(([voter, score]) => {
                  const mine = voter === myName ? ' mine' : '';
                  return `<span class="oc-chip${mine}">${escapeHtml(avatarFor(voter))} ${escapeHtml(voter)}: ${formatScore(score)}</span>`;
                }).join('');
              }
            }
            btn.textContent = 'Обновить';
            btn.closest('.oc-card-actions')?.querySelector('[data-action="delete-rating"]')?.classList.remove('hidden');
            if (myScoreFilterActive()) render();
            else updateAccountDashboard();
            setStatus(result.pending ? 'Оценка ждёт отправки в Firebase.' : 'Оценка сохранена ✓');
          } catch (err) {
            console.error(err);
            setStatus(ratingSaveErrorMessage(err), true);
          }
        });
      });

      listContainer.querySelectorAll('[data-action="delete-rating"]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          if (!ensureNickname()) return;
          const id = e.target.getAttribute('data-id');
          if (!window.confirm(isPersonalScale() ? 'Удалить твою отметку 1–5?' : 'Удалить твою оценку?')) return;
          await deleteCurrentRating(id, myName, isPersonalScale() ? 'personal' : 'public');
        });
      });

      listContainer.querySelectorAll('[data-action="open-card"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          openCardModal(btn.getAttribute('data-id'));
        });
      });

      listContainer.querySelectorAll('[data-action="edit"]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          if (!ensureCatalogAdmin()) return;
          editingId = e.target.getAttribute('data-id');
          render();
        });
      });

      listContainer.querySelectorAll('[data-action="cancel-edit"]').forEach(btn => {
        btn.addEventListener('click', () => {
          editingId = null;
          render();
        });
      });

      listContainer.querySelectorAll('[data-action="save-edit"]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          if (!ensureCatalogAdmin()) return;
          const id = e.target.getAttribute('data-id');
          const card = listContainer.querySelector(`.oc-editcard[data-id="${id}"]`);
          const entry = entriesById.get(String(id));
          if (!card || !entry) return;
          const title = card.querySelector('.oc-e-title').value.trim();
          if (!title) { setStatus('Название не может быть пустым.', true); return; }
          const newType = card.querySelector('.oc-e-type').value;
          if (isDuplicateTitle(title, newType, id)) { setStatus(`Такой ${newType} уже есть. Одинаковые названия запрещены отдельно внутри OP и ED.`, true); return; }
          const previousImage = String(entry.image || '').trim();
          const previousFallbackImage = String(entry.fallbackImage || '').trim();
          const nextImage = card.querySelector('.oc-e-image').value.trim();
          const imageChanged = nextImage !== previousImage;

          const updatedEntry = {
            ...entry,
            title,
            type: newType,
            year: (() => {
              const yearRaw = card.querySelector('.oc-e-year').value.trim();
              return yearRaw ? parseInt(yearRaw, 10) : null;
            })(),
            season: card.querySelector('.oc-e-season').value,
            releaseDate: card.querySelector('.oc-e-release').value,
            studios: parseList(card.querySelector('.oc-e-studio').value),
            directors: parseList(card.querySelector('.oc-e-director').value),
            performers: parseList(card.querySelector('.oc-e-performer').value),
            franchises: uniqueFranchiseList(cleanFranchiseList(card.querySelector('.oc-e-franchise').value)),
            ...sameSongFields(card.querySelector('.oc-e-same-song')?.value),
            image: nextImage,
            fallbackImage: card.querySelector('.oc-e-fallback-image').value.trim(),
            coverPositionY: normalizeCoverPosition(card.querySelector('.oc-e-cover-y')?.value),
            songTitle: await suggestSong(card),
            songTitleAuto: Boolean(card.querySelector('.oc-e-song-title')?.dataset.auto),
            link: card.querySelector('.oc-e-link').value.trim(),
            notes: card.querySelector('.oc-e-notes').value.trim(),
            alternativeTitles: alternativeTitlesForSave(title, card.querySelector('.oc-e-alt-titles') ? card.querySelector('.oc-e-alt-titles').value : ''),
            isChinese: Boolean(card.querySelector('.oc-e-chinese') && card.querySelector('.oc-e-chinese').checked),
            isMovie: Boolean(card.querySelector('.oc-e-movie') && card.querySelector('.oc-e-movie').checked),
            isShortened: Boolean(card.querySelector('.oc-e-shortened') && card.querySelector('.oc-e-shortened').checked),
            uncertainPerformer: Boolean(card.querySelector('.oc-e-uncertain-performer')?.checked),
            uncertainDirector: Boolean(card.querySelector('.oc-e-uncertain-director')?.checked),
            uncertainImage: Boolean(card.querySelector('.oc-e-uncertain-image')?.checked)
          };

          if (btn.disabled) return;
          btn.disabled = true;
          try {
            if (imageChanged) {
              if (!nextImage) updatedEntry.fallbackImage = '';
              else {
                if (updatedEntry.fallbackImage === previousFallbackImage) updatedEntry.fallbackImage = '';
                await prepareCover(updatedEntry);
              }
            }
            await window.OPED_DB.updateOpening(id, updatedEntry);
            if (updatedEntry.image !== entry.image) updatedEntry.coverHasCredits = false;
            Object.assign(entry, updatedEntry);
            touchEntryCache(entry);
            editingId = null;
            populateFilterOptions();
            render();
            setStatus('Изменения сохранены ✓');
          } catch (err) {
            setStatus('Не удалось сохранить изменения: ' + (err.message || err), true);
          } finally { btn.disabled = false; }
        });
      });

      listContainer.querySelectorAll('[data-action="delete"]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          if (!ensureCatalogAdmin()) return;
          const target = e.target;
          const id = target.getAttribute('data-id');
          if (target.getAttribute('data-confirm') !== '1') {
            target.setAttribute('data-confirm', '1');
            target.textContent = 'точно удалить?';
            target.style.color = '#FF2E63';
            if (target._resetTimer) clearTimeout(target._resetTimer);
            target._resetTimer = setTimeout(() => {
              target.setAttribute('data-confirm', '0');
              target.textContent = 'удалить трек';
              target.style.color = '';
            }, 3000);
            return;
          }
          const entryToDelete = entriesById.get(String(id));
          const fallbackToDelete = String(entryToDelete && entryToDelete.fallbackImage || '').trim();
          try {
            await window.OPED_DB.deleteOpening(id);
            entries = entries.filter(x => x.id !== id);
            populateFilterOptions();
            render();

            if (fallbackToDelete) {
              try {
                const removed = await deleteFallbackImageCopy(fallbackToDelete);
                setStatus(removed
                  ? 'Трек и резервная картинка удалены ✓'
                  : 'Трек удалён. Резервная ссылка была внешней, файл не удалялся.');
              } catch (deleteError) {
                console.error('Deleted track fallback cleanup failed', deleteError);
                setStatus('Трек удалён, но резервную картинку удалить не удалось: ' + (deleteError.message || deleteError), true);
              }
            } else {
              setStatus('Удалено ✓');
            }
          } catch (err) {
            console.error(err);
            setStatus('Не удалось удалить.', true);
          }
        });
      });
      renderSeasonViews();
    }


    document.querySelectorAll('.oc-tab-btn').forEach(btn => {
      btn.addEventListener('click', event => {
        const tab = btn.dataset.tab;
        if (tab && !['chart','profile'].includes(tab) && !accessLevel) {
          event.preventDefault();
          showAuthModal('Войди в аккаунт, чтобы открыть этот раздел.');
          return;
        }
        if (tab) {
          switchTab(tab);
        }
      });
    });

    document.querySelectorAll('[data-entity-home]').forEach(card => {
      card.addEventListener('click', () => {
        if (!requireAccount('Войди в аккаунт, чтобы открыть коллекции.')) return;
        switchTab('entity-' + card.getAttribute('data-entity-home'));
      });
    });

    if (entityCreateForm) entityCreateForm.addEventListener('submit', saveEntityAlbum);
    if (entityFiltersToggle) entityFiltersToggle.addEventListener('click', () => {
      entityFiltersExpanded = !entityFiltersExpanded;
      renderEntityAlbums();
    });
    let entitySearchTimer = 0;
    const scheduleEntitySearch = () => {
      clearTimeout(entitySearchTimer);
      entitySearchTimer = setTimeout(() => { if (activeTab.startsWith('entity-')) renderEntityAlbums(); }, 180);
    };
    entityAlbumSearchInput?.addEventListener('input', () => {
      entityCardRenderLimit = 40;
      scheduleEntitySearch();
    });
    entityAlbumSortSelect?.addEventListener('change', () => {
      entityCardRenderLimit = 40;
      renderEntityAlbums();
    });
    if (entityBackBtn) entityBackBtn.addEventListener('click', () => {
      if (activeEntityCardId) {
        activeEntityCardId = '';
        resetEntityAlbumFilters();
        renderEntityAlbums();
      } else {
        switchTab('chart');
      }
    });
    [entitySearchInput, entityTrackTypeSelect, entityTrackSortSelect, entityFromYearSelect, entityFromSeasonSelect, entityToYearSelect, entityToSeasonSelect, entityProgressSelect].forEach(el => {
      if (el) el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
        entityTrackRenderLimit = 30;
        if (el.tagName === 'INPUT') scheduleEntitySearch(); else renderEntityAlbums();
      });
    });
    if (entityRateAllBtn) entityRateAllBtn.addEventListener('click', startEntityRating);
    if (entityPanel) entityPanel.addEventListener('click', async event => {
      const open = event.target.closest('[data-entity-open]');
      if (open && !event.target.closest('[data-entity-delete]')) {
        activeEntityCardId = open.getAttribute('data-entity-open');
        entityFiltersExpanded = false;
        entityTrackRenderLimit = 30;
        renderEntityAlbums();
        return;
      }
      const rate = event.target.closest('[data-entity-rate]');
      if (rate) { startOpeningRating(rate.getAttribute('data-entity-rate')); return; }
      const remove = event.target.closest('[data-entity-delete]');
      if (remove && isCatalogAdmin() && confirm('Удалить этот альбом?')) {
        try { await window.OPED_DB.deleteEntityCard(remove.getAttribute('data-entity-delete')); setStatus('Альбом удалён.'); }
        catch (error) { console.error(error); setStatus('Не удалось удалить альбом.', true); }
      }
    });

    seasonYearsEl.addEventListener('click', (e) => {
      const rateBtn = e.target.closest('[data-season-rate]');
      if (rateBtn && !rateBtn.disabled) {
        selectedSeason = {
          year: Number(rateBtn.getAttribute('data-year')),
          season: rateBtn.getAttribute('data-season')
        };
        expandedYear = selectedSeason.year;
        renderSeasonViews();
        startSeasonRating();
        return;
      }

      const yearBtn = e.target.closest('[data-season-year]');
      if (yearBtn) {
        const year = Number(yearBtn.getAttribute('data-season-year'));
        expandedYear = expandedYear === year ? null : year;
        renderSeasonViews();
        return;
      }

      const seasonBtn = e.target.closest('[data-season-select]');
      if (seasonBtn && !seasonBtn.disabled) {
        selectedSeason = {
          year: Number(seasonBtn.getAttribute('data-year')),
          season: seasonBtn.getAttribute('data-season')
        };
        expandedYear = selectedSeason.year;
        renderSeasonViews();
      }
    });

    seasonRateBtn.addEventListener('click', () => startSeasonRating(false));
    if (seasonRateAllBtn) seasonRateAllBtn.addEventListener('click', startSeasonRerating);
    if (seasonPrevBtn) seasonPrevBtn.addEventListener('click', goToPreviousSeason);

    document.querySelectorAll('[data-season-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        seasonType = btn.dataset.seasonType === 'ED' ? 'ED' : 'OP';
        renderSeasonViews();
      });
    });

    if (seasonTierBtn) {
      seasonTierBtn.addEventListener('click', () => {
        if (!selectedSeason) return;
        tierSelection = { type: seasonType, year: selectedSeason.year, season: selectedSeason.season };
        switchTab('tier');
      });
    }

    seasonListEl.addEventListener('click', async (e) => {
      const open = e.target.closest('[data-action="open-card"]');
      if (open) { openCardModal(open.getAttribute('data-id')); return; }
      const basketBtn = e.target.closest('[data-basket-add]');
      if (basketBtn) {
        const entry = entriesById.get(String(basketBtn.getAttribute('data-basket-add')));
        toggleEntryInEventBasket(entry);
        return;
      }
      const rerateBtn = e.target.closest('[data-season-rerate-toggle]');
      if (rerateBtn) {
        rerateBtn.disabled = true;
        try {
          const active = await toggleRerateEntry(rerateBtn.getAttribute('data-season-rerate-toggle'));
          setStatus(active ? 'Добавлено на переоценку ✓' : 'Флажок переоценки снят ✓');
          renderSeasonViews();
          if (activeTab === 'profile') renderProfile();
        } catch (error) {
          console.error(error);
          setStatus(error?.message || 'Не удалось изменить список переоценки.', true);
          rerateBtn.disabled = false;
        }
        return;
      }
      const btn = e.target.closest('[data-op-rate]');
      if (!btn) return;
      startOpeningRating(btn.getAttribute('data-op-rate'));
    });

    if (profileReratePanel) profileReratePanel.addEventListener('click', async event => {
      const start = event.target.closest('[data-profile-rerate-start]');
      if (start) {
        startProfileRerating();
        return;
      }
      const rate = event.target.closest('[data-profile-rerate-one]');
      if (rate) {
        startProfileRerating([rate.getAttribute('data-profile-rerate-one')]);
        return;
      }
      const remove = event.target.closest('[data-profile-rerate-remove]');
      if (!remove) return;
      remove.disabled = true;
      try {
        await removeRerateEntry(remove.getAttribute('data-profile-rerate-remove'));
        renderProfileRerate(profileUser);
        renderSeasonViews();
        setStatus('Флажок переоценки снят ✓');
      } catch (error) {
        console.error(error);
        setStatus(error?.message || 'Не удалось снять флажок.', true);
        remove.disabled = false;
      }
    });

    evaluatorEl.addEventListener('click', async (e) => {
      const action = e.target.getAttribute('data-eval-action');
      if (!action) return;
      if (action === 'close') closeEvaluator();
      if (action === 'blind-start') startBlindRerating();
      if (action === 'blind-resume') resumeBlindRerating();
      if (action === 'blind-replace') await resolveBlindRating('replace');
      if (action === 'blind-keep') await resolveBlindRating('keep');
      if (action === 'blind-skip') await resolveBlindRating('skip');
      if (action === 'skip') {
        if (evaluatorMode === 'single') closeEvaluator();
        else {
          if (evaluatorMode === 'blind' && blindSessionStats) blindSessionStats.skipped += 1;
          seasonQueueIndex += 1;
          if (evaluatorMode === 'blind') persistBlindSession();
          renderEvaluator();
        }
      }
      if (action === 'delete-current') {
        const entry = seasonQueue[seasonQueueIndex];
        if (entry && window.confirm(isPersonalScale() ? 'Удалить твою отметку 1–5?' : 'Удалить твою оценку?')) {
          await deleteCurrentRating(entry.id, myName, isPersonalScale() ? 'personal' : 'public');
          if (evaluatorMode === 'single') closeEvaluator();
          else { seasonQueueIndex += 1; renderEvaluator(); }
        }
      }
      if (action === 'toggle-candidate') {
        const entry = seasonQueue[seasonQueueIndex];
        const button = e.target.closest('[data-eval-action="toggle-candidate"]');
        if (!entry || !button) return;
        button.disabled = true;
        try {
          const active = await window.OC_APP_BRIDGE?.toggleTopCandidate?.(entry.id, entry.type);
          button.classList.toggle('active', Boolean(active));
          button.textContent = active ? 'Кандидат в топ‑100 ✓' : 'Кандидат в топ‑100';
        } catch (error) {
          setStatus(error?.message || 'Не удалось изменить кандидата.', true);
        } finally {
          button.disabled = false;
        }
      }
      if (action === 'save-next' || action === 'save-stay') {
        const actions = evaluatorEl.querySelectorAll('.oc-eval-actions button');
        actions.forEach(b => b.disabled=true);
        try { await saveEvaluatorScore(action==='save-next'); }
        finally { actions.forEach(b => b.disabled=false); }
      }
    });

    nameInput.addEventListener('focus', () => { if (!requireAccount('Войди в аккаунт, чтобы выбрать ник.')) { nameInput.blur(); return; } nameInput.dataset.accountBeforeEdit = myName || ''; });
    nameInput.addEventListener('change', (e) => {
      const val = e.target.value.trim();
      if (!val || normalizedAccountName(val) === normalizedAccountName(myName)) {
        nameInput.value = myName || '';
        return;
      }
      showNameModal('Для переключения аккаунта подтверди вход.', val);
    });

    modalNameSave.addEventListener('click', () => commitNickname(modalNameInput.value));
    if (modalNameClose) modalNameClose.addEventListener('click', hideNameModal);
    modalNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitNickname(modalNameInput.value);
      }
    });
    if (modalAccountPass) modalAccountPass.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitNickname(modalNameInput.value);
      }
    });
    if (forgotPasswordBtn) forgotPasswordBtn.addEventListener('click', async () => {
      if (!PERSONAL_ACCOUNT_AUTH_ENABLED) {
        modalNameError.textContent = PERSONAL_ACCOUNT_DISABLED_MESSAGE;
        return;
      }
      const email = String(modalAccountEmail?.value || '').trim();
      if (!email) { modalNameError.textContent = 'Сначала введи email аккаунта.'; return; }
      try {
        await window.OPED_DB.resetAccountPassword(email);
        modalNameError.textContent = 'Письмо для восстановления отправлено ✓';
      } catch (error) {
        modalNameError.textContent = 'Не удалось отправить письмо: ' + (error?.message || error);
      }
    });

    avatarPicker.innerHTML = AVATAR_OPTIONS.map(em => `<button type="button" data-emoji="${em}">${em}</button>`).join('')
      + `<div class="oc-avatar-custom">
          <input type="text" id="oc-avatar-custom-input" placeholder="свой эмодзи (📱 клавиатура эмодзи)" maxlength="8" />
          <button type="button" id="oc-avatar-custom-btn">OK</button>
        </div>`;

    avatarBtn.addEventListener('click', (e) => { e.stopPropagation(); if (!requireAccount('Войди в аккаунт, чтобы изменить аватар.')) return; avatarPicker.classList.toggle('hidden'); });
    if (dailyBell) dailyBell.addEventListener('click', () => {
      if (!requireAccount('Войди в аккаунт, чтобы открыть ежедневную оценку.')) return;
      const state = dailyCurrentState(myName);
      if (state.settings.enabled && state.available && !state.done) startDailyRating().catch(error => { console.error(error); setStatus('Не удалось открыть дейлик.', true); });
      else { switchTab('profile'); renderDailyProfilePanel(); }
    });

    avatarPicker.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-emoji]');
      if (!btn) return;
      avatarPicker.classList.add('hidden');
      if (await saveAvatar(btn.getAttribute('data-emoji'))) setStatus('Аватар сохранён в аккаунте ✓');
    });

    async function applyCustomAvatar() {
      const input = $('#oc-avatar-custom-input');
      const val = input.value.trim();
      if (!val) return;
      avatarPicker.classList.add('hidden');
      input.value = '';
      if (await saveAvatar(val)) setStatus('Аватар сохранён в аккаунте ✓');
    }

    avatarPicker.addEventListener('click', (e) => { if (e.target.id === 'oc-avatar-custom-btn') applyCustomAvatar(); });
    avatarPicker.addEventListener('keydown', (e) => {
      if (e.target.id === 'oc-avatar-custom-input' && e.key === 'Enter') {
        e.preventDefault();
        applyCustomAvatar();
      }
    });
    avatarPicker.addEventListener('click', (e) => { if (e.target.id === 'oc-avatar-custom-input') e.stopPropagation(); });
    document.addEventListener('click', (e) => {
      if (!avatarPicker.contains(e.target) && e.target !== avatarBtn) avatarPicker.classList.add('hidden');
    });


    try { localStorage.removeItem('op-ed-anisong-import-tabs-v1'); } catch (_) {}



    if (franchiseRepairBtn) franchiseRepairBtn.addEventListener('click', repairBrokenFranchises);
    if (franchiseRepairModal) {
      franchiseRepairModal.addEventListener('click', (e) => {
        if (e.target === franchiseRepairModal || e.target.closest('[data-franchise-repair-close]')) {
          closeFranchiseRepairModal();
          return;
        }
        const selectAll = e.target.closest('[data-franchise-repair-select-all]');
        if (selectAll) {
          franchiseRepairModal.querySelectorAll('.oc-franchise-repair-check').forEach(box => { box.checked = selectAll.checked; });
          return;
        }
        if (e.target.closest('[data-franchise-repair-apply]')) applyFranchiseRepairsFromModal();
      });
    }


    function getImageUploadSecret() {
      let secret = '';
      try {
        localStorage.removeItem(IMAGE_UPLOAD_SECRET_KEY);
        secret = sessionStorage.getItem(IMAGE_UPLOAD_SECRET_KEY) || '';
      } catch (_) {}
      if (!secret) {
        secret = String(window.prompt('Введите UPLOAD_SECRET из Cloudflare. Он сохранится только до закрытия вкладки.') || '').trim();
        if (secret) {
          try { sessionStorage.setItem(IMAGE_UPLOAD_SECRET_KEY, secret); } catch (_) {}
        }
      }
      return secret;
    }

    function forgetImageUploadSecret() {
      try { localStorage.removeItem(IMAGE_UPLOAD_SECRET_KEY); } catch (_) {}
      try { sessionStorage.removeItem(IMAGE_UPLOAD_SECRET_KEY); } catch (_) {}
      imageMigrationStatus('Сохранённый пароль удалён с этого устройства.');
    }

    function compactImageFileName(title, type, source) {
      const base = String(title || '').toLowerCase().normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '').slice(0, 64) || 'track';
      let hash = 2166136261;
      const value = [title, type, source].join('|');
      for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      return 'images/' + base + '-' + type.toLowerCase() + '-' + (hash >>> 0).toString(36) + '.webp';
    }

    async function workerImageRequest(path, secret, body, responseType) {
      const controller = new AbortController();
      const timeoutMs = path === '/proxy-image' ? 20000 : 30000;
      const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(IMAGE_UPLOAD_WORKER + path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Upload-Secret': secret },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        if (!response.ok) {
          let message = 'HTTP ' + response.status;
          try { const data = await response.json(); message = data.error || message; } catch (_) {}
          if (response.status === 401) {
            try { localStorage.removeItem(IMAGE_UPLOAD_SECRET_KEY); } catch (_) {}
            try { sessionStorage.removeItem(IMAGE_UPLOAD_SECRET_KEY); } catch (_) {}
          }
          throw new Error(message);
        }
        return responseType === 'blob' ? await response.blob() : await response.json();
      } catch (error) {
        if (error && error.name === 'AbortError') {
          throw new Error(path === '/proxy-image'
            ? 'Источник картинки не ответил за 20 секунд'
            : 'Загрузка резервной картинки не завершилась за 30 секунд');
        }
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
    }

    function canvasToWebp(canvas, quality) {
      return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
          if (!blob || blob.type !== 'image/webp') reject(new Error('Браузер не смог сжать картинку в WebP'));
          else resolve(blob);
        }, 'image/webp', quality);
      });
    }

    function blobToBase64(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('Не удалось прочитать сжатую картинку'));
        reader.readAsDataURL(blob);
      });
    }

    async function directImageRequest(imageUrl) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(imageUrl, {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          headers: { 'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8' },
          signal: controller.signal
        });
        if (!response.ok) throw new Error('источник вернул HTTP ' + response.status);
        const type = String(response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        if (!type.startsWith('image/') || type === 'image/svg+xml') {
          throw new Error('ссылка не ведёт на растровое изображение');
        }
        const announced = Number(response.headers.get('Content-Length') || 0);
        if (announced > 12 * 1024 * 1024) throw new Error('исходная картинка больше 12 МБ');
        const blob = await response.blob();
        if (blob.size > 12 * 1024 * 1024) throw new Error('исходная картинка больше 12 МБ');
        return blob;
      } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('источник не ответил за 12 секунд');
        throw error;
      } finally {
        window.clearTimeout(timeout);
      }
    }

    async function downloadFallbackSource(imageUrl, secret) {
      let directError = null;
      try {
        return { blob: await directImageRequest(imageUrl), route: 'напрямую через браузер' };
      } catch (error) {
        directError = error;
      }
      try {
        return {
          blob: await workerImageRequest('/proxy-image', secret, { url: imageUrl }, 'blob'),
          route: 'через Cloudflare Worker'
        };
      } catch (workerError) {
        const directMessage = directError && directError.message ? directError.message : 'неизвестная ошибка';
        const workerMessage = workerError && workerError.message ? workerError.message : 'неизвестная ошибка';
        throw new Error('напрямую: ' + directMessage + '; через Worker: ' + workerMessage);
      }
    }

    async function createFallbackImageCopy(imageUrl, title, type, onProgress, primary = false) {
      let stage = 'проверка пароля загрузчика';
      let stageStartedAt = Date.now();
      let bitmap = null;
      const report = (state, details) => {
        if (typeof onProgress !== 'function') return;
        onProgress({
          state,
          stage,
          details: details || '',
          elapsedMs: Math.max(0, Date.now() - stageStartedAt)
        });
      };
      const beginStage = nextStage => {
        stage = nextStage;
        stageStartedAt = Date.now();
        report('start');
      };
      const finishStage = details => report('done', details);
      try {
        beginStage('проверка пароля загрузчика');
        const secret = getImageUploadSecret();
        if (!secret) throw new Error('не введён UPLOAD_SECRET');
        finishStage();

        beginStage('чтение картинки');
        const source = imageUrl instanceof Blob
          ? { blob: imageUrl, route: 'из браузера' }
          : await downloadFallbackSource(imageUrl, secret);
        if (source.blob.size > 12 * 1024 * 1024) throw new Error('Размер файла превышает 12 МБ.');
        const sourceBlob = source.blob;
        finishStage(Math.max(1, Math.round(sourceBlob.size / 1024)) + ' КБ · ' + source.route);

        beginStage('декодирование картинки');
        setStatus('Проверяю и декодирую основную картинку…');
        bitmap = await createImageBitmap(sourceBlob);
        if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 50000000) {
          throw new Error('слишком большое разрешение исходной картинки');
        }
        finishStage(bitmap.width + '×' + bitmap.height);

        beginStage('подготовка обложки 16:9');
        const { width, height } = coverFrameSize(bitmap.width, bitmap.height);
        const canvas = document.createElement('canvas');
        canvas.width = width; canvas.height = height;
        const context = canvas.getContext('2d', { alpha: false });
        if (!context) throw new Error('браузер не смог создать Canvas');
        context.imageSmoothingQuality = 'high';
        paintTrackCover(context, bitmap, 0, 0, width, height);
        bitmap.close();
        bitmap = null;
        finishStage(width + '×' + height);

        beginStage('сжатие картинки в WebP');
        setStatus('Сжимаю картинку в WebP…');
        const webp = await canvasToWebp(canvas, primary ? 0.88 : 0.78);
        finishStage(Math.max(1, Math.round(webp.size / 1024)) + ' КБ');

        beginStage('подготовка картинки к загрузке');
        setStatus('Подготавливаю резервную картинку к загрузке…');
        const contentBase64 = await blobToBase64(webp);
        const path = primary
          ? 'images/cover-169-' + type.toLowerCase() + '-' + crypto.randomUUID() + '.webp'
          : compactImageFileName(title, type, imageUrl);
        finishStage(path);

        beginStage('загрузка WebP');
        setStatus('Загружаю WebP…');
        const result = await workerImageRequest('/upload', secret, { path, contentBase64 }, 'json');
        if (!result.ok || result.path !== path) throw new Error('Сервер не подтвердил загрузку.');
        // Pages builds asynchronously. Show the actual WebP immediately in this tab.
        if (primary) {
          coverPreviews.set(path, URL.createObjectURL(webp));
          if (coverPreviews.size > 32) {
            const oldest = coverPreviews.keys().next().value;
            URL.revokeObjectURL(coverPreviews.get(oldest));
            coverPreviews.delete(oldest);
          }
        }
        finishStage(path);
        return path;
      } catch (error) {
        if (bitmap) bitmap.close();
        const message = error?.name === 'InvalidStateError' ? 'Не удалось прочитать изображение. Проверь файл.' :
          String(error?.message || error || 'неизвестная ошибка');
        report('error', message);
        throw new Error('Проблема на этапе «' + stage + '»: ' + message);
      }
    }


    async function prepareCover(row) {
      if (!row.image || managedFallbackImagePath(row.image).startsWith('images/cover-169-')) return;
      const original = row.image;
      row.image = await createFallbackImageCopy(normalizeUrl(original), row.title, row.type, null, true);
      row.fallbackImage ||= original;
    }

    const savingCovers = new Set();
    async function saveTrackCover(id, source, { fromPlayer = false } = {}) {
      const key = String(id);
      const entry = entriesById.get(key);
      if (!entry || !isAdmin()) throw new Error('Обложка недоступна для изменения.');
      if (savingCovers.has(key)) throw new Error('Обложка ещё сохраняется.');
      if (source instanceof Blob && !/^image\/(png|jpeg|webp|avif|gif)$/i.test(source.type))
        throw new Error('Выбери PNG, JPEG, WebP, GIF или AVIF.');
      const expected = entry.image || '';
      savingCovers.add(key);
      try {
        const options = { fromPlayer, coverHasCredits: false };
        if (source instanceof Blob) {
          const { reviewCover } = await import('./cover-clean.js?v=credits1');
          source = await reviewCover(source, options);
          if (!source) return false;
          if (!isAdmin() || !entriesById.has(key) || (entriesById.get(key).image || '') !== expected) throw Error('Открой карточку заново.');
        }
        const path = await createFallbackImageCopy(source, entry.title, entry.type, null, true);
        if (!isAdmin()) throw new Error('Войди в аккаунт администратора.');
        const patch = await window.OPED_DB.updateOpeningCover(key, expected, path, { coverHasCredits: options.coverHasCredits });
        Object.assign(entry, patch);
        const current = entriesById.get(key) || entry;
        Object.assign(current, patch);
        touchEntryCache(current);
        const selector = CSS.escape(key);
        for (const host of document.querySelectorAll(`.oc-unified-card[data-id="${selector}"] .oc-season-thumb, .oc-opening-detail-modal[data-entry-id="${selector}"] .oc-opening-plain-image, .oc-video-cover[data-track-id="${selector}"] .oc-eval-image`)) {
          const image = new Image();
          image.alt = current.title;
          image.className = 'oc-track-image';
          image.src = normalizeUrl(path);
          host.replaceChildren(image);
          host.classList.remove('oc-image-loading');
        }
        openingModal.querySelector('.oc-opening-detail-modal[data-entry-id="' + selector + '"] [data-clean-cover]')?.removeAttribute('hidden');
        updateCreditsView(entry, options.coverHasCredits);
        setStatus(options.coverHasCredits ? 'Обложка добавлена в ежедневную подборку ✓' : 'Обложка сохранена в WebP ✓');
        return true;
      } finally { savingCovers.delete(key); }
    }

    function updateCreditsView(entry, enabled) {
      const id = String(entry.id);
      entry.coverHasCredits = enabled;
      const current = entriesById.get(id);
      if (current) { current.coverHasCredits = enabled; touchEntryCache(current); }
      const key = CSS.escape(id);
      const flag = openingModal.querySelector('.oc-opening-detail-modal[data-entry-id="' + key + '"] [data-credits]');
      if (flag) { flag.checked = enabled; flag.disabled = false; flag.parentElement.hidden = !enabled; }
      for (const row of document.querySelectorAll('.oc-unified-card[data-id="' + key + '"] .oc-name-row')) {
        row.querySelector('[data-credit-tag]')?.remove();
        if (enabled) row.insertAdjacentHTML('beforeend', '<span class="oc-yr-tag" data-credit-tag>Обложка с титрами</span>');
      }
    }

    function bindQuickCover(entry) {
      const form = openingModal.querySelector('.oc-quick-cover');
      if (!form) return;
      const input = form.querySelector('input[type=file]');
      const status = form.querySelector('output');
      const flag = form.querySelector('[data-credits]');
      flag.checked = Boolean(entry.coverHasCredits);
      flag.parentElement.hidden = !flag.checked;
      flag.disabled = !(entry.image || entry.fallbackImage);
      flag.onchange = async () => {
        const enabled = flag.checked;
        flag.disabled = true;
        try {
          await window.OPED_DB.setCoverCredits(entry.id, entry.image || entry.fallbackImage || '', enabled);
          updateCreditsView(entry, enabled);
          status.textContent = enabled ? 'Добавлено в ежедневную подборку ✓' : 'Метка снята ✓';
        } catch (error) {
          flag.checked = !enabled;
          status.textContent = error.message;
        } finally { flag.disabled = !(entry.image || entry.fallbackImage); }
      };
      const controls = form.querySelectorAll('input,button');
      const save = async source => {
        if (!source || input.disabled) return;
        controls.forEach(control => control.disabled = true);
        status.textContent = 'Подготавливаю обложку…';
        try {
          if (source === 'existing') {
            const url = normalizeUrl(entry.image || entry.fallbackImage);
            try { source = await directImageRequest(url); }
            catch (error) {
              if (!/^https?:/i.test(url)) throw error;
              const secret = getImageUploadSecret();
              if (!secret) throw error;
              source = (await downloadFallbackSource(url, secret)).blob;
            }
          }
          if (!await saveTrackCover(entry.id, source)) {
            status.textContent = 'Без изменений';
            return;
          }
          status.textContent = 'WebP сохранён ✓';
          form.querySelector('[data-convert-cover]')?.remove();
        } catch (error) {
          status.textContent = error.message;
        } finally { controls.forEach(control => control.disabled = false); input.value = ''; flag.disabled = !(entry.image || entry.fallbackImage); }
      };
      form.querySelector('[data-clean-cover]')?.addEventListener('click', () => save('existing'));
      input.onchange = () => save(input.files[0]);
      form.querySelector('[data-select-cover]').onclick = () => input.click();
      form.querySelector('[data-convert-cover]')?.addEventListener('click', () => save(normalizeUrl(entry.image)));
      form.onpaste = event => {
        const file = event.clipboardData?.files?.[0];
        if (file) { event.preventDefault(); save(file); }
      };
    }

    function managedFallbackImagePath(value) {
      const path = String(value || '').trim().replace(/^\.\//, '');
      return /^images\/[a-z0-9][a-z0-9-]{0,99}\.webp$/i.test(path) ? path : '';
    }

    async function removeFallbackImageFromBrowserCache(path) {
      if (!('caches' in window)) return;
      const url = new URL(path, document.baseURI).href;
      const names = await caches.keys();
      await Promise.all(names
        .filter(name => name.startsWith('op-ed-images-'))
        .map(async name => {
          const cache = await caches.open(name);
          await cache.delete(url);
        }));
    }

    async function deleteFallbackImageCopy(value) {
      const path = managedFallbackImagePath(value);
      if (!path) return false;
      const secret = getImageUploadSecret();
      if (!secret) throw new Error('Не введён UPLOAD_SECRET');
      await workerImageRequest('/delete', secret, { path }, 'json');
      await removeFallbackImageFromBrowserCache(path);
      return true;
    }


    function existingImageMigrationCandidates() {
      return entries.filter(entry =>
        entry && entry.id && String(entry.image || '').trim() && !managedFallbackImagePath(entry.image) && !String(entry.fallbackImage || '').trim()
      );
    }

    function imageMigrationStatus(message, error) {
      const el = $('#oc-image-migration-status');
      if (el) {
        el.textContent = message || '';
        el.style.color = error ? 'var(--pink)' : '';
      }
    }

    function appendImageMigrationLog(message, error) {
      const el = $('#oc-image-migration-log');
      if (!el) return;
      const row = document.createElement('div');
      row.textContent = message;
      row.style.color = error ? 'var(--pink)' : 'var(--muted)';
      el.appendChild(row);
      el.scrollTop = el.scrollHeight;
    }

    function openImageMigrationModal() {
      if (!ensureCatalogAdmin()) return;
      const remaining = existingImageMigrationCandidates().length;
      imageMigrationStatus('Осталось без резервной копии: ' + remaining);
      imageMigrationModal.classList.remove('hidden');
    }

    function closeImageMigrationModal() {
      if (imageMigrationRunning) {
        imageMigrationStopRequested = true;
        imageMigrationStatus('Останавливаю после текущей картинки…');
        return;
      }
      imageMigrationModal.classList.add('hidden');
    }

    async function runExistingImageMigrationBatch() {
      if (imageMigrationRunning || !ensureCatalogAdmin()) return;
      const candidates = existingImageMigrationCandidates().slice(0, 50);
      if (!candidates.length) {
        imageMigrationStatus('Все существующие картинки уже обработаны ✓');
        return;
      }
      if (!getImageUploadSecret()) {
        imageMigrationStatus('Не введён UPLOAD_SECRET.', true);
        return;
      }

      imageMigrationRunning = true;
      imageMigrationStopRequested = false;
      $('#oc-image-migration-start').disabled = true;
      $('#oc-image-migration-stop').disabled = false;
      $('#oc-image-migration-log').innerHTML = '';
      let success = 0;
      let failed = 0;

      for (let index = 0; index < candidates.length; index++) {
        if (imageMigrationStopRequested) break;
        const entry = candidates[index];
        imageMigrationStatus('Обрабатываю ' + (index + 1) + ' из ' + candidates.length + ': ' + entry.title);
        appendImageMigrationLog('▶ ' + (index + 1) + '/' + candidates.length + ' · ' + entry.title);
        try {
          const fallbackImage = await createFallbackImageCopy(entry.image, entry.title, entry.type, progress => {
            const seconds = (progress.elapsedMs / 1000).toFixed(1) + ' с';
            if (progress.state === 'start') {
              appendImageMigrationLog('  … ' + progress.stage);
            } else if (progress.state === 'done') {
              appendImageMigrationLog('  ✓ ' + progress.stage + ' · ' + seconds + (progress.details ? ' · ' + progress.details : ''));
            } else {
              appendImageMigrationLog('  ✕ ' + progress.stage + ' · ' + seconds + ' · ' + progress.details, true);
            }
          });
          appendImageMigrationLog('  … сохранение ссылки fallbackImage в Firebase');
          const firebaseStartedAt = Date.now();
          if (typeof window.OPED_DB.updateOpeningFallbackImage === 'function') {
            await window.OPED_DB.updateOpeningFallbackImage(entry.id, fallbackImage);
          } else {
            await window.OPED_DB.updateOpening(entry.id, { ...entry, fallbackImage });
          }
          appendImageMigrationLog('  ✓ сохранение ссылки fallbackImage в Firebase · ' + ((Date.now() - firebaseStartedAt) / 1000).toFixed(1) + ' с');
          entry.fallbackImage = fallbackImage;
          success++;
          appendImageMigrationLog('✓ Готово: ' + entry.title + ' → ' + fallbackImage);
        } catch (error) {
          failed++;
          const message = error && error.message ? error.message : 'неизвестная ошибка';
          appendImageMigrationLog('✕ ' + entry.title + ': ' + message, true);
          if (/неверный пароль|unauthorized|401/i.test(message)) {
            imageMigrationStopRequested = true;
            appendImageMigrationLog('Пакет остановлен: проверьте UPLOAD_SECRET.', true);
          }
        }
      }

      imageMigrationRunning = false;
      $('#oc-image-migration-start').disabled = false;
      $('#oc-image-migration-stop').disabled = true;
      const remaining = existingImageMigrationCandidates().length;
      imageMigrationStatus(
        (imageMigrationStopRequested ? 'Остановлено. ' : 'Пачка завершена. ') +
        'Успешно: ' + success + ', ошибок: ' + failed + ', осталось: ' + remaining,
        failed > 0
      );
    }

    if (imageMigrationBtn) imageMigrationBtn.addEventListener('click', openImageMigrationModal);
    if (imageMigrationInlineBtn) imageMigrationInlineBtn.addEventListener('click', openImageMigrationModal);
    if ($('#oc-image-migration-start')) $('#oc-image-migration-start').addEventListener('click', runExistingImageMigrationBatch);
    if ($('#oc-image-migration-stop')) $('#oc-image-migration-stop').addEventListener('click', () => {
      imageMigrationStopRequested = true;
      imageMigrationStatus('Останавливаю после текущей картинки…');
    });
    if ($('#oc-image-migration-forget-secret')) $('#oc-image-migration-forget-secret').addEventListener('click', forgetImageUploadSecret);
    if (imageMigrationModal) imageMigrationModal.addEventListener('click', event => {
      if (event.target === imageMigrationModal || event.target.closest('[data-image-migration-close]')) closeImageMigrationModal();
    });

    const matchAnime = attachMatcher();
    const noImage = $('#oc-add-no-image');
    function syncCoverControls() {
      for (const id of ['image', 'fallback-image', 'backup-image', 'uncertain-image']) {
        const input = $('#oc-add-' + id);
        if (input) input.disabled = noImage.checked;
      }
    }
    noImage.addEventListener('change', syncCoverControls);
    syncCoverControls();

    async function addCoverLater(id, row) {
      const prepared = { ...row };
      await prepareCover(prepared);
      await window.OPED_DB.updateOpeningCover(id, '', prepared.image, row);
    }

    $('#oc-add-btn').addEventListener('click', async () => {
      if (!ensureCatalogAdmin()) return;
      if (!ensureNickname()) return;

      const title = $('#oc-add-title').value.trim();
      const type = $('#oc-add-type').value;
      const yearRaw = $('#oc-add-year').value.trim();
      const year = yearRaw ? parseInt(yearRaw, 10) : null;
      const season = $('#oc-add-season').value;
      const studios = parseList($('#oc-add-studio').value);
      const directors = parseList($('#oc-add-director').value);
      const performers = parseList($('#oc-add-performer').value);
      const sameSong = sameSongFields($('#oc-add-same-song')?.value);
      const franchises = franchisesForSave($('#oc-add-franchise').value);
      const alternativeTitles = alternativeTitlesForSave(title, $('#oc-add-alt-titles') ? $('#oc-add-alt-titles').value : '');
      const skipImage = noImage.checked;
      const image = skipImage ? '' : $('#oc-add-image').value.trim();
      const fallbackImage = skipImage ? '' : $('#oc-add-fallback-image').value.trim();
      const makeImageBackup = Boolean($('#oc-add-backup-image') && $('#oc-add-backup-image').checked);
      const link = $('#oc-add-link').value.trim();
      const isChinese = Boolean($('#oc-add-chinese') && $('#oc-add-chinese').checked);
      const isMovie = Boolean($('#oc-add-movie') && $('#oc-add-movie').checked);
      const isShortened = Boolean($('#oc-add-shortened') && $('#oc-add-shortened').checked);
      const uncertainPerformer = Boolean($('#oc-add-uncertain-performer')?.checked);
      const uncertainDirector = Boolean($('#oc-add-uncertain-director')?.checked);
      const uncertainImage = Boolean(image && $('#oc-add-uncertain-image')?.checked);

      const addEntry = { title, type, year, season, studios, directors, performers, franchises, image, link };
      const missingFields = missingAddFormFields(addEntry);
      if (missingFields.length) {
        showMissingFieldsModal(missingFields);
        return;
      }
      if (isDuplicateTitle(title, type, null)) { setStatus(`Такой ${type} уже есть. OP и ED проверяются отдельно.`, true); return; }
      if (!(await confirmSimilarTitleIfNeeded(title, type, null))) {
        setStatus('Добавление отменено: похоже на дубль.');
        return;
      }

      const button = $('#oc-add-btn');
      if (button.disabled) return;
      button.disabled = true;
      try {
        setStatus('Добавляю трек…');
        const skipMatch = $('#oc-add-no-match').checked;
        // Don't hold up the database write for slow external metadata services.
        let animeRefs = null;
        const metadata = Promise.all([
          matchAnime().then(refs => { animeRefs = refs; }),
          suggestSong(document)
        ]);
        await Promise.race([metadata, new Promise(done => setTimeout(done, 900))]);
        const quizDifficulty = Number($('#oc-add-difficulty').value);
        if (skipMatch !== $('#oc-add-no-match').checked || link !== $('#oc-add-link').value.trim() || season !== $('#oc-add-season').value || title !== $('#oc-add-title').value.trim() || yearRaw !== $('#oc-add-year').value.trim()
            || JSON.stringify(alternativeTitles) !== JSON.stringify(alternativeTitlesForSave(title, $('#oc-add-alt-titles').value))) {
          setStatus('Данные изменились во время поиска. Проверь их и нажми «Добавить» ещё раз.', true);
          return;
        }
        const newTrack = {
          songTitle: $('#oc-add-song-title').value.trim(), songTitleAuto: Boolean($('#oc-add-song-title').dataset.auto), title,
          quizDifficulty,
          animeRefs, skipAnimeMatch: skipMatch,
          type,
          year,
          season,
          releaseDate: $('#oc-add-release')?.value || '',
          studios,
          directors,
          performers,
          ...sameSong,
          franchises,
          alternativeTitles,
          image,
          fallbackImage,
          link,
          isChinese,
          isMovie,
          isShortened,
          uncertainPerformer,
          uncertainDirector,
          uncertainImage,
          notes: '',
          createdBy: myName
        };
        if (skipImage !== noImage.checked || (!skipImage && (image !== $('#oc-add-image').value.trim()
            || fallbackImage !== $('#oc-add-fallback-image').value.trim()))) {
          setStatus('Настройки обложки изменились. Проверь трек и нажми «Добавить» ещё раз.', true);
          return;
        }
        const upload = image && makeImageBackup && !managedFallbackImagePath(image).startsWith('images/cover-169-');
        const created = await window.OPED_DB.addOpening(upload ? { ...newTrack, image: '', uncertainImage: false } : newTrack);
        const receipt = $('#oc-add-receipt');
        receipt.innerHTML = '<strong>✓ Карточка добавлена · ' + escapeHtml(title) + '</strong> '
          + videoStatus({ link, createdAt: new Date() })
          + '<span></span>';
        const note = receipt.lastElementChild;
        note.textContent = upload ? 'Загружаю обложку…' : !image && !fallbackImage ? 'Без картинки. Её можно добавить в карточке трека.' : '';
        if (upload) {
          void addCoverLater(created.id, newTrack).then(
            () => { note.textContent = 'Обложка сохранена ✓'; },
            () => { note.textContent = 'Обложка не загрузилась. Её можно добавить в карточке трека.'; }
          );
        }
        try { localStorage.setItem('op-ed-last-added-title-v1', title); } catch (_) {}
        window.OC_ADD_FIELD_HISTORY?.capture?.();

        const resetAddControl = (id, value, checked) => {
          if (window.OC_ADD_FIELD_PINS?.isPinned?.(id)) return;
          const control = $('#' + id);
          if (!control) return;
          if (control.type === 'checkbox') control.checked = Boolean(checked);
          else {
            control.value = value;
            control.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
        resetAddControl('oc-add-difficulty', '0');
        resetAddControl('oc-add-no-match', '', false);
        resetAddControl('oc-add-title', '');
        resetAddControl('oc-add-type', 'OP');
        resetAddControl('oc-add-year', '');
        resetAddControl('oc-add-season', '');
        resetAddControl('oc-add-release', '');
        resetAddControl('oc-add-studio', '');
        resetAddControl('oc-add-director', '');
        resetAddControl('oc-add-performer', '');
        resetAddControl('oc-add-same-song', '');
        resetAddControl('oc-add-franchise', '');
        resetAddControl('oc-add-alt-titles', '');
        resetAddControl('oc-add-image', '');
        resetAddControl('oc-add-fallback-image', '');
        resetAddControl('oc-add-link', '');
        resetAddControl('oc-add-song-title', '');
        $('#oc-add-song-title').placeholder='Название песни';
        delete $('#oc-add-song-title').dataset.auto;
        resetAddControl('oc-add-chinese', '', false);
        resetAddControl('oc-add-movie', '', false);
        resetAddControl('oc-add-shortened', '', false);
        ['oc-add-uncertain-performer', 'oc-add-uncertain-director', 'oc-add-uncertain-image'].forEach(id => {
          const control = $('#' + id);
          if (control) {
            control.checked = false;
            control.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        resetAddControl('oc-add-backup-image', '', true);

        noImage.checked = false;
        syncCoverControls();
        setStatus(upload ? 'Трек добавлен ✓ Загружаю обложку…' : 'Трек добавлен ✓');
      } catch (err) {
        console.error(err);
        const message = err && err.message ? err.message : 'неизвестная ошибка';
        setStatus('Не удалось добавить трек: ' + message, true);
      } finally {
        button.disabled = false;
      }
    });

    function normalizeMainFilterRange(targetFilters) {
      if (!targetFilters.fromYear || !targetFilters.toYear) return;
      const start = Number(targetFilters.fromYear) * 4 + SEASON_ORDER.indexOf(targetFilters.fromSeason);
      const end = Number(targetFilters.toYear) * 4 + SEASON_ORDER.indexOf(targetFilters.toSeason);
      if (start <= end) return;
      [targetFilters.fromYear, targetFilters.toYear] = [targetFilters.toYear, targetFilters.fromYear];
      [targetFilters.fromSeason, targetFilters.toSeason] = [targetFilters.toSeason, targetFilters.fromSeason];
    }

    function applyFilterChange(targetFilters = filters) {
      normalizeMainFilterRange(targetFilters);
      persistFilterStates();
      if (targetFilters === catalogFilters) chartPage = 1;
      profileTopPage = { OP: 1, ED: 1 };
      allRatingsPage = 1;
      syncFilterControls();
      render();
    }

    const debouncedFilterChange = makeDebounced(applyFilterChange, 250);

    function bindSimpleFilter(selector, key, targetFilters, eventName = 'change') {
      const el = $(selector);
      if (!el) return;
      el.addEventListener(eventName, (e) => {
        targetFilters[key] = e.target.value;
        filters = activeTab === 'profile' ? profileFilters : catalogFilters;
        if (eventName === 'input') {
          if (targetFilters === catalogFilters) chartPage = 1;
          persistFilterStates();
          debouncedFilterChange(targetFilters);
        } else applyFilterChange(targetFilters);
      });
    }

    bindSimpleFilter('#oc-f-search', 'search', catalogFilters, 'input');
    bindSimpleFilter('#oc-p-search', 'search', profileFilters, 'input');
    bindSimpleFilter('#oc-f-type', 'type', catalogFilters);
    bindSimpleFilter('#oc-p-type', 'type', profileFilters);
    bindSimpleFilter('#oc-f-from-year', 'fromYear', catalogFilters);
    bindSimpleFilter('#oc-p-from-year', 'fromYear', profileFilters);
    bindSimpleFilter('#oc-f-from-season', 'fromSeason', catalogFilters);
    bindSimpleFilter('#oc-p-from-season', 'fromSeason', profileFilters);
    bindSimpleFilter('#oc-f-to-year', 'toYear', catalogFilters);
    bindSimpleFilter('#oc-p-to-year', 'toYear', profileFilters);
    bindSimpleFilter('#oc-f-to-season', 'toSeason', catalogFilters);
    bindSimpleFilter('#oc-p-to-season', 'toSeason', profileFilters);
    bindSimpleFilter('#oc-f-my-score-cmp', 'myScoreCmp', catalogFilters);
    bindSimpleFilter('#oc-f-my-score-value', 'myScoreValue', catalogFilters, 'input');
    bindSimpleFilter('#oc-f-score-cmp', 'scoreCmp', catalogFilters);
    bindSimpleFilter('#oc-p-score-cmp', 'scoreCmp', profileFilters);
    bindSimpleFilter('#oc-f-score-value', 'scoreValue', catalogFilters, 'input');
    bindSimpleFilter('#oc-p-score-value', 'scoreValue', profileFilters, 'input');
    [['#oc-f-missing', catalogFilters], ['#oc-p-missing', profileFilters]].forEach(([selector, targetFilters]) => {
      const el = $(selector);
      if (!el) return;
      el.addEventListener('change', () => {
        targetFilters.missingOnly = Boolean(el.checked);
        filters = activeTab === 'profile' ? profileFilters : catalogFilters;
        applyFilterChange(targetFilters);
      });
    });
    if (contentFilterSelect) {
      contentFilterSelect.addEventListener('change', (e) => setContentFilterMode(e.target.value));
    }
    $('#oc-sort').addEventListener('change', event => {
      sortMode = event.target.value;
      chartPage = 1;
      persistFilterStates();
      render();
    });

    document.querySelectorAll('[data-filter-suggest]').forEach(input => {
      const key = input.dataset.filterSuggest;
      const select = input.closest('.oc-field').querySelector('select[multiple]');
      const target = select.id.startsWith('oc-p-') ? profileFilters : catalogFilters;
      const picker = bindPicker(select, () => allCategoryValues(key), selected => {
        target[key] = selected;
        filters = activeTab === 'profile' ? profileFilters : catalogFilters;
        applyFilterChange(target);
      });
      filterPickers.set(select, { ...picker, key });
      picker.sync(target[key] || []);
    });

    document.addEventListener('input', (e) => {
      const input = e.target && e.target.closest ? e.target.closest('input[list]') : null;
      if (input) refreshDynamicDatalist(input);
    });
    document.addEventListener('focusin', (e) => {
      const input = e.target && e.target.closest ? e.target.closest('input[list]') : null;
      if (input) refreshDynamicDatalist(input);
    });

    function resetAllFilters() {
      filterPickers.forEach(picker => picker.clear());
      filters.search = ''; filters.type = ''; filters.fromYear = ''; filters.fromSeason = 'winter'; filters.toYear = ''; filters.toSeason = 'fall'; filters.scoreCmp = ''; filters.scoreValue = ''; filters.myScoreCmp = ''; filters.myScoreValue = ''; filters.missingOnly = false;
      // Режим показа китайских / фильмов / укороченных не считаем обычным фильтром.
      // Он сохраняется отдельно и не должен сбрасываться кнопкой «Сбросить фильтры».
      filters.studios = []; filters.directors = []; filters.performers = []; filters.franchises = [];
      if (activeTab === 'chart') {
        sortMode = 'added_desc';
        chartPage = 1;
      }
      profileTopPage = { OP: 1, ED: 1 }; allRatingsPage = 1; arScoreFilter = '';
      persistFilterStates();
      populateFilterOptions();
      syncContentFilterSelect();
      render();
      if (activeTab === 'profile') renderProfile();
    }

    $('#oc-reset-filters').addEventListener('click', resetAllFilters);
    $('#oc-p-reset-filters').addEventListener('click', resetAllFilters);
    $('#oc-p-copy-catalog-filters')?.addEventListener('click', () => {
      Object.assign(profileFilters, cloneFilterState(catalogFilters));
      filters = profileFilters;
      persistFilterStates();
      syncFilterControls();
      applyFilterChange();
      setStatus('Фильтры каталога перенесены в профиль ✓');
    });

    scaleSelect.addEventListener('change', async (e) => {
      if (isPersonalScale() !== (e.target.value === 'five')) {
        catalogFilters.myScoreValue = '';
        chartPage = 1;
        persistFilterStates();
        syncFilterControls();
      }
      await saveScale(e.target.value);
      render();
      if (activeTab === 'profile') renderProfile();
      if (activeTab === 'tier') renderTierList();
      if (activeTab === 'stats') renderStatsPage();
      if (activeTab === 'top100') renderGlobalTop100();
      setStatus('Шкала оценки обновлена ✓');
    });

    $('#oc-topmode-score').addEventListener('click', () => setTopMode('score'));
    $('#oc-topmode-manual').addEventListener('click', () => setTopMode('manual'));
    const manualEditBtn = $('#oc-manual-edit-btn');
    const manualSaveBtn = $('#oc-manual-save-btn');
    const blindRerateBtn = $('#oc-blind-rerate-btn');
    if (blindRerateBtn) blindRerateBtn.addEventListener('click', openBlindReratingSetup);
    if (manualEditBtn) manualEditBtn.addEventListener('click', () => {
      if (!myName || !manualSameUser(profileUser, myName)) return;
      manualEditMode = !manualEditMode;
      manualShowHidden = false;
      if (manualEditMode) { ensureManualOrderForEditing(myName, 'OP'); ensureManualOrderForEditing(myName, 'ED'); }
      renderProfile();
    });
    if (manualSaveBtn) manualSaveBtn.addEventListener('click', async () => {
      if (!myName || !manualSameUser(profileUser, myName)) return;
      try {
        ensureManualOrderForEditing(myName, 'OP');
        ensureManualOrderForEditing(myName, 'ED');
        const result = await saveManualRanks(true);
        manualDirty = false;
        manualSaveBtn.classList.remove('active');
        renderProfile();
        setStatus(result?.pending ? 'Топ-100 сохранён в браузере и ждёт отправки.' : 'Твой топ-100 сохранён и будет виден всем ✓');
      } catch (e) {
        console.error(e);
        setStatus('Не удалось сохранить ручной топ-100.', true);
      }
    });
    if (manualHiddenToggleBtn) manualHiddenToggleBtn.addEventListener('click', () => {
      manualShowHidden = !manualShowHidden;
      allRatingsPage = 1;
      renderProfile();
    });
    profileUserSelect.addEventListener('change', () => { void syncRouteDataSubscriptions(activeTab); manualEditMode = false; manualShowHidden = false; profileTopExpanded = { OP: false, ED: false }; allRatingsPage = 1; profileTopPage = { OP: 1, ED: 1 }; renderProfile(); });

    const tierTypeEl = $('#oc-tier-type');
    const tierYearEl = $('#oc-tier-year');
    const tierSeasonEl = $('#oc-tier-season');
    if (tierTypeEl) tierTypeEl.addEventListener('change', (e) => { tierSelection.type = e.target.value; renderTierList(); });
    if (tierYearEl) tierYearEl.addEventListener('change', (e) => { tierSelection.year = Number(e.target.value); renderTierList(); });
    if (tierSeasonEl) tierSeasonEl.addEventListener('change', (e) => { tierSelection.season = e.target.value; renderTierList(); });

    const statsTypeEl = $('#oc-stats-type');
    if (statsTypeEl) statsTypeEl.addEventListener('change', (e) => { statsTypeFilter = e.target.value; renderStatsPage(); });

    const arMetricEl = $('#oc-ar-metric');
    if (arMetricEl) arMetricEl.addEventListener('change', (e) => {
      arScoreMetric = e.target.value || 'total';
      arScoreFilter = '';
      allRatingsPage = 1;
      populateArScoreOptions(profileUser, applyFilters(entries));
      renderAllRatings(profileUser, applyFilters(entries));
    });
    $('#oc-ar-score').addEventListener('change', (e) => {
      arScoreFilter = e.target.value;
      allRatingsPage = 1;
      renderAllRatings(profileUser, applyFilters(entries));
    });
    if (openingModal) {
      openingModal.addEventListener('click', (e) => {
        if (e.target === openingModal || e.target.closest('[data-modal-close]')) closeCardModal();
      });
      openingModal.addEventListener('beforetoggle', event => {
        if (event.newState === 'open' && event.target.classList.contains('oc-card-popover')) {
          requestAnimationFrame(() => positionCardPopover(event.target));
        }
      }, true);
      openingModal.addEventListener('error', event => {
        if (event.target.matches?.('.oc-vote-avatar img')) event.target.remove();
      }, true);
      openingModal.addEventListener('scroll', event => {
        const panel = openingModal.querySelector('.oc-card-popover:popover-open');
        if (panel && !panel.contains(event.target)) positionCardPopover(panel);
      }, true);
    }

    document.querySelectorAll('[data-globaltop-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        globalTopType = btn.dataset.globaltopType === 'ED' ? 'ED' : 'OP';
        globalTopRenderLimit = 30;
        renderGlobalTop100();
      });
    });
    document.querySelectorAll('[data-globaltop-scope]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!isAdmin()) return;
        globalTopScope = btn.dataset.globaltopScope === 'admins' ? 'admins' : 'all';
        globalTopRenderLimit = 30;
        renderGlobalTop100();
      });
    });

    authRegisterOpenBtn?.addEventListener('click', showRegistrationModal);
    document.addEventListener('click', event => {
      const target = event.target.closest('[data-entity-filter-kind][data-entity-filter-value]');
      if (!target) return;
      event.preventDefault();
      event.stopPropagation();
      applyEntityCardFilter(target.dataset.entityFilterKind, target.dataset.entityFilterValue);
    });
    window.addEventListener('oped-catalog-view-change', event => {
      const first = (chartPage-1)*PAGE_SIZE;
      catalogView = event.detail === 'compact' ? 'compact' : 'detailed';
      const size = catalogView === 'compact' ? 60 : 48;
      if (size !== PAGE_SIZE) {
        PAGE_SIZE = size;
        chartPage = 1 + Math.floor(first / size);
        if (activeTab === 'chart') render();
      }
    });
    registerCloseBtn?.addEventListener('click', () => { hideRegistrationModal(); showAuthModal('Войди или создай аккаунт.'); });
    accessBadge?.addEventListener('click', () => showAuthModal(accessLevel ? 'Войди заново или смени аккаунт.' : 'Войди в аккаунт.'));
    accessBadge?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showAuthModal(accessLevel ? 'Войди заново или смени аккаунт.' : 'Войди в аккаунт.');
      }
    });
    if (authSaveBtn) authSaveBtn.addEventListener('click', commitPersonalLogin);
    if (authCloseBtn) authCloseBtn.addEventListener('click', hideAuthModal);
    if (authIdentifierInput) authIdentifierInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); authPassInput?.focus(); } });
    if (authPassInput) authPassInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitPersonalLogin(); } });
    if (authForgotBtn) authForgotBtn.addEventListener('click', async () => {
      const identifier = String(authIdentifierInput?.value || '').trim();
      const email = identifier.includes('@') ? identifier : '';
      if (!email) { showAuthModal('Для восстановления введи email аккаунта.'); return; }
      try {
        const db = await waitForFirebaseDb();
        await db.resetAccountPassword(email);
        showAuthModal('Письмо для восстановления отправлено ✓');
      } catch (error) { showAuthModal('Не удалось отправить письмо: ' + (error?.message || error)); }
    });
    authLogoutBtn?.addEventListener('click', async () => {
      try {
        await window.OPED_DB?.logoutAccount?.();
        authenticatedUid = '';
        accessLevel = '';
        myName = '';
        sessionStorage.removeItem(ACCESS_KEY);
        localStorage.removeItem(PRIMARY_NAME_KEY);
        localStorage.removeItem(NAME_KEY);
        nameInput.value = '';
        hideAuthModal();
        updateAccessUi();
        render();
        setStatus('Вы вышли из аккаунта.');
      } catch (error) {
        showAuthModal('Не удалось выйти: ' + (error?.message || error));
      }
    });

    if (registerSaveBtn) registerSaveBtn.addEventListener('click', async () => {
      const nickname = String(registerNameInput?.value || myName || '').trim();
      const email = String(registerEmailInput?.value || '').trim();
      const password = String(registerPassInput?.value || '');
      const confirmation = String(registerPassConfirmInput?.value || '');
      if (registerError) registerError.textContent = '';
      if (!nickname) { if (registerError) registerError.textContent = 'Введите никнейм.'; return; }
      if (!/^\S+@\S+\.\S+$/.test(email)) { if (registerError) registerError.textContent = 'Введите корректный email.'; return; }
      if (password.length < 6) { if (registerError) registerError.textContent = 'Пароль должен содержать минимум 6 символов.'; return; }
      if (password !== confirmation) { if (registerError) registerError.textContent = 'Пароли не совпадают.'; return; }
      if (!PERSONAL_ACCOUNT_AUTH_ENABLED) {
        if (registerError) { registerError.textContent = PERSONAL_ACCOUNT_DISABLED_MESSAGE; registerError.style.color = '#FFC857'; }
        return;
      }
      const existing = accountProfile(nickname);
      if (existing?.authUid) { if (registerError) registerError.textContent = 'Для этого ника личный пароль уже установлен.'; return; }
      const registerButtonText = registerSaveBtn?.textContent || 'Зарегистрировать аккаунт';
      if (registerSaveBtn) { registerSaveBtn.disabled = true; registerSaveBtn.textContent = 'Создаём аккаунт…'; }
      if (registerError) { registerError.textContent = 'Создаём аккаунт…'; registerError.style.color = '#FFC857'; }
      try {
        if (!window.OPED_DB || typeof window.OPED_DB.registerAccount !== 'function') throw new Error('Сервис ещё загружается. Попробуй через пару секунд.');
        const result = await window.OPED_DB.registerAccount(nickname, email, password, Boolean(registerRememberInput?.checked));
        const patch = { authUid: result?.user?.uid, authProvider: 'password', passwordEnabled: true };
        const row = accountProfile(nickname);
        if (row) Object.assign(row, patch);
        else firebaseUserProfiles.push({ id: normalizedAccountName(nickname), nickname, nicknameKey: normalizedAccountName(nickname), ...patch });
        registerNameInput.value = '';
        registerEmailInput.value = '';
        registerPassInput.value = '';
        registerPassConfirmInput.value = '';
        if (registerSaveBtn) { registerSaveBtn.disabled = false; registerSaveBtn.textContent = registerButtonText; }
        hideRegistrationModal();
        await applyPersonalAccountSession(result, Boolean(registerRememberInput?.checked));
        setStatus(`Аккаунт «${nickname}» создан, вход выполнен ✓`);
      } catch (error) {
        console.error('Account registration failed', error);
        const code = String(error?.code || '');
        const message = code === 'auth/operation-not-allowed'
          ? 'Регистрация сейчас недоступна.'
          : code === 'auth/invalid-credential' || code === 'auth/wrong-password'
            ? 'Этот email уже существует, но введён неверный пароль. Введи пароль от этого email или восстанови его.'
            : code === 'auth/email-linked-to-another-nickname'
              ? (error?.message || 'Этот email уже связан с другим ником.')
              : code === 'permission-denied' || code === 'firestore/permission-denied'
                ? 'Не удалось сохранить аккаунт.'
                : (error?.message || 'Не удалось зарегистрировать аккаунт.');
        if (registerSaveBtn) { registerSaveBtn.disabled = false; registerSaveBtn.textContent = registerButtonText; }
        if (registerError) { registerError.textContent = message; registerError.style.color = '#FF2E63'; }
      }
    });

    const tierDownloadBtn = $('#oc-tier-download-btn');
    if (tierDownloadBtn) tierDownloadBtn.addEventListener('click', downloadCurrentTierList);

    const arSortModeEl = $('#oc-ar-sort-mode');
    if (arSortModeEl) arSortModeEl.addEventListener('change', (event) => {
      arSortMode = event.target.value || 'score';
      arSortDir = 'desc';
      allRatingsPage = 1;
      updateAllRatingsSortLabel();
      renderAllRatings(profileUser, applyFiltersIgnoringType(entries));
    });

    $('#oc-ar-sort').addEventListener('click', () => {
      arSortDir = arSortDir === 'desc' ? 'asc' : 'desc';
      allRatingsPage = 1;
      updateAllRatingsSortLabel();
      renderAllRatings(profileUser, applyFiltersIgnoringType(entries));
    });

    let tierExportUrl = '';

    async function downloadCurrentTierList() {
      if (!myName) { setStatus('Введите никнейм для скачивания тир-листа.', true); return; }
      const board = $('#oc-tier-list .oc-tier-board');
      if (!board?.querySelector('[data-tier-card]')) {
        setStatus('В этом тир-листе пока нет карточек для скачивания.', true);
        return;
      }
      const { type, year, season } = tierSelection;
      const fallbackLink = $('#oc-tier-download-link');
      const filename = `aboba-tier-${type}-${year}-${season}.png`;
      if (tierExportUrl) URL.revokeObjectURL(tierExportUrl);
      fallbackLink.hidden = true;
      tierDownloadBtn.disabled = true;
      setStatus('Готовлю PNG тир-листа…');
      try {
        const { blob, skipped } = await downloadTierImage(board, {
          title: tierBoardTitle(type),
          caption: tierBoardCaption(season, year, board.querySelectorAll('[data-tier-card]').length),
          entryFor: id => {
            const entry = entriesById.get(id);
            return {
              type: entry?.type,
              coverPositionY: entry?.coverPositionY,
              sources: (managedFallbackImagePath(entry?.image)
                ? [entry.image, entry.fallbackImage]
                : [entry?.fallbackImage, entry?.image]).map(normalizeUrl)
            };
          }
        });
        tierExportUrl = URL.createObjectURL(blob);
        fallbackLink.href = tierExportUrl;
        fallbackLink.download = filename;
        fallbackLink.hidden = false;
        fallbackLink.click();
        setStatus(skipped ? `PNG готов. Без обложек: ${skipped}.` : 'Тир-лист готов к скачиванию.');
      } catch (error) {
        console.error(error);
        setStatus('Не удалось создать PNG тир-листа.', true);
      } finally {
        tierDownloadBtn.disabled = false;
      }
    }

    let personalSessionRestorePromise = null;

    async function restorePersonalSession(clearWhenMissing = false) {
      if (personalSessionRestorePromise) return personalSessionRestorePromise;
      personalSessionRestorePromise = (async () => {
        try {
          const { restoreSavedSession } = await import('./firebase-session.js?v=20261015-fast-session1');
          const saved = await restoreSavedSession();
          let resumed = saved.profile ? saved : null;
          if (saved.user && !saved.profile) {
            const db = await waitForFirebaseDb();
            resumed = await db.resumePersonalAccount();
          } else if (resumed) {
            // Refresh display data after the database module becomes available.
            // This request never delays restoring the signed-in interface.
            void waitForFirebaseDb().then(db => db.resumePersonalAccount())
              .catch(error => console.warn('Background account refresh skipped', error));
          }
          if (resumed) {
            await applyPersonalAccountSession(resumed, true);
            return true;
          }
          if (clearWhenMissing) {
            authenticatedUid = '';
            accessLevel = '';
            sessionStorage.removeItem(ACCESS_KEY);
            updateAccessUi();
          }
          return false;
        } catch (error) {
          console.warn('Saved personal session restore failed', error);
          return false;
        } finally {
          personalSessionRestorePromise = null;
        }
      })();
      return personalSessionRestorePromise;
    }

    window.addEventListener('oped-account-restored', event => {
      if (event?.detail?.authenticated && !authenticatedUid) void restorePersonalSession(false);
    });

    if (!CATALOG_ADMIN_WORKSPACE) import('./aboba-music.js?v=mix2').then(({ mountMusic }) => mountMusic({
      filtered: () => applySort(applyFilters(entries)),
      catalog: () => entries, loadSongTitles,
      artistAlbums: () => {
        if (firebaseDbInstance && !remoteDataState.entityCards.started) ensureEntityCardsWatcher();
        return firebaseEntityCards;
      },
      releaseAlbums: () => {
        if (!activeTab.startsWith('entity-') && remoteDataState.entityCards.started) stopEntityCardsWatcher();
      },
      normalizeImage: normalizeUrl,
      scores: {
        avg: e => avgAny(e.scores), compare: matchesScore, allowed: entryPassesHiddenFlags,
        mine: e => isPersonalScale() ? personalScoreFor(e, myName) : scoreFor(e, myName)
      },
      lookup: id => entriesById.get(String(id)), closeCard: closeCardModal
    })).catch(error => console.warn('Music unavailable', error));

    const initialView = new URLSearchParams(location.search).get('view');
    if (!CATALOG_ADMIN_WORKSPACE && (!initialView || initialView === 'chart')) startPublicCatalog();

    startLinkRepair(() => isAdmin() && window.OPED_DB?.fillAnimeRefs ? entries : [],
      (row, refs) => window.OPED_DB.fillAnimeRefs(row, refs));
    (async function init() {
      void linksReady.then(() => { if (entries.length && activeTab === "chart" && !editingId) render(); });
      updateAccessUi();
      await restorePersonalSession(true);
      await loadName();
      await loadAvatar();
      await loadScale();
      await loadContentFilterMode();
      await loadAvatarsMap();
      await loadManualRanks();
      if (myName && !avatarsMap[myName]) avatarsMap[myName] = myAvatar;
      await loadTierOrders();
      await loadEntries();
      refreshDailyUi();
      if (accessLevel && !myName) showNameModal('Введите никнейм, чтобы продолжить.');
    })();
  })();
