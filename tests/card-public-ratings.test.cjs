const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

const dbReads = [];
let callback, errorCallback, stopped = 0;
const dbContext = vm.createContext({
  db: {}, collection: (_,name) => name, where: (...args) => args, query: (...args) => args,
  onSnapshot: (query, cb, error) => { dbReads.push(query); callback=cb; errorCallback=error; return () => stopped++; }
});
const dbSource=source('firebase-app.js');
vm.runInContext(dbSource.slice(dbSource.indexOf('    function watchRatingsForOpening('),dbSource.indexOf('    function watchRatingsForUser(')),dbContext);
let received = [], errors=0;
const cancel=dbContext.watchRatingsForOpening('track-1',rows=>received.push(rows),()=>errors++);
assert.deepEqual(JSON.parse(JSON.stringify(dbReads)),[['ratings',['openingId','==','track-1']]]);
callback({docs:[{id:'vote',data:()=>({nickname:'Other',score:9})}]}); assert.equal(received[0][0].nickname,'Other');
cancel(); callback({docs:[]}); errorCallback(Error('late')); assert.equal(received.length,1); assert.equal(errors,0); assert.equal(stopped,1);

let hidden=false, id='track-1', listeners=[], profileListeners=[], cancelled=0, cancelledProfiles=0;
const commentListeners = [];
const list={innerHTML:''}, strip={innerHTML:''}, count={textContent:''}, input={value:'7.3'};
const element = () => ({
  innerHTML: '', textContent: '', hidden: false, disabled: false, events: {},
  addEventListener(name, callback) { this.events[name] = callback; }
});
const commentFields = Object.fromEntries(['count', 'list', 'pages', 'prev', 'next', 'page-label']
  .map(name => [`[data-comment-${name}]`, element()]));
