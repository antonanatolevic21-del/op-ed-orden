const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('events-app.js','utf8');
function extract(source, name, indent = '    ') {
  const pattern = new RegExp('^' + indent + '(?:async )?function ' + name + '\\(', 'm');
  const start = source.search(pattern);
  assert.ok(start >= 0, name);
  const next = source.slice(start + 1).search(new RegExp('\\n' + indent + '(?:async )?function '));
  return source.slice(start, start + 1 + next);
}
const games = ['guess','bestworst','codenames','blindtier','whoami'];
let role='guest', registered=false;
const ctx = {
  registeredSeasonProfile: () => registered ? { nickname:'Tester' } : null,
  isGuest: () => role === 'guest', isAdmin: () => role === 'admin', hasAccess: () => Boolean(role),
  activeMode:'guess', activeStage:'first', eventDataReady:false, INITIAL_EVENT_ROOM_INVITE:null,
  saveEventUiPreferences(){}, syncEventData(){}, updateAccessUi(){}, updateRoomActivity(){},
  tournamentsMounted:false, personalEventUid:()=>registered ? 'real-uid' : '',
  document:{querySelectorAll:()=>[]}, stageTabs:{classList:{toggle(){}}},
  eventRoomId:()=> 'existing-room', addEventRoomMenuButton(){},
  appEl:{innerHTML:''}
};
vm.createContext(ctx);
vm.runInContext(['canAccessMode','defaultAccessibleMode','render'].map(n=>extract(source,n)).join('\n'),ctx);
let rendered='';
for (const [name,mode] of Object.entries({renderGuessBuilder:'guess',renderBestWorstEvent:'bestworst',renderCodenamesEvent:'codenames',renderBlindTier:'blindtier',renderWhoAmI:'whoami',renderTournamentsEvent:'tournaments',renderGuestStage:'rating',renderEndingYearEvent:'endingrating'})) {
  ctx[name] = () => { rendered=mode; };
}
for (registered of [false,true]) {
  role='guest';
  for(const mode of [...games,'rating','endingrating']) {
    assert.equal(ctx.canAccessMode(mode),true,mode);
    ctx.activeMode=mode; ctx.render(); assert.equal(rendered,mode,'guest route must stay in '+mode);
  }
  assert.equal(ctx.canAccessMode('tournaments'),registered);
  if (registered) { ctx.activeMode='tournaments'; ctx.render(); assert.equal(rendered,'tournaments'); }
  assert.equal(ctx.canAccessMode('predictions'),false,'admin section stays restricted');
}
registered=false; role='user';
for(const game of games) assert.equal(ctx.canAccessMode(game),true);
assert.equal(ctx.canAccessMode('rating'),false,'OP invitation still required');
assert.equal(ctx.canAccessMode('endingrating'),false,'ED invitation still required');
role=''; for(const game of games) assert.equal(ctx.canAccessMode(game),false);
role='admin'; assert.equal(ctx.canAccessMode('predictions'),true);

const lobbies=fs.readFileSync('events-user-lobbies.js','utf8');
const stored=new Map([['event-access-level','guest'],['event-guest-slot','7']]);
const lobbyCtx={ACCESS_KEY:'event-access-level',GUEST_SLOT_KEY:'event-guest-slot',ADMIN_UNLOCKED_KEY:'event-admin-unlocked',
  activeMode:()=> 'codenames',isRegisteredUser:()=>true, window:{},
  localStorage:{getItem:k=>stored.get(k)},setLocalIfChanged:(k,v)=>stored.set(k,v),
  document:{querySelector:()=>null}};
vm.createContext(lobbyCtx);vm.runInContext(extract(lobbies,'restoreNormalUserRole','  '),lobbyCtx);
lobbyCtx.restoreNormalUserRole();
assert.equal(stored.get('event-access-level'),'guest');
assert.equal(stored.get('event-guest-slot'),'7');
stored.set('event-access-level','user');lobbyCtx.window.OC_EVENTS_REGISTERED_SEASON_GUEST={profile:{nickname:'Tester'}};
lobbyCtx.restoreNormalUserRole();assert.equal(stored.get('event-guest-slot'),'7');
lobbyCtx.window.OC_EVENTS_REGISTERED_SEASON_GUEST=null;
lobbyCtx.restoreNormalUserRole('endingrating');assert.equal(stored.get('event-guest-slot'),'7');
console.log('PASS: password/account guests reach every public game and OP/ED, existing invitation/admin checks remain, game navigation preserves guest role and slot');
