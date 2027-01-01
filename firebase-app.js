import { watchPublicScores } from './rating-index.js?v=quota1';
import { normalizeCoverPosition } from './track-cover-position.js?v=1';
import { getSiteFirestore } from './firestore-local-cache.js?v=1';
import { createTopRankOutbox } from './top-rank-outbox.js?v=1';
    import { initializeApp, getApp, getApps } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
    import {
      getFirestore,
      initializeFirestore,
      persistentLocalCache,
      persistentMultipleTabManager,
      collection,
      doc,
      addDoc,
      getDoc,
      getDocFromCache,
      runTransaction,
      writeBatch,
      arrayUnion,
      getDocs,
      getDocsFromServer,
      getDocFromServer,
      getDocsFromCache,
      setDoc,
      updateDoc,
      deleteDoc,
      onSnapshot,
      query,
      where,
      or,
      documentId,
      limit,
      orderBy,
      Timestamp,
      serverTimestamp,
      deleteField
    } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";
    import { getAuth, onAuthStateChanged, signInAnonymously, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, deleteUser, signOut, setPersistence, browserLocalPersistence, browserSessionPersistence, updateProfile, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
    import { initializeAppCheck, ReCaptchaV3Provider, getToken as getAppCheckToken } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app-check.js";
    import { firebaseConfig, adminUids, appCheckSiteKey } from './firebase-config.js';

    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    let appCheckInstance = null;
    if (appCheckSiteKey) {
      appCheckInstance = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
      });
    }
    const db = getSiteFirestore(app, { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore });
    const auth = getAuth(app);
    const ACCOUNT_PROFILE_CACHE_KEY = 'op-ed-auth-profile-v1';
    let initPromise = null;
    let accountProfileGeneration = 0;

    function safeStorageSet(storage, key, value) {
      try {
        storage.setItem(key, value);
        return true;
      } catch (error) {
        const quota = error?.name === 'QuotaExceededError'
          || error?.code === 22
          || String(error?.message || '').toLowerCase().includes('quota');
        if (!quota) throw error;
        console.warn(`Storage quota reached for ${key}; continuing without persistent cache.`);
        return false;
      }
    }

    function normalizeNickname(nickname) {
      return String(nickname || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-zа-яё0-9_-]+/gi, "_")
        .slice(0, 60);
    }

    function currentUserUid() {
      const user = auth.currentUser;
      return user && !user.isAnonymous ? String(user.uid || '') : '';
    }

    function requirePersonalUid() {
      const uid = currentUserUid();
      if (!uid) throw new Error('Для сохранения нужен личный аккаунт.');
      return uid;
    }

    async function scrubLegacyProfileEmails() {
      const uid = currentUserUid();
      if (!adminUids.includes(uid)) return;
      const snapshot = await getDocs(collection(db, 'userProfiles'));
      const writes = snapshot.docs
        .filter(profileDoc => profileDoc.data()?.loginEmail)
        .map(profileDoc => setDoc(profileDoc.ref, {
          loginEmail: deleteField(),
          updatedAt: serverTimestamp()
        }, { merge: true }));
      if (writes.length) await Promise.all(writes);
    }

    async function setAccountPersistence(remember) {
      await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
    }

    function cacheAccountProfile(user, profile, remember) {
      if (!user?.uid || !profile) return;
      const payload = JSON.stringify({ uid: user.uid, profile });
      safeStorageSet(sessionStorage, ACCOUNT_PROFILE_CACHE_KEY, payload);
      if (remember) safeStorageSet(localStorage, ACCOUNT_PROFILE_CACHE_KEY, payload);
      else localStorage.removeItem(ACCOUNT_PROFILE_CACHE_KEY);
    }

    function cachedAccountProfile(uid) {
      for (const storage of [sessionStorage, localStorage]) {
        try {
          const cached = JSON.parse(storage.getItem(ACCOUNT_PROFILE_CACHE_KEY) || 'null');
          if (cached?.uid === uid && cached.profile) return cached.profile;
        } catch (error) { storage.removeItem(ACCOUNT_PROFILE_CACHE_KEY); }
      }
      return null;
    }

    async function registerAccount(nickname, email, password, remember = true) {
      await setAccountPersistence(remember);
      const displayName = String(nickname || '').trim();
      const safeName = normalizeNickname(displayName);
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPassword = String(password || '');
      let credential;
      let createdNow = false;
      try {
        credential = await createUserWithEmailAndPassword(auth, cleanEmail, cleanPassword);
        createdNow = true;
      } catch (error) {
        if (error?.code !== 'auth/email-already-in-use') throw error;
        credential = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
      }
      try {
        const linkedProfiles = await getDocs(query(collection(db, 'userProfiles'), where('authUid', '==', credential.user.uid), limit(2)));
        const conflict = linkedProfiles.docs.find(profileDoc => profileDoc.id !== safeName);
        if (conflict) {
          const linkedName = String(conflict.data()?.nickname || conflict.id);
          const error = new Error(`Этот email уже привязан к аккаунту «${linkedName}».`);
          error.code = 'auth/email-linked-to-another-nickname';
          throw error;
        }
        await setDoc(doc(db, 'userProfiles', safeName), {
          nickname: displayName,
          nicknameKey: safeName,
          authUid: credential.user.uid,
          authProvider: 'email-password',
          passwordEnabled: true,
          updatedAt: serverTimestamp()
        }, { merge: true });
        await updateProfile(credential.user, { displayName }).catch(error => console.warn('Could not store nickname in Firebase Auth', error));
      } catch (error) {
        if (createdNow) await deleteUser(credential.user).catch(deleteError => console.warn('Could not roll back incomplete account', deleteError));
        throw error;
      }
      const profile = {
        id: safeName,
        nickname: displayName,
        nicknameKey: safeName,
        authUid: credential.user.uid,
        authProvider: 'email-password',
        passwordEnabled: true
      };
      cacheAccountProfile(credential.user, profile, remember);
      return { user: credential.user, profile };
    }

    async function loginAccount(email, password, remember = true) {
      await setAccountPersistence(remember);
      const credential = await signInWithEmailAndPassword(auth, String(email || '').trim().toLowerCase(), String(password || ''));
      return credential.user;
    }

    async function accountProfileByUid(uid) {
      const snapshot = await getDocs(query(collection(db, 'userProfiles'), where('authUid', '==', String(uid || '')), limit(2)));
      const profileDoc = snapshot.docs[0];
      return profileDoc ? { id: profileDoc.id, ...profileDoc.data() } : null;
    }

    async function getAccountProfile(nickname) {
      const safeName = normalizeNickname(nickname);
      if (!safeName) return null;
      const profileDoc = await getDoc(doc(db, 'userProfiles', safeName));
      return profileDoc.exists() ? { id: profileDoc.id, ...profileDoc.data() } : null;
    }

    async function loginPersonalAccount(identifier, password, remember = true) {
      await setAccountPersistence(remember);
      const cleanIdentifier = String(identifier || '').trim();
      if (!cleanIdentifier.includes('@')) throw new Error('Для безопасного входа теперь нужно указывать email.');
      const email = cleanIdentifier.toLowerCase();
      const credential = await signInWithEmailAndPassword(auth, email, String(password || ''));
      const profile = await accountProfileByUid(credential.user.uid);
      if (!profile) throw new Error('Для этого email не найден связанный ник. Открой профиль и заверши регистрацию аккаунта.');
      if (String(profile.authUid || '') !== credential.user.uid) throw new Error('Этот пароль относится к другому аккаунту.');
      if (profile.loginEmail) {
        await setDoc(doc(db, 'userProfiles', profile.id), {
          loginEmail: deleteField(),
          updatedAt: serverTimestamp()
        }, { merge: true });
        delete profile.loginEmail;
      }
      if (credential.user.displayName !== String(profile.nickname || profile.nicknameKey || profile.id || '')) {
        await updateProfile(credential.user, { displayName: String(profile.nickname || profile.nicknameKey || profile.id || '') })
          .catch(error => console.warn('Could not store nickname in Firebase Auth', error));
      }
      cacheAccountProfile(credential.user, profile, remember);
      await scrubLegacyProfileEmails();
      return { user: credential.user, profile };
    }

    function refreshAccountProfileInBackground(user, nickname) {
      const generation = accountProfileGeneration;
      void getAccountProfile(nickname).then(profile => {
        // A delayed response must not restore a profile after logout or an
        // account switch, or cache a nickname now owned by another account.
        if (generation !== accountProfileGeneration || auth.currentUser !== user) return;
        if (!profile || String(profile.authUid || '') !== user.uid) return;
        cacheAccountProfile(user, profile, Boolean(localStorage.getItem(ACCOUNT_PROFILE_CACHE_KEY)));
      }).catch(error => {
        console.warn('Could not refresh saved account profile', error);
      });
    }

    async function resumePersonalAccount() {
      if (typeof auth.authStateReady === 'function') await auth.authStateReady();
      const user = auth.currentUser;
      if (!user || user.isAnonymous) return null;
      const cachedProfile = cachedAccountProfile(user.uid);
      if (cachedProfile && String(cachedProfile.authUid || '') === user.uid) {
        const cachedName = String(cachedProfile.nickname || cachedProfile.nicknameKey || cachedProfile.id || '').trim();
        if (cachedName) {
          // Firebase has restored the real session. The cached profile only
          // supplies display data; Firestore still verifies every protected write.
          refreshAccountProfileInBackground(user, cachedName);
          return { user, profile: cachedProfile };
        }
      }
      if (user.displayName) {
        refreshAccountProfileInBackground(user, user.displayName);
        return {
          user,
          profile: {
            nickname: user.displayName,
            nicknameKey: normalizeNickname(user.displayName),
            authUid: user.uid
          }
        };
      }
      const profile = await accountProfileByUid(user.uid);
      if (!profile || String(profile.authUid || '') !== user.uid || auth.currentUser !== user) return null;
      cacheAccountProfile(user, profile, true);
      return { user, profile };
    }

    function personalAccountDetails() {
      const user = auth.currentUser;
      return user && !user.isAnonymous ? { uid: user.uid, email: user.email || '' } : null;
    }

    async function changePersonalPassword(expectedUid, currentPassword, newPassword) {
      const user = auth.currentUser;
      if (!user?.email || user.isAnonymous || user.uid !== expectedUid) {
        throw new Error('Открой настройки из своего аккаунта.');
      }
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      if (auth.currentUser !== user) throw new Error('Аккаунт изменился.');
      await updatePassword(user, newPassword);
    }

    async function resetAccountPassword(email) {
      return sendPasswordResetEmail(auth, String(email || '').trim().toLowerCase());
    }

    async function logoutAccount() {
      accountProfileGeneration += 1;
      sessionStorage.removeItem(ACCOUNT_PROFILE_CACHE_KEY);
      localStorage.removeItem(ACCOUNT_PROFILE_CACHE_KEY);
      await signOut(auth);
      await signInAnonymously(auth);
    }

    function cleanArray(value) {
      if (Array.isArray(value)) return value.map(x => String(x).trim()).filter(Boolean);
      return String(value || "").split(",").map(x => x.trim()).filter(Boolean);
    }

    function cleanOpening(opening, includeCreatedFields = false) {
      const payload = {
        title: String(opening.title || "").trim(),
        anime: String(opening.anime || "").trim(),
        type: opening.type === "ED" ? "ED" : "OP",
        year: opening.year === null || opening.year === undefined || opening.year === "" ? null : Number(opening.year),
        season: String(opening.season || "").trim(),
        ...(typeof opening.releaseDate === "string" ? {releaseDate: /^\d{4}-\d{2}-\d{2}$/.test(opening.releaseDate) ? opening.releaseDate : ""} : {}),
        studios: cleanArray(opening.studios),
        directors: cleanArray(opening.directors),
        performers: cleanArray(opening.performers),
        franchises: cleanArray(opening.franchises),
        alternativeTitles: cleanArray(opening.alternativeTitles || opening.altTitles || opening.aliases),
        image: String(opening.image || "").trim(),
        fallbackImage: String(opening.fallbackImage || opening.imageFallback || "").trim(),
        uncertainPerformer: Boolean(opening.uncertainPerformer),
        uncertainDirector: Boolean(opening.uncertainDirector),
        uncertainImage: Boolean(opening.uncertainImage),
        sameSongGroupId: String(opening.sameSongGroupId || opening.songGroupId || "").trim(),
        ...(typeof opening.songTitleAuto === "boolean" ? {songTitleAuto: opening.songTitleAuto} : {}),
        ...(typeof opening.songTitle === "string" ? {songTitle: opening.songTitle.trim()} : {}),
        sameSongTitle: String(opening.sameSongTitle || opening.songGroupTitle || "").trim(),
        link: String(opening.link || "").trim(),
        notes: String(opening.notes || "").trim(),
        isChinese: Boolean(opening.isChinese || opening.chinese || opening.isChina || opening.chineseOpening),
        isMovie: Boolean(opening.isMovie || opening.movie || opening.isFilm || opening.filmOpening),
        isShortened: Boolean(opening.isShortened || opening.shortened || opening.isShort || opening.short || opening.shortOpening || opening.shortenedOpening),
        updatedAt: serverTimestamp()
      };
      if (opening.coverPositionY !== undefined) payload.coverPositionY = normalizeCoverPosition(opening.coverPositionY);
      if (includeCreatedFields) {
        if ([1, 2, 3, 4, 5].includes(opening.quizDifficulty)) payload.quizDifficulty = opening.quizDifficulty;
        if (opening.skipAnimeMatch) payload.skipAnimeMatch = true;
        if (Array.isArray(opening.animeRefs) && opening.animeRefs.length === 4) {
          payload.animeRefs = opening.animeRefs.map(id => Number.isSafeInteger(id) && id > 0 ? id : 0);
        }
        payload.createdBy = String(opening.createdBy || "").trim();
        payload.createdAt = serverTimestamp();
      }
      return payload;
    }

    async function init() {
      if (typeof auth.authStateReady === 'function') await auth.authStateReady();
      if (auth.currentUser) return auth.currentUser;
      if (!initPromise) {
        initPromise = signInAnonymously(auth)
          .then(result => result.user)
          .catch(error => {
            initPromise = null;
            throw error;
          });
      }
      return initPromise;
    }

    function catalogCacheRows(rows) {
      return rows.map(row => {
        const next = { ...row };
        ["createdAt", "updatedAt"].forEach(key => {
          const value = next[key];
          if (!value || typeof value !== "object") return;
          if (typeof value.seconds === "number") {
            next[key] = { seconds: value.seconds, nanoseconds: Number(value.nanoseconds || 0) };
          } else if (typeof value.toMillis === "function") {
            next[key] = { milliseconds: value.toMillis() };
          }
        });
        return next;
      });
    }

    async function listCatalogUpdates(since) {
      const changed = query(collection(db, "openings"), where("updatedAt", ">=", Timestamp.fromMillis(since - 120000)));
      const [snapshot, removals] = await Promise.all([
        getDocsFromServer(changed),
        getDoc(doc(db, 'meta', 'catalogRemovals')).catch(() => null)
      ]);
      const deleted = (removals?.data()?.ids || []).map(id => ({ id, removed: true }));
      return catalogCacheRows(snapshot.docs.map(row => ({ ...row.data(), id: row.id }))).concat(deleted);
    }

    function watchOpenings(callback, { progressive = false } = {}) {
      let active = true;
      let deliveredCachedRows = false;
      let cachedRowsById = new Map();
      let since = 0;
      let unsubscribe = () => {};
      let stopProgressive = () => {};
      const roomInvite = new URL(window.location.href).searchParams.has('seasonRoom');
      const startLiveWatcher = () => {
        if (!active) return;
        // A missing file must not turn a failed request into an 8k-document scan.
        if (!(since > 0)) {
          if (!deliveredCachedRows) callback([], { cached: false, error: true });
          return;
        }
        // Keep the published catalog in memory and listen only for later edits.
        const target = query(collection(db, 'openings'), where('updatedAt', '>=', Timestamp.fromMillis(since - 120000)));
        let deleted = new Set();
        const emit = () => {
          if (!active) return;
          const rows = [...cachedRowsById.values()].filter(row => !deleted.has(row.id));
          callback(rows, { cached: false });
          void window.OC_CATALOG_STORE?.write?.(catalogCacheRows(rows));
        };
        const edits = onSnapshot(target, snapshot => {
          for (const change of snapshot.docChanges()) {
            const item = change.doc;
            if (change.type === 'removed') cachedRowsById.delete(item.id);
            else {
              const previous = cachedRowsById.get(item.id);
              const row = { ...item.data({ serverTimestamps: 'estimate' }), id: item.id };
              if (previous?.ratingAggregateVersion && !row.ratingAggregateVersion) {
                for (const key of Object.keys(previous)) if (/rating/i.test(key)) row[key] = previous[key];
              }
              cachedRowsById.set(item.id, row);
            }
          }
          emit();
        }, error => console.warn('Catalog edits unavailable', error));
        const removals = onSnapshot(doc(db, 'meta', 'catalogRemovals'), snapshot => {
          deleted = new Set(snapshot.data()?.ids || []);
          emit();
        }, error => console.warn('Catalog removals unavailable', error));
        unsubscribe = () => { edits(); removals(); };
      };

      const receiveSnapshot = snapshot => {
        if (!active || !snapshot?.rows?.length) return;
        deliveredCachedRows = true;
        if (window.OC_CATALOG_ADMIN_WORKSPACE && !roomInvite) {
          since = Number(snapshot.since || 0);
          cachedRowsById = new Map(snapshot.rows.map(row => [String(row.id || ''), row]));
        }
        callback(snapshot.rows, { cached: true, stale: Boolean(snapshot.stale), inviteOptimized: roomInvite });
      };
      const store = window.OC_CATALOG_STORE;
      let ready;
      if (progressive && !window.OC_CATALOG_ADMIN_WORKSPACE && !roomInvite && store?.readProgressively) {
        const reader = store.readProgressively(receiveSnapshot);
        stopProgressive = reader.stop;
        ready = reader.done;
      } else {
        ready = Promise.resolve(store?.read?.()).then(receiveSnapshot);
      }
      ready.catch(error => console.warn("catalog cache read failed", error)).finally(() => {
        if (!active) return;
        // Гостю по ссылке комнаты достаточно ежедневного статического снимка.
        // Не читаем всю коллекцию openings ради одного приглашения.
        // Only the catalog editing workspace needs live updates.
        // A normal visit must not spend ~8,000 document reads after the
        // published snapshot has already supplied exactly the same catalog.
        if (window.OC_CATALOG_ADMIN_WORKSPACE && !roomInvite) startLiveWatcher();
        else if (!deliveredCachedRows) callback([], { cached: false, error: true });
      });

      return () => {
        active = false;
        stopProgressive();
        unsubscribe();
      };
    }

    function watchOpeningsByIds(ids, callback) {
      if (window.OC_CATALOG_ADMIN_WORKSPACE) {
        const wanted = new Set((ids || []).map(String));
        return watchOpenings((rows, meta) => callback(rows.filter(row => wanted.has(String(row.id))), meta));
      }
      let active = true;
      let stopMissing = () => {};
      const wanted = new Set((ids || []).map(String).filter(Boolean));
      Promise.resolve(window.OC_CATALOG_STORE?.read?.()).then(snapshot => {
        if (!active) return;
        if (!snapshot?.rows?.length) { callback([], { error: true }); return; }
        const known = new Map(snapshot.rows.filter(row => wanted.has(String(row.id))).map(row => [String(row.id), row]));
        const missing = [...wanted].filter(id => !known.has(id));
        if (!missing.length) { callback([...known.values()], { cached: true }); return; }
        // Newly added songs can be absent from the daily file: fetch just
        // those IDs, without resubscribing to every saved/rated song.
        stopMissing = watchLiveOpeningsByIds(missing, (rows, meta = {}) => {
          if (!active) return;
          callback([...known.values(), ...rows], meta);
        });
      }).catch(error => {
        console.error('catalog snapshot read failed', error);
        if (active) callback([], { error: true });
      });
      return () => { active = false; stopMissing(); };
    }

    function watchLiveOpeningsByIds(ids, callback) {
      const unique = [...new Set((ids || []).map(String).filter(Boolean))].sort();
      let active = true;
      if (!unique.length) { queueMicrotask(() => { if (active) callback([]); }); return () => { active = false; }; }
      const batches = [];
      for (let i = 0; i < unique.length; i += 30) batches.push(unique.slice(i, i + 30));
      const results = new Map();
      const stops = batches.map((batch, index) => onSnapshot(query(collection(db, 'openings'), where(documentId(), 'in', batch)), snapshot => {
        if (!active) return;
        results.set(index, snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
        if (results.size === batches.length) callback([...results.values()].flat());
      }, error => {
        if (!active) return;
        console.error('watchOpeningsByIds failed', error);
        callback([], { error: true });
      }));
      return () => { active = false; stops.forEach(stop => stop()); };
    }

    function watchRatings(callback) {
      return watchPublicScores({
        db, doc, getDocFromServer, collection, query, where, Timestamp, onSnapshot, setDoc,
        store: window.OC_CATALOG_STORE, isAdmin: () => adminUids.includes(auth.currentUser?.uid)
      }, callback, error => { console.error('Public scores unavailable', error); callback([]); });
    }

    function invalidateVotes(id) {
      globalThis.AbobaHome?.invalidate(id);
      try { localStorage.removeItem('oc-public-votes-v1:' + id); } catch (_) {}
    }

    const voterProfiles = new Map();
    function loadVoterProfiles(names, callback, { cacheOnly = false } = {}) {
      let active = true;
      const keys = [...new Set(names.map(normalizeNickname).filter(Boolean))];
      const rows = new Map();
      try {
        if (Number(localStorage.getItem('oc-votes-retry-after')) > Date.now()) cacheOnly = true;
      } catch (_) {}
      const avatar = (id, snapshot) => {
        const data = snapshot.data();
        return data && { id, avatar: data.avatar, avatarImage: data.avatarImage };
      };
      const load = async () => {
        // Firestore keeps profiles previously viewed on this device in IndexedDB.
        // Look there before waiting for a network request or an SDK retry.
        await Promise.all(keys.map(async key => {
          const saved = voterProfiles.get(key)?.row;
          if (saved) { rows.set(key, saved); return; }
          try {
            const row = avatar(key, await getDocFromCache(doc(db, 'userProfiles', key)));
            if (row) rows.set(key, row);
          } catch (_) { /* This device has not seen the profile yet. */ }
        }));
        if (!active) return;
        if (rows.size) callback([...rows.values()]);
        if (cacheOnly || !active) return;

        const refresh = keys.filter(key => !(voterProfiles.get(key)?.expires > Date.now()));
        await Promise.all(refresh.map(async key => {
          let item = voterProfiles.get(key);
          if (!item?.pending) {
            item = { row: rows.get(key) };
            voterProfiles.set(key, item);
            item.pending = getDoc(doc(db, 'userProfiles', key)).then(snapshot => {
              item.row = avatar(key, snapshot);
              item.expires = Date.now() + 300000;
            }).catch(() => { /* Keep the last known avatar when offline. */ })
              .finally(() => { item.pending = null; });
          }
          await item.pending;
          if (!active) return;
          const previous = rows.get(key);
          if (previous?.avatar === item.row?.avatar && previous?.avatarImage === item.row?.avatarImage) return;
          if (item.row) rows.set(key, item.row);
          else rows.delete(key);
          callback([...rows.values()]);
        }));
      };
      void load().catch(error => console.warn('Voter avatars unavailable', error));
      return () => { active = false; };
    }

    function watchOpeningVotes(openingId, callback, onError = () => {}) {
      const controller = new AbortController();
      const fields = ['nickname', 'nicknameKey', 'avatar', 'score', 'songScore', 'visualScore'];
      const cacheKey = 'oc-public-votes-v1:' + openingId;
      const backoffKey = 'oc-votes-retry-after';
      let cached, retryAfter = 0;
      try {
        cached = JSON.parse(localStorage.getItem(cacheKey));
        retryAfter = Number(localStorage.getItem(backoffKey));
      } catch (_) {}
      const age = Date.now() - cached?.at;
      if (Array.isArray(cached?.rows) && age >= 0 && age < 60000) {
        void Promise.resolve().then(() => { if (!controller.signal.aborted) callback(cached.rows); });
        return () => controller.abort();
      }
      const load = async () => {
        if (globalThis.AbobaHome) {
          const mirror = await globalThis.AbobaHome.votes(openingId, controller.signal);
          if (controller.signal.aborted) return;
          if (mirror) return mirror;
        }
        if (Date.now() < retryAfter) throw new Error('Firestore ratings query: 429');
        const headers = { 'Content-Type': 'application/json' };
        if (auth.currentUser) headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
        if (appCheckInstance) headers['X-Firebase-AppCheck'] = (await getAppCheckToken(appCheckInstance)).token;
        const response = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/(default)/documents:runQuery`, {
          method: 'POST',
          signal: controller.signal,
          headers,
          body: JSON.stringify({ structuredQuery: {
            from: [{ collectionId: 'ratings' }],
            select: { fields: fields.map(fieldPath => ({ fieldPath })) },
            where: { fieldFilter: {
              field: { fieldPath: 'openingId' }, op: 'EQUAL', value: { stringValue: String(openingId) }
            } }
          } })
        });
        if (response.status === 429) {
          try { localStorage.setItem(backoffKey, String(Date.now() + 60000)); } catch (_) {}
        }
        if (!response.ok) throw new Error(`Firestore ratings query: ${response.status}`);
        const rows = await response.json();
        if (rows.some(row => row.error)) throw new Error('Firestore ratings query: ' + rows.find(row => row.error).error.code);
        if (controller.signal.aborted) return;
        return rows.flatMap(({ document }) => {
          if (!document) return [];
          const row = { id: document.name.split('/').pop() };
          for (const field of fields) {
            const value = document.fields?.[field];
            if (value) row[field] = value.stringValue ?? value.doubleValue ?? value.integerValue;
          }
          return [row];
        });
      };
      const fallback = async error => {
        if (controller.signal.aborted) return;
        let local = [];
        try {
          const snapshot = await getDocsFromCache(query(collection(db, 'ratings'), where('openingId', '==', String(openingId))));
          local = snapshot.docs.map(doc => {
            const data = doc.data();
            return { id: doc.id, ...Object.fromEntries(fields.map(key => [key, data[key]])) };
          });
        } catch (_) {}
        if (controller.signal.aborted) return;
        const saved = Array.isArray(cached?.rows) && Date.now() - cached.at < 7 * 86400000 ? cached.rows : [];
        const rows = new Map([...local, ...saved].map(row => [row.id, row]));
        if (rows.size) callback([...rows.values()], { cached: true, partial: true });
        else onError(error);
      };
      void load().then(rows => {
        if (!rows || controller.signal.aborted) return;
        try {
          const recentKey = 'oc-public-votes-recent';
          const recent = [cacheKey, ...JSON.parse(localStorage.getItem(recentKey) || '[]').filter(key => key !== cacheKey)];
          for (const key of recent.splice(100)) if (key.startsWith('oc-public-votes-v1:')) localStorage.removeItem(key);
          localStorage.setItem(recentKey, JSON.stringify(recent));
          localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), rows }));
        } catch (_) {}
        callback(rows);
      }, fallback).catch(error => { if (!controller.signal.aborted) onError(error); });
      return () => controller.abort();
    }

    function watchRatingsForOpening(openingId, callback, onError = () => {}) {
      const id = String(openingId || '').trim();
      let active = true;
      if (!id) { callback([]); return () => { active = false; }; }
      const stop = onSnapshot(query(collection(db, "ratings"), where("openingId", "==", id)), snapshot => {
        if (active) callback(snapshot.docs.map(row => ({ id: row.id, ...row.data() })));
      }, error => {
        if (active) onError(error);
      });
      return () => { active = false; stop(); };
    }

    function watchRatingsForUser(user, callback) {
      const uid = String(user?.uid || '').trim();
      const nickname = String(user?.nickname || '').trim();
      const nicknameKey = normalizeNickname(nickname);
      const constraints = [];
      if (uid) constraints.push(where('ownerUid', '==', uid));
      if (nicknameKey) constraints.push(where('nicknameKey', '==', nicknameKey));
      if (nickname) constraints.push(where('nickname', '==', nickname));
      if (!constraints.length) {
        callback([]);
        return () => {};
      }
      // One query reads a rating once even if it matches all three identifiers.
      const constraint = constraints.length === 1 ? constraints[0] : or(...constraints);
      let active = true, delivered = false;
      const stop = onSnapshot(query(collection(db, 'ratings'), constraint), snapshot => {
        if (active) { delivered = true; callback(snapshot.docs.map(row => ({ id: row.id, ...row.data() }))); }
      }, error => {
        if (!active) return;
        console.error('watchRatingsForUser error', error);
        if (!delivered) callback([]);
      });
      return () => { active = false; stop(); };
    }

    let profileNicknameDirectoryPromise = null;
    let profileDirectoryPromise = null;

    function listProfileNicknames() {
      if (!profileNicknameDirectoryPromise) {
        profileNicknameDirectoryPromise = listProfileDirectory().then(rows => rows.map(row => row.nickname))
          .catch(error => {
            profileNicknameDirectoryPromise = null;
            throw error;
          });
      }
      return profileNicknameDirectoryPromise;
    }

    async function readDirectoryAvatarsFromFirestore(names) {
      const keys = [...new Set(names.map(normalizeNickname).filter(Boolean))];
      const batches = [];
      for (let start = 0; start < keys.length; start += 30) {
        const constraint = where(documentId(), 'in', keys.slice(start, start + 30));
        batches.push(getDocsFromServer(query(collection(db, 'userProfiles'), constraint)));
      }
      let timeout;
      try {
        const snapshots = await Promise.race([
          Promise.all(batches),
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error('Profile avatar lookup timed out')), 8000);
          })
        ]);
        const avatars = new Map();
        snapshots.forEach(snapshot => snapshot.docs.forEach(row => avatars.set(row.id, String(row.data().avatar || '').trim())));
        return names.map(nickname => ({ nickname, avatar: avatars.get(normalizeNickname(nickname)) || '' }));
      } finally {
        clearTimeout(timeout);
      }
    }

    function listProfileDirectory() {
      if (profileDirectoryPromise) return profileDirectoryPromise;
      profileDirectoryPromise = (async () => {
        // Public nicknames and emoji are available under the userProfiles read rules. Do not make
        // this lightweight directory depend on account restoration or token refresh.
        const headers = {};
        if (appCheckInstance) headers['X-Firebase-AppCheck'] = (await getAppCheckToken(appCheckInstance)).token;
        const profiles = new Map();
        let pageToken = '';
        do {
          const url = new URL(`https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/userProfiles`);
          if (firebaseConfig.apiKey) url.searchParams.set('key', firebaseConfig.apiKey);
          url.searchParams.set('pageSize', '1000');
          // A server-side field mask keeps ratings, tops, queues and settings out
          // of the response, rather than downloading full profiles and discarding them.
          ['nickname', 'displayName', 'name', 'avatar'].forEach(field => url.searchParams.append('mask.fieldPaths', field));
          if (pageToken) url.searchParams.set('pageToken', pageToken);
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 5000);
          let response, body;
          try {
            response = await fetch(url, { headers, signal: controller.signal });
            if (!response.ok) throw new Error(`Не удалось загрузить список профилей (${response.status}).`);
            body = await response.json();
          } finally { clearTimeout(timeout); }
          (body.documents || []).forEach(document => {
            const fields = document.fields || {};
            const name = String(fields.nickname?.stringValue || fields.displayName?.stringValue || fields.name?.stringValue || '').trim();
            if (name) {
              const key = normalizeNickname(name);
              const avatar = String(fields.avatar?.stringValue || '').trim() || profiles.get(key)?.avatar || '';
              profiles.set(key, { nickname: name, avatar });
            }
          });
          pageToken = body.nextPageToken || '';
        } while (pageToken);
        return [...profiles.values()].sort((a, b) => a.nickname.localeCompare(b.nickname, 'ru', { numeric: true, sensitivity: 'base' }));
      })().catch(async error => {
        console.warn('Live nickname directory unavailable; using public names snapshot', error);
        try {
          const response = await fetch(new URL('./profile-nicknames.snapshot.json?v=20260930-nickname-retry1', import.meta.url));
          if (!response.ok) throw error;
          const names = await response.json();
          if (!Array.isArray(names) || !names.every(name => typeof name === 'string')) throw error;
          try {
            return await readDirectoryAvatarsFromFirestore(names);
          } catch (avatarError) {
            console.warn('Profile avatar lookup unavailable', avatarError);
            return names.map(nickname => ({ nickname, avatar: '' }));
          }
        } catch (fallbackError) {
          profileDirectoryPromise = null;
          throw fallbackError;
        }
      });
      return profileDirectoryPromise;
    }

    // Only subscribe to documents belonging to the profiles being viewed.
    function watchProfileDocuments(collectionName, names, callback) {
      const keys = [...new Set(names.map(normalizeNickname).filter(Boolean))];
      const rows = new Map(), ready = new Set();
      let active = true;
      const emit = () => {
        if (active && ready.size === keys.length) callback([...rows.values()]);
      };
      const unsubs = keys.map(key => onSnapshot(doc(db, collectionName, key), snapshot => {
        if (!active) return;
        if (snapshot.exists()) rows.set(key, { id: snapshot.id, ...snapshot.data() });
        else rows.delete(key);
        ready.add(key); emit();
      }, error => {
        if (!active) return;
        console.error(`${collectionName} profile watch error`, error);
        ready.add(key); emit();
      }));
      if (!keys.length) queueMicrotask(emit);
      return () => { active = false; unsubs.forEach(stop => stop()); };
    }
    function watchManualRanksForUsers(names, callback) {
      return watchProfileDocuments('manualRanks', names, callback);
    }
    function watchUserProfilesForUsers(names, callback) {
      return watchProfileDocuments('userProfiles', names, callback);
    }
    function watchRatingsForUsers(users, callback) {
      const rows = new Map(), ready = new Set();
      let active = true;
      const unsubs = users.map((user, i) => watchRatingsForUser(user, result => {
        if (!active) return;
        rows.set(i, result); ready.add(i);
        if (ready.size !== users.length) return;
        const merged = new Map();
        rows.forEach(list => list.forEach(row => merged.set(row.id, row)));
        callback([...merged.values()]);
      }));
      if (!users.length) queueMicrotask(() => { if (active) callback([]); });
      return () => { active = false; unsubs.forEach(stop => stop()); };
    }

    function watchManualRanks(callback) {
      return onSnapshot(collection(db, "manualRanks"), snapshot => callback(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))), error => {
        console.error("watchManualRanks error", error);
        callback([]);
      });
    }

    async function saveManualRanks(nickname, ranks) {
      return topRankOutbox.save(requirePersonalUid(), nickname, ranks);
    }

    async function commitManualRanks({ nickname, ranks, uid, id }) {
      if (currentUserUid() !== uid) throw new Error('Аккаунт изменился.');
      const displayName = String(nickname || "").trim();
      const safeName = normalizeNickname(displayName);
      if (!safeName) throw new Error("Никнейм обязателен");
      const cleanRanks = {
        OP: Array.isArray(ranks && ranks.OP) ? ranks.OP.map(String).slice(0, 100) : [],
        ED: Array.isArray(ranks && ranks.ED) ? ranks.ED.map(String).slice(0, 100) : []
      };
      const payload = {
        nickname: displayName,
        nicknameKey: safeName,
        ownerUid: uid,
        // Metadata-only candidate saves must not publish a manual top.
        manualCreated: ranks?.manualCreated !== false,
        OP: cleanRanks.OP,
        ED: cleanRanks.ED,
        manualOP: cleanRanks.OP,
        manualED: cleanRanks.ED,
        updatedAt: serverTimestamp()
      };
      ['candidatesOP', 'candidatesED'].forEach(field => {
        if (Array.isArray(ranks && ranks[field])) {
          payload[field] = Array.from(new Set(ranks[field].map(String).filter(Boolean)));
        }
      });
      ['pinsOP', 'pinsED'].forEach(field => {
        if (Array.isArray(ranks && ranks[field])) {
          payload[field] = ranks[field]
            .map(pin => ({ id: String(pin?.id || ''), rank: Math.round(Number(pin?.rank) || 0) }))
            .filter(pin => pin.id && pin.rank >= 1 && pin.rank <= 100);
        }
      });
      const manualRef = doc(db, "manualRanks", safeName);
      const profileRef = doc(db, "userProfiles", safeName);
      const orderOf = row => ({
        OP: Array.from(new Set((row?.OP || row?.manualOP || []).map(String).filter(Boolean))).slice(0, 100),
        ED: Array.from(new Set((row?.ED || row?.manualED || []).map(String).filter(Boolean))).slice(0, 100)
      });
      const fingerprint = row => JSON.stringify(orderOf(row));
      await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(manualRef);
        const previous = snapshot.exists() ? snapshot.data() : {};
        if (currentUserUid() !== uid) throw new Error('Аккаунт изменился.');
        if (previous.lastTopOutboxId === id) return;
        const previousOrder = orderOf(previous);
        const next = { ...payload, lastTopOutboxId: id };
        if (ranks?.metadataOnly) {
          next.OP = next.manualOP = previousOrder.OP;
          next.ED = next.manualED = previousOrder.ED;
          if (snapshot.exists()) delete next.manualCreated;
          else next.manualCreated = false;
        } else if (ranks?.expectedOrder && fingerprint(previousOrder) !== fingerprint(ranks.expectedOrder)) {
          throw new Error('Топ уже изменён в другой вкладке. Обнови профиль перед сохранением. Черновик сохранён на этом устройстве.');
        }
        const changed = fingerprint(previousOrder) !== fingerprint(next);
        if (changed) {
          const hasPrevious = previous.topUpdatedAt || previous.manualCreated === true || previousOrder.OP.length || previousOrder.ED.length;
          const savedAtLocal = previous.topUpdatedAt?.toMillis?.() || previous.updatedAt?.toMillis?.() || 0;
          next.history = [
            ...(hasPrevious ? [{ ...previousOrder, savedAtLocal }] : []),
            ...(Array.isArray(previous.history) ? previous.history : [])
          ].slice(0, 30);
          next.topUpdatedAt = serverTimestamp();
        }
        transaction.set(manualRef, next, { merge: true });
        // Keep the public mirror and the authoritative top in the same commit.
        const mirror = { ...next };
        delete mirror.history;
        delete mirror.lastTopOutboxId;
        transaction.set(profileRef, mirror, { merge: true });
      });
      return true;
    }

    const topRankOutbox = createTopRankOutbox({
      storage: localStorage,
      currentUid: currentUserUid,
      submit: commitManualRanks,
      online: () => navigator.onLine !== false,
      locks: navigator.locks,
      onBlocked: job => window.OC_TOAST?.show?.(job.blocked, { type: 'error' })
    });
    const resumeTopRankWrites = () => {
      void topRankOutbox.flush(currentUserUid()).catch(error => console.warn('Could not resume top-100 uploads', error));
    };
    onAuthStateChanged(auth, resumeTopRankWrites);
    window.addEventListener('online', resumeTopRankWrites);

    function watchUserProfiles(callback) {
      return onSnapshot(collection(db, "userProfiles"), snapshot => callback(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))), error => {
        console.error("watchUserProfiles error", error);
        callback([]);
      });
    }

    function watchEntityCards(callback) {
      return onSnapshot(collection(db, "entityCards"), snapshot => callback(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))), error => {
        console.error("watchEntityCards error", error);
        callback([]);
      });
    }

    function entityCardId(type, value) {
      const safeType = String(type || "").trim().toLowerCase().replace(/[^a-z]+/g, "");
      const safeValue = String(value || "").trim().toLowerCase().replace(/[^a-zа-яё0-9]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 120);
      if (!safeType || !safeValue) throw new Error("Не удалось определить альбом");
      return safeType + "__" + safeValue;
    }

    async function saveEntityCard(card) {
      const type = String(card && card.type || "").trim();
      const value = String(card && card.value || "").trim();
      const image = String(card && card.image || "").trim();
      if (!["studios", "performers", "directors", "franchises"].includes(type)) throw new Error("Неизвестный тип альбома");
      if (!value || !image) throw new Error("Укажите объект и обложку");
      const id = entityCardId(type, value);
      await setDoc(doc(db, "entityCards", id), {
        type, value, valueKey: normalizeNickname(value), image,
        updatedBy: requirePersonalUid(), updatedAt: serverTimestamp()
      }, { merge: true });
      return id;
    }

    async function deleteEntityCard(cardId) {
      const safeId = String(cardId || "").trim();
      if (!safeId) throw new Error("Не найден альбом");
      return deleteDoc(doc(db, "entityCards", safeId));
    }

    async function saveUserProfile(nickname, avatar) {
      const displayName = String(nickname || "").trim();
      const safeName = normalizeNickname(displayName);
      if (!safeName) throw new Error("Никнейм обязателен");
      const user = auth.currentUser;
      const uid = requirePersonalUid();
      const cleanAvatar = String(avatar || "🙂").trim() || "🙂";
      await setDoc(doc(db, "userProfiles", safeName), {
        nickname: displayName,
        nicknameKey: safeName,
        authUid: uid,
        avatar: cleanAvatar,
        updatedAt: serverTimestamp()
      }, { merge: true });
      const profile = {
        ...(cachedAccountProfile(uid) || {}),
        id: safeName,
        nickname: displayName,
        nicknameKey: safeName,
        authUid: uid,
        avatar: cleanAvatar
      };
      cacheAccountProfile(user, profile, Boolean(localStorage.getItem(ACCOUNT_PROFILE_CACHE_KEY)));
      return profile;
    }

    async function acknowledgeWelcome(nickname) {
      const displayName = String(nickname || "").trim();
      const safeName = normalizeNickname(displayName);
      if (!safeName) throw new Error("Никнейм обязателен");
      return setDoc(doc(db, "userProfiles", safeName), {
        nickname: displayName,
        nicknameKey: safeName,
        authUid: requirePersonalUid(),
        welcomeAcknowledged: true,
        updatedAt: serverTimestamp()
      }, { merge: true });
    }

    function cleanUserCollections(rows) {
      return (Array.isArray(rows) ? rows : []).slice(0, 40).map((row, index) => ({
        id: String(row?.id || `collection_${Date.now()}_${index}`).replace(/[^a-z0-9_-]+/gi, "_").slice(0, 80),
        title: String(row?.title || "").trim().slice(0, 100),
        description: String(row?.description || "").trim().slice(0, 500),
        ...(typeof row?.cover === "string" && row.cover.length <= 12000 && /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(row.cover) ? { cover: row.cover } : {}),
        trackIds: Array.from(new Set((Array.isArray(row?.trackIds) ? row.trackIds : []).map(String).filter(Boolean))).slice(0, 200),
        createdAtLocal: String(row?.createdAtLocal || new Date().toISOString()),
        updatedAtLocal: new Date().toISOString()
      })).filter(row => row.title);
    }

    function mergeMusicCollections(base, wanted, live) {
      const byId = rows => new Map(rows.map(row => [row.id, row]));
      const prior = byId(base), next = byId(wanted), result = byId(live);
      const fields = ['title', 'cover', 'description'];
      const different = (a,b) => fields.some(k => (a[k] || '') !== (b[k] || '')) ||
        JSON.stringify(a.trackIds) !== JSON.stringify(b.trackIds);
      const conflict = () => { throw Error('Плейлист изменился на другом устройстве. Обнови страницу и повтори действие.'); };
      for (const [id, old] of prior) {
        const edit = next.get(id), remote = result.get(id);
        if (!edit) {
          if (remote && different(remote, old)) conflict();
          result.delete(id);
          continue;
        }
        if (!different(old, edit)) continue;
        if (!remote) conflict();
        const merged = {...remote};
        for (const k of fields) {
          if ((old[k] || '') === (edit[k] || '')) continue;
          if ((remote[k] || '') !== (old[k] || '') && (remote[k] || '') !== (edit[k] || '')) conflict();
          if (edit[k]) merged[k] = edit[k]; else delete merged[k];
        }
        const removed = new Set(old.trackIds.filter(t => !edit.trackIds.includes(t)));
        const added = edit.trackIds.filter(t => !old.trackIds.includes(t));
        const retained = edit.trackIds.filter(t => old.trackIds.includes(t));
        const reordered = JSON.stringify(retained) !== JSON.stringify(old.trackIds.filter(t => !removed.has(t)));
        if (reordered && JSON.stringify(remote.trackIds) !== JSON.stringify(old.trackIds)) conflict();
        merged.trackIds = reordered ? edit.trackIds : [...new Set([...remote.trackIds.filter(t => !removed.has(t)), ...added])];
        if (merged.trackIds.length > 200) throw Error('В плейлисте недостаточно места.');
        result.set(id, merged);
      }
      for (const [id, row] of next) if (!prior.has(id)) {
        if (result.has(id) && different(result.get(id), row)) conflict();
        result.set(id, row);
      }
      if (result.size > 40) throw Error('В профиле уже 40 подборок.');
      const order = rows => rows.map(r => r.id).filter(k => next.has(k) && prior.has(k));
      if (JSON.stringify(order(base)) !== JSON.stringify(order(wanted))) {
        if (JSON.stringify(order(live)) !== JSON.stringify(order(base))) conflict();
        const rank = new Map(wanted.map((r,i) => [r.id,i]));
        return [...result.values()].sort((a,b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
      }
      return [...result.values()];
    }
    async function saveUserCollections(nickname, collections, baseline) {
      const safeName = normalizeNickname(String(nickname || '').trim());
      const uid = requirePersonalUid();
      if (!safeName) throw Error('Никнейм обязателен');
      const profileRef = doc(db, 'userProfiles', safeName);
      const desired = cleanUserCollections(collections);
      const base = Array.isArray(baseline) ? cleanUserCollections(baseline) : null;
      if (desired.length !== collections.length || collections.some(r => r.trackIds?.length > 200)) throw Error('Проверь лимиты плейлистов.');
      return runTransaction(db, async tx => {
        const snapshot = await tx.get(profileRef);
        if (!snapshot.exists()) throw Error('Профиль не найден');
        const profile = snapshot.data();
        if (currentUserUid() !== uid || (profile.authUid !== uid && !adminUids.includes(uid))) throw Error('Аккаунт изменился.');
        const live = cleanUserCollections(profile.collections);
        if (!base && live.length) throw Error('Обнови страницу перед сохранением плейлиста.');
        const rows = mergeMusicCollections(base || [], desired, live);
        tx.update(profileRef, {collections:rows, collectionsUpdatedAt:serverTimestamp(), updatedAt:serverTimestamp()});
        return rows;
      });
    }

    const JOURNAL_FIELDS = [
      "title", "type", "year", "season", "studios", "directors", "performers",
      "franchises", "alternativeTitles", "animeRefs", "quizDifficulty", "releaseDate", "songTitle", "songTitleAuto", "sameSongGroupId", "sameSongTitle",
      "image", "fallbackImage", "coverPositionY", "link", "notes", "isChinese", "isMovie", "isShortened",
      "uncertainPerformer", "uncertainDirector", "uncertainImage", "coverHasCredits"
    ];

    function journalValue(value) {
      if (Array.isArray(value)) {
        return value
          .slice(0, 30)
          .map(item => String(item || "").trim().slice(0, 180))
          .filter(Boolean);
      }
      if (typeof value === "string") return value.slice(0, 800);
      if (value === undefined) return null;
      return value;
    }

    function journalChanges(before, after) {
      const changes = [];
      JOURNAL_FIELDS.forEach(field => {
        const oldValue = journalValue(before?.[field]);
        const newValue = journalValue(after?.[field]);
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return;
        changes.push({ field, before: oldValue, after: newValue });
      });
      return changes;
    }

    async function appendCatalogJournal(action, openingId, before, after) {
      try {
        const uid = requirePersonalUid();
        if (!adminUids.includes(uid)) return;
        const changes = journalChanges(before, after);
        if (action === "update" && !changes.length) return;
        const journalRef = doc(db, "meta", "catalogJournal");
        const snapshot = await getDoc(journalRef);
        const current = Array.isArray(snapshot.data()?.entries) ? snapshot.data().entries : [];
        const actorName = String(auth.currentUser?.displayName || after?.updatedByName || before?.updatedByName || after?.createdBy || "админ").trim() || "админ";
        const row = {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          action,
          openingId: String(openingId || ""),
          title: String(after?.title || before?.title || "Без названия"),
          type: String(after?.type || before?.type || ""),
          actorName,
          actorUid: uid,
          at: new Date().toISOString(),
          changes: changes.slice(0, 20)
        };
        await setDoc(journalRef, {
          entries: [row, ...current].slice(0, 300),
          updatedAt: serverTimestamp()
        }, { merge: true });
      } catch (error) {
        console.warn("Catalog journal write failed", error);
      }
    }

    function watchCatalogJournal(callback) {
      return onSnapshot(doc(db, "meta", "catalogJournal"), snapshot => {
        callback(Array.isArray(snapshot.data()?.entries) ? snapshot.data().entries : []);
      }, error => {
        console.error("watchCatalogJournal error", error);
        callback([]);
      });
    }

    async function openingBeforeWrite(ref) {
      try {
        const cached = await getDocFromCache(ref);
        if (cached.exists()) return cached.data();
      } catch (_) {}
      const catalog = window.OC_CATALOG_STORE;
      const rows = catalog?.peek() || (await catalog?.readCached())?.rows;
      return rows?.find(row => String(row.id) === ref.id) || (await getDoc(ref)).data() || {};
    }

    async function addOpening(opening) {
      const payload = {
        ...cleanOpening(opening, true),
        updatedByUid: requirePersonalUid(),
        updatedByName: String(auth.currentUser?.displayName || opening?.createdBy || "").trim()
      };
      const created = await addDoc(collection(db, "openings"), payload);
      await appendCatalogJournal("create", created.id, null, { ...opening, ...payload });
      return created;
    }

    async function updateOpening(openingId, opening) {
      const safeOpeningId = String(openingId || "").trim();
      if (!safeOpeningId) throw new Error("Не найден id трека");
      const openingRef = doc(db, "openings", safeOpeningId);
      const before = await openingBeforeWrite(openingRef);
      const payload = {
        ...cleanOpening(opening, false),
        updatedByUid: requirePersonalUid(),
        updatedByName: String(auth.currentUser?.displayName || "").trim()
      };
      if (before && (before.image || '') !== payload.image) payload.coverHasCredits = false;
      await updateDoc(openingRef, payload);
      await appendCatalogJournal("update", safeOpeningId, before, { ...before, ...opening, ...payload });
      return true;
    }

    async function setCoverCredits(id, expected, enabled) {
      const uid = requirePersonalUid();
      if (!adminUids.includes(uid)) throw Error('Нужны права администратора.');
      const ref = doc(db, 'openings', String(id));
      await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const row = snap.data();
        if (!row || (row.image || row.fallbackImage || '') !== expected || (enabled && !expected))
          throw Error('Обложка изменилась. Открой карточку заново.');
        tx.update(ref, { coverHasCredits: Boolean(enabled), updatedAt: serverTimestamp(), updatedByUid: uid });
      });
    }

    // Recheck identity inside the transaction after the external lookup.
    async function fillAnimeRefs(entry, refs) {
      const uid = requirePersonalUid();
      if (!adminUids.includes(uid)) return false;
      const ref = doc(db, 'openings', String(entry.id));
      return runTransaction(db, async tx => {
        const row = (await tx.get(ref)).data();
        if (!row || row.skipAnimeMatch || row.title !== entry.title || Number(row.year) !== entry.year ||
            JSON.stringify(row.alternativeTitles || []) !== JSON.stringify(entry.alternativeTitles || []) ||
            JSON.stringify(row.animeRefs || []) !== JSON.stringify(entry.animeRefs || [])) return false;
        tx.update(ref, { animeRefs: refs, updatedAt: serverTimestamp(), updatedByUid: uid });
        return true;
      });
    }

    async function updateOpeningCover(id, expectedImage, path, initialCover = null) {
      const uid = requirePersonalUid();
      if (!adminUids.includes(uid)) throw new Error('Для смены обложки нужны права администратора.');
      if (!/^images\/[a-z0-9][a-z0-9-]{0,99}\.webp$/.test(path)) throw new Error('Некорректный путь к WebP.');
      const ref = doc(db, 'openings', String(id));
      const { before, patch } = await runTransaction(db, async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists()) throw new Error('Трек больше не существует.');
        const before = snapshot.data();
        if ((before.image || '') !== expectedImage) throw new Error('Обложка уже изменилась. Открой карточку заново.');
        const patch = {
          coverHasCredits: Boolean(initialCover?.coverHasCredits),
          image: path, fallbackImage: before.image || before.fallbackImage || initialCover?.image || '',
          coverPositionY: 50, uncertainImage: Boolean(initialCover?.uncertainImage)
        };
        tx.update(ref, { ...patch, updatedAt: serverTimestamp(), updatedByUid: uid,
          updatedByName: String(auth.currentUser?.displayName || '').trim() });
        return { before, patch };
      });
      await appendCatalogJournal('update', String(id), before, { ...before, ...patch });
      return patch;
    }

    async function updateOpeningFallbackImage(openingId, fallbackImage) {
      const safeOpeningId = String(openingId || "").trim();
      if (!safeOpeningId) throw new Error("Не найден id трека");
      const openingRef = doc(db, "openings", safeOpeningId);
      const before = await openingBeforeWrite(openingRef);
      const payload = {
        fallbackImage: String(fallbackImage || "").trim(),
        updatedByUid: requirePersonalUid(),
        updatedByName: String(auth.currentUser?.displayName || "").trim(),
        updatedAt: serverTimestamp()
      };
      await updateDoc(openingRef, payload);
      await appendCatalogJournal("update", safeOpeningId, before, { ...before, ...payload });
      return true;
    }

    async function deleteOpening(openingId) {
      const safeOpeningId = String(openingId || "").trim();
      if (!safeOpeningId) throw new Error("Не найден id трека");
      const openingRef = doc(db, "openings", safeOpeningId);
      const before = await openingBeforeWrite(openingRef);
      const batch = writeBatch(db);
      batch.delete(openingRef);
      batch.set(doc(db, 'meta', 'catalogRemovals'), {
        ids: arrayUnion(safeOpeningId)
      }, { merge: true });
      await batch.commit();
      await appendCatalogJournal("delete", safeOpeningId, before, null);
      return true;
    }

    function mirrorRating(write, openingId, nicknameKey) {
      if (!globalThis.AbobaHome) return write;
      void write.then(async () => {
        const body = JSON.stringify({openingId, nicknameKey});
        for (const delay of [0, 900, 3000]) {
          if (delay) await new Promise(resolve => setTimeout(resolve, delay));
          try {
            const response = await (globalThis.AbobaFetch||fetch)('https://ordennom.ru/v1/ratings/mirror', {
              method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
              headers: {'Content-Type':'application/json'}, body, keepalive: true,
              signal: AbortSignal.timeout(6000)
            });
            if (response.status !== 503) break;
          } catch {}
        }
      }).catch(() => {});
      return write;
    }

    async function saveRating(openingId, nickname, score) {
      const displayName = String(nickname || "").trim();
      const safeName = normalizeNickname(displayName);
      const safeOpeningId = String(openingId || "").trim();
      if (!safeName) throw new Error("Никнейм обязателен");
      if (!safeOpeningId) throw new Error("Не найден id трека");
      invalidateVotes(safeOpeningId);
      return mirrorRating(setDoc(doc(db, "ratings", `${safeName}__${safeOpeningId}`), {
        openingId: safeOpeningId,
        nickname: displayName,
        nicknameKey: safeName,
        ownerUid: requirePersonalUid(),
        score: Number(score),
        updatedAt: serverTimestamp()
      }, { merge: true }), safeOpeningId, safeName);
    }

    async function deleteRating(openingId, nickname, fields = ["score", "songScore", "visualScore", "comment"]) {
      const displayName = String(nickname || "").trim();
      const safeName = normalizeNickname(displayName);
      const safeOpeningId = String(openingId || "").trim();
      if (!safeName) throw new Error("Никнейм обязателен");
      if (!safeOpeningId) throw new Error("Не найден id трека");
      const payload = { openingId: safeOpeningId, nickname: displayName, nicknameKey: safeName, ownerUid: requirePersonalUid(), updatedAt: serverTimestamp() };
      fields.forEach(field => { payload[field] = deleteField(); });
      invalidateVotes(safeOpeningId);
      return mirrorRating(setDoc(doc(db, "ratings", `${safeName}__${safeOpeningId}`), payload, { merge: true }), safeOpeningId, safeName);
    }

    async function syncMusicFavorites(uid, payload, retry = true) {
      const user = auth.currentUser;
      if (!user || user.isAnonymous || user.uid !== uid) throw Error('Account changed');
      const token = await user.getIdToken(!retry);
      if (currentUserUid() !== uid) throw Error('Account changed');
      const response = await fetch('https://ordennom.ru/v1/music/favorites', {
        method: 'POST', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        cache: 'no-store', signal: AbortSignal.timeout(15000),
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
        body: JSON.stringify(payload)
      });
      if (response.status === 401 && retry) return syncMusicFavorites(uid, payload, false);
      if (!response.ok || currentUserUid() !== uid) throw Error('Music sync failed');
      return response.json();
    }

    window.OPED_DB = {
      syncMusicFavorites,
      init,
      listCatalogUpdates,
      watchOpenings,
      watchOpeningsByIds,
      watchRatings,
      watchRatingsForUser,
      watchOpeningVotes,
      invalidateVotes,
      loadVoterProfiles,
      watchRatingsForOpening,
      watchRatingsForUsers,
      listProfileNicknames,
      listProfileDirectory,
      watchManualRanksForUsers,
      watchUserProfilesForUsers,
      watchManualRanks,
      watchUserProfiles,
      watchEntityCards,
      saveEntityCard,
      deleteEntityCard,
      saveManualRanks,
      saveUserProfile,
      saveUserCollections,
      watchCatalogJournal,
      acknowledgeWelcome,
      addOpening,
      updateOpening,
      updateOpeningFallbackImage,
      fillAnimeRefs,
      updateOpeningCover,
      setCoverCredits,
      deleteOpening,
      mirrorRating,
      saveRating,
      deleteRating,
      normalizeNickname,
      registerAccount,
      loginAccount,
      getAccountProfile,
      loginPersonalAccount,
      resumePersonalAccount,
      resetAccountPassword,
      personalAccountDetails,
      changePersonalPassword,
      logoutAccount,
      currentUserUid
    };
    window.dispatchEvent(new Event("oped-db-ready"));


// Outbox contains unsent changes only. Key by the signed-in UID, never by display name.
function installMarkSync(){
 const prefix=uid=>'aboba.marks.pending.v1:'+encodeURIComponent(uid)+':'
 const key=(uid,id)=>prefix(uid)+id
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
 const valid=a=>Array.isArray(a)&&a.length<=9&&a.every(m=>m&&Number.isFinite(m.t)&&m.t>=0&&m.t<=86400&&typeof m.note==='string'&&m.note.length<=140)
 const get=k=>{try{const p=JSON.parse(localStorage.getItem(k));return p&&valid(p.marks)&&valid(p.base)&&Number.isSafeInteger(p.rev)?p:null}catch{return null}}
 const active=u=>u&&!u.isAnonymous&&auth.currentUser?.uid===u.uid
 const fail=reason=>Object.assign(Error('marks'),{reason})
 const views=new Map(),jobs=new Map()
 async function send(u,data,refresh=false){
  if(!active(u))throw fail('auth')
  let token
  try{token=await u.getIdToken(refresh)}catch(e){throw fail(e.code==='auth/network-request-failed'?'network':'auth')}
  if(!active(u))throw fail('auth')
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10500)
  try{
   const r=await (window.AbobaFetch||fetch)('https://ordennom.ru/player-marks',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data),signal:controller.signal})
   if([401,403].includes(r.status)){if(!refresh)return send(u,data,true);throw fail('denied')}
   if(!r.ok)throw fail('server')
   const result=await r.json()
   if(!valid(result.marks)||!Number.isSafeInteger(result.rev))throw fail('server')
   if(!active(u))throw fail('auth')
   return result
  }catch(e){throw e.reason?e:fail(controller.signal.aborted?'timeout':'network')}
  finally{clearTimeout(timer)}
 }
 function merge(base,local,remote){
  if(equal(remote,base)||equal(local,remote))return local
  if(equal(local,base))return remote
  const toMap=a=>new Map(a.map(m=>[m.t,m]))
  const [b,l,r]=[base,local,remote].map(toMap)
  if(b.size!==base.length||l.size!==local.length||r.size!==remote.length)return null
  for(const t of new Set([...b.keys(),...l.keys()])){
   if(equal(b.get(t),l.get(t)))continue
   if(!equal(b.get(t),r.get(t))&&!equal(l.get(t),r.get(t)))return null
   if(l.has(t))r.set(t,l.get(t));else r.delete(t)
  }
  return r.size<=9?[...r.values()]:null
 }
 function emit(k,state,status){for(const view of views.get(k)||[])view(state,status)}
 async function flush(u,id){
  const k=key(u.uid,id)
  for(let i=0;i<5&&active(u);i++){
   const p=get(k);if(!p)return
   if(p.conflict)return emit(k,p,'conflict')
   let r
   try{r=await send(u,{id,rev:p.rev,marks:p.marks})}
   catch(e){if(active(u)&&get(k))emit(k,get(k),'pending');return}
   const latest=get(k)
   if(!active(u)||!latest)return
   if(!equal(latest,p)){
    if(!r.conflict&&latest.rev===p.rev&&equal(latest.base,p.base))
     localStorage.setItem(k,JSON.stringify({...latest,base:r.marks,rev:r.rev}))
    continue
   }
   if(r.conflict&&!equal(r.marks,p.marks)){
    const combined=merge(p.base,p.marks,r.marks)
    if(!combined){
     const conflict={...p,conflict:r};localStorage.setItem(k,JSON.stringify(conflict))
     emit(k,conflict,'conflict');return
    }
    if(!equal(combined,r.marks)){
     localStorage.setItem(k,JSON.stringify({marks:combined,base:r.marks,rev:r.rev}))
     continue
    }
   }
   localStorage.removeItem(k);emit(k,r,'ready');return
  }
 }
 function sync(u,id){
  const k=key(u.uid,id)
  if(!jobs.has(k)){
   const task=()=>flush(u,id)
   const job=navigator.locks?navigator.locks.request(k,task):Promise.resolve().then(task)
   jobs.set(k,job.catch(()=>{}).finally(()=>jobs.delete(k)))
  }
  return jobs.get(k)
 }
 let scanning=false
 async function sweep(){
  const u=auth.currentUser
  if(!active(u)||scanning||navigator.onLine===false)return
  scanning=true
  try{
   const start=prefix(u.uid)
   for(const k of Object.keys(localStorage).filter(k=>k.startsWith(start))){
    const id=k.slice(start.length)
    if(!active(u))return
    if(/^[\w-]{1,128}$/.test(id)&&get(k)&&!get(k).conflict)await sync(u,id)
   }
  }catch{}finally{scanning=false}
 }
 window.addEventListener('online',sweep)
 window.addEventListener('pageshow',sweep)
 onAuthStateChanged(auth,sweep)
 setInterval(sweep,45000)
 window.connectAbobaMarks=(id,render)=>{
  let current,closed=false
  const off=onAuthStateChanged(auth,u=>{
   if(closed)return
   current?.close();current=null
   if(!active(u))return render([],'login')
   const k=key(u.uid,id)
   let stopped=false,loading=false,state=null,local=false
   const alive=()=>!stopped&&active(u)
   function update(r,status){
    if(!alive())return
    state=r;local=status==='local'||status==='pending'
    render(r.marks,status)
   }
   if(!views.has(k))views.set(k,new Set())
   views.get(k).add(update)
   async function load(){
    if(!alive()||loading)return
    const saved=get(k)
    if(saved){update(saved,saved.conflict?'conflict':'pending');return sync(u,id)}
    loading=true
    const before=state
    const slow=setTimeout(()=>{if(alive()&&!state&&!get(k))update({marks:[],rev:0},'local')},3000)
    try{
     const r=await send(u,{id})
     if(alive()&&(before===state||local)&&!get(k))update(r,'ready')
    }catch(e){
     if(!alive()||before!==state||get(k))return
     if(!state){
      if(['denied','auth'].includes(e.reason))render([],e.reason)
      else update({marks:[],rev:0},'local')
     }
    }finally{clearTimeout(slow);loading=false}
   }
   const online=()=>{if(local||!state)void load()}
   window.addEventListener('online',online)
   current={load,close(){
    stopped=true;window.removeEventListener('online',online)
    const listeners=views.get(k);listeners?.delete(update);if(!listeners?.size)views.delete(k)
   },async save(marks){
    if(!alive()||!state||!valid(marks))throw fail('auth')
    const old=get(k)
    if(old&&!equal(old.marks,state.marks)){update(old,old.conflict?'conflict':'pending');throw fail('changed')}
    const start=old?.conflict||state
    if(old?.conflict&&!confirm('На другом устройстве метки изменились. Заменить серверную версию текущими метками? Отмена сохранит обе версии раздельно.'))throw fail('conflict')
    const p={rev:start.rev,base:start.base||start.marks,marks}
    try{localStorage.setItem(k,JSON.stringify(p))}
    catch{
     const result=await send(u,{id,rev:start.rev,marks})
     update(result,'ready');if(result.conflict)throw fail('conflict')
     return
    }
    state=p
    void sync(u,id)
   }}
   render([],'loading');void load()
  })
  return {retry(){current?.load()},save(data){if(!current)throw fail('auth');return current.save(data)},close(){closed=true;off();current?.close()}}
 }
 window.dispatchEvent(new Event('aboba-account-ready'))
}
installMarkSync()