const comments = { ...element(), open: false, querySelector: selector => commentFields[selector] };
const commentList = commentFields['[data-comment-list]'];
const topListeners = [];
const entry={id, scores:{Me:8},songScores:{Me:6},visualScores:{}};
const average=scores=>{const values=Object.values(scores); return values.length?values.reduce((a,b)=>a+b,0)/values.length:null;};
const context=vm.createContext({
  window:{OPED_DB:{
    watchOpeningVotes:(id,cb,error)=>{listeners.push({id,cb,error});return ()=>cancelled++;},
    watchRatingsForOpening:(id,cb,error)=>{
      const subscription = { id, cb, error, stopped: false };
      commentListeners.push(subscription);
      return () => { subscription.stopped = true; };
    },
    watchUserProfilesForUsers:(keys,cb)=>{profileListeners.push({keys:Array.from(keys),cb});return ()=>cancelledProfiles++;},
    watchManualRanksForUsers:(keys,cb)=>{const sub = {keys:Array.from(keys),cb,stopped:false}; topListeners.push(sub); return ()=>{sub.stopped=true;};}
  }},
  openingModal:{classList:{contains:()=>hidden},querySelector:selector=>selector==='[data-entry-id]'?{dataset:{entryId:id}}:selector==='.oc-votes'?list:selector==='.oc-opening-score-strip .oc-detail-grid'?strip:selector==='[data-opening-rating-count]'?count:selector==='.oc-opening-comments'?comments:input},
  myName:'Me',MIN_PUBLIC_VOTES:3,isAdmin:()=>false,avg:average,adminAvg:average,avgAny:average,adminRatingCount:s=>Object.keys(s).length,
  ratingCount:s=>Object.keys(s).length,formatScore:v=>v===null?'—':String(v),
  escapeHtml:s=>String(s).replaceAll('<','&lt;'),avatarFor:()=>'',songScoreFor:(e,n)=>e.songScores[n]??null,visualScoreFor:(e,n)=>e.visualScores[n]??null,
  profileImage: value=>value || '', dailyProfileFor:()=>null, manualUserSafeKey:name=>name.toLowerCase(),
  normalizeOptionalNumber:v=>v===null||v===undefined||v===''?null:Number(v),
  normalizePublicScore:v=>v===null||v===undefined||v===''?null:Number(v),
  entryTimestamp: row => Number(row.createdAt || row.updatedAt || 0),
  manualRankRowIdentity: row => ({safeKey: row.id}),
  CONFIRMED_LEGACY_MANUAL_TOP_KEYS: new Set(),
  console:{error(){}}
});
const app=source('index-app.js');
vm.runInContext(app.slice(app.indexOf('    function cardScoreRowsMarkup('),app.indexOf('    function openCardModal(')),context);
context.startCardRatings(entry,{enabled:true,songLabel:'Песня',visualLabel:'Визуал'});
assert.equal(list.innerHTML.includes('Загружаем'),true);
const votes = [{nickname:'Me',score:8,songScore:6},{nickname:'Other',nicknameKey:'other_account',avatar:'🐱',score:10,songScore:9},{nickname:'Total only',score:7},{nickname:'<Guest>',score:null}];
listeners[0].cb(votes);
assert.match(list.innerHTML, /Other<\/span><strong>10<\/strong>/);
assert(!list.innerHTML.includes('Guest'));
assert(strip.innerHTML.includes(`>${average({Me:8, Other:10, 'Total only':7})}<`));
assert(list.innerHTML.includes('🐱'));
assert(list.innerHTML.includes('🙂'));
assert.equal((list.innerHTML.match(/popover="auto"/g) || []).length,2);
assert.match(list.innerHTML, /<dt>Песня<\/dt><dd>9<\/dd>/);
assert(!list.innerHTML.includes('<dt>Визуал</dt>'));
assert.match(list.innerHTML, /Total only<\/span><strong>7<\/strong><\/span>/);
assert.deepEqual(profileListeners[0].keys,['me','other_account','total only']);
profileListeners[0].cb([{id:'other_account',avatarImage:'data:image/webp;base64,abc='}]);
assert(list.innerHTML.includes('data:image/webp;base64,abc='));
assert(list.innerHTML.includes('🐱'),'an image keeps the emoji as a fallback');
listeners[0].cb(votes);
assert.equal(profileListeners.length,1,'score updates do not resubscribe to the same profiles');
assert.equal(count.textContent,3);
assert.equal(input.value,'7.3'); assert.deepEqual(entry.scores,{Me:8});
const older = Array.from({length:6}, (_, i) => ({
  nickname:`Reader${i}`, comment:`Review ${i}`, score:8, updatedAt:Date.UTC(2026, 11, 1 + i)
}));
const reviews = [...votes, ...older, {
  id:'reviewer__track-1', nickname:'<Reviewer>', nicknameKey:'reviewer', comment:'<script>Review\nTwo lines</script>',
  score:9, songScore:null, visualScore:8, customScores:{bonus:100},
  commentCreatedAt:Date.UTC(2026, 11, 10), wasRerated:true
}, {id:'duplicate', nickname:'Reviewer', nicknameKey:'reviewer', comment:'Old duplicate', updatedAt:Date.UTC(2026, 11, 11)}];
assert.equal(commentList.innerHTML,'', 'collapsed comments do not render review bodies');
assert.equal(topListeners.length,0);
assert.equal(commentListeners.length,0);
assert.equal(commentFields['[data-comment-count]'].textContent,'');
comments.open = true;
comments.events.toggle();
assert.equal(commentListeners.length,1);
assert.equal(commentListeners[0].id,'track-1');
commentListeners[0].cb(reviews);
assert.equal(commentFields['[data-comment-count]'].textContent,' · 7');
assert.equal((commentList.innerHTML.match(/<article/g) || []).length,5);
assert(commentList.innerHTML.indexOf('&lt;Reviewer>') < commentList.innerHTML.indexOf('Reader5'));
assert(!commentList.innerHTML.includes('Old duplicate'));
assert(commentList.innerHTML.includes('&lt;script>Review\nTwo lines'));
assert(!commentList.innerHTML.includes('<script>'));
assert(!commentList.innerHTML.includes('Guest'));
assert(!commentList.innerHTML.includes('Песня'));
assert(!commentList.innerHTML.includes('bonus'));
assert(commentList.innerHTML.includes('Визуал <strong>8'));
assert(commentList.innerHTML.includes('Переоценено'));
assert(commentList.innerHTML.includes('2026-12-10T00:00:00.000Z'));
assert.equal(topListeners[0].keys.length,5);
topListeners[0].cb([{id:'reviewer',manualCreated:true,OP:['another','track-1']},{id:'reader5',manualCreated:false,OP:['track-1']}]);
assert.equal((commentList.innerHTML.match(/В топ-100/g) || []).length,1);
assert(commentList.innerHTML.includes('№2'));
commentFields['[data-comment-next]'].events.click();
assert.equal((commentList.innerHTML.match(/<article/g) || []).length,2);
assert.equal(commentFields['[data-comment-next]'].disabled,true);
assert(commentList.innerHTML.indexOf('Reader1') < commentList.innerHTML.indexOf('Reader0'));
assert.equal(topListeners[0].stopped,true);
assert.equal(topListeners[1].keys.length,2);
comments.open = false;
comments.events.toggle();
assert.equal(commentListeners[0].stopped,true);
const profilesBeforeSwitch = cancelledProfiles;
id='track-2'; context.startCardRatings({...entry,id},{enabled:false}); assert.equal(cancelled,1); assert.equal(cancelledProfiles,profilesBeforeSwitch+1);
const before=list.innerHTML; profileListeners[0].cb([{id:'other_account',avatar:'🌊'}]); assert.equal(list.innerHTML,before); listeners[0].cb([{nickname:'Stale',score:1}]); assert.equal(list.innerHTML,before);
listeners[1].error(Error('quota')); assert(list.innerHTML.includes('Не удалось загрузить'));
context.stopCardRatings(); hidden=true; const errorText=list.innerHTML; listeners[1].cb([]); assert.equal(list.innerHTML,errorText); assert.equal(cancelled,2);
assert.equal(topListeners[1].stopped,true);

// On a small screen the rating block can stay offscreen for the entire visit.
let observer;
context.IntersectionObserver = class {
  constructor(fn) { this.emit = isIntersecting => fn([{isIntersecting}]); observer = this; }
  observe(element) { assert.equal(element, list); }
  disconnect() { this.stopped = true; }
};
hidden = false; id = 'below';
context.startCardRatings({...entry,id},{enabled:false});
observer.emit(false); assert.equal(listeners.length,2);
const abandoned = observer;
id = 'visible'; context.startCardRatings({...entry,id},{enabled:false});
assert(abandoned.stopped);
abandoned.emit(true); assert.equal(listeners.length,2);
observer.emit(true); observer.emit(true);
assert(observer.stopped); assert.equal(listeners.length,3); assert.equal(listeners[2].id,'visible');
const savedStrip = strip.innerHTML;
let offlineProfiles;
context.dailyProfileFor = key => key === 'me' ? {id:key,avatarImage:'data:image/webp;base64,OWN='} : null;
context.window.OPED_DB.loadVoterProfiles = (keys,cb,options) => {
  offlineProfiles = {keys:Array.from(keys),cb,options};
  return () => {offlineProfiles.stopped=true;};
};
listeners[2].cb(votes.slice(0,2),{cached:true,partial:true});
assert.equal(offlineProfiles.options.cacheOnly, true);
assert.deepEqual(offlineProfiles.keys,['other_account']);
assert(list.innerHTML.includes('data:image/webp;base64,OWN='));
assert(list.innerHTML.includes('🐱'));
offlineProfiles.cb([{id:'other_account',avatarImage:'data:image/webp;base64,CACHED='}]);
assert(list.innerHTML.includes('data:image/webp;base64,CACHED='));
assert.doesNotMatch(list.innerHTML,/Из памяти браузера|возможны пропуски/);
assert.equal(strip.innerHTML,savedStrip,'partial votes must not overwrite aggregate averages');
assert.equal(count.textContent,3,'partial votes must not replace the published count');
context.stopCardRatings(); hidden = true; assert.equal(cancelled,3);
assert(offlineProfiles.stopped);

let storedRow = { score: 8, songScore: 7, comment: 'Public before hiding', updatedAt: 123 };
let denyWrite = false, missingCache = false, directWrites = 0, remoteReads = 0, rejectQueueCleanup = false;
const deleted = Symbol('delete field');
const privateStorage = new Map();
const ratingContext = vm.createContext({
  window: { OPED_DB: { normalizeNickname: value => value.toLowerCase() } },
  myName:'Me', myAvatar:'', currentPersonalUid:()=> 'account-1', requirePersonalUid:()=> 'account-1',
  normalizeOptionalNumber: value => value === undefined || value === null ? null : Number(value),
  normalizeCustomRatingScores:()=> ({}),
  firebaseRatings: [],
  awaitWriteConfirmation: async promise => ({ pending: false, value: await promise }),
  console: { warn() {} },
  valueForUserMap:(values, name)=>values?.[name],
  getExtendedDb: async () => ({
    db:{}, doc:(_db, ...segments)=>segments,
    deleteField:()=>deleted, serverTimestamp:()=>456,
    getDocFromCache: async () => {
      if (missingCache) throw Error('not in cache');
      return {data:()=>storedRow};
    },
    runTransaction:async () => {
      remoteReads++;
      throw Object.assign(Error('Quota exceeded'), { code:'resource-exhausted' });
    },
    async setDoc(ref, payload, options) {
      assert.deepEqual(ref, ['ratings','me__track-1']);
      assert.equal(options.merge,true);
      if (denyWrite) throw Object.assign(Error('Quota exceeded'), {code:'resource-exhausted'});
      assert(!Object.values(payload).includes('My private note'));
      directWrites++;
      for (const [field, value] of Object.entries(payload)) {
        if (value === deleted) delete storedRow[field];
        else storedRow[field] = value;
      }
    }
  }),
  localStorage: {
    getItem:key=>privateStorage.get(key) ?? null,
    setItem:(key, value)=>privateStorage.set(key, value),
    removeItem:key=>privateStorage.delete(key)
  },
  removeRateLaterEntry:async()=>{if (rejectQueueCleanup) throw Error('queue update denied');},
  touchEntryCache(){},markRatingDataChanged(){}
});
vm.runInContext(app.slice(app.indexOf('    async function saveRatingExtras('),app.indexOf('    async function deleteCurrentRating(')),ratingContext);
vm.runInContext(app.slice(app.indexOf('    function ratingCommentFor('),app.indexOf('    function ratingCommentFields(')),ratingContext);
(async () => {
  const ratedEntry = {id:'track-1',comments:{Me:'Public before hiding'}};
  const privateDraft = {score:9,songScore:7,comment:'My private note',privateComment:true};
  denyWrite = true;
  await assert.rejects(() => ratingContext.persistCompleteRating(ratedEntry, privateDraft),
    error => error.code === 'resource-exhausted' && ratingContext.ratingSaveErrorMessage(error).includes('лимит'));
  assert.equal(privateStorage.size,0);
  assert.equal(storedRow.comment,'Public before hiding');
  denyWrite = false;
  await ratingContext.persistCompleteRating(ratedEntry, privateDraft);
  assert(!Object.hasOwn(storedRow,'comment'));
  assert(!Object.hasOwn(ratedEntry.comments,'Me'));
  assert.equal(storedRow.wasRerated,true);
  assert.equal(ratingContext.ratingCommentDraft(ratedEntry).comment,'My private note');
  await ratingContext.persistCompleteRating(ratedEntry,{score:9,songScore:7});
  assert(!Object.hasOwn(storedRow,'comment'));
  assert.equal(ratingContext.ratingCommentDraft(ratedEntry).privateComment,true);
  await ratingContext.persistCompleteRating(ratedEntry,{score:9,songScore:7,comment:'Public review'});
  assert.equal(storedRow.comment,'Public review');
  assert.equal(storedRow.commentCreatedAt,456);
  assert.equal(privateStorage.size,0);
  await ratingContext.persistCompleteRating(ratedEntry,{score:9,songScore:7,comment:'Edited review'});
  assert.equal(storedRow.commentCreatedAt,456);
  storedRow = {};
  missingCache = true;
  rejectQueueCleanup = true;
  const firstRating = {id:'track-1'};
  const since = directWrites;
  await ratingContext.persistCompleteRating(firstRating,{score:7,comment:'First rating'});
  assert.equal(directWrites,since+1);
  assert.equal(remoteReads,0);
  assert.equal(storedRow.score,7);
  assert.equal(storedRow.commentCreatedAt,456);
  assert(!Object.hasOwn(storedRow,'wasRerated'));
  assert.equal(firstRating.scores.Me,7);
  console.log('Passed: card ratings, private comments, and first save without a Firestore read or a cached rating.');
})().catch(error => { console.error(error); process.exitCode = 1; });
