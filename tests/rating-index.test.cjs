const test = require('node:test');
const assert = require('node:assert/strict');
const tick = () => new Promise(resolve => setImmediate(resolve));
const source = {id:'private-id',ownerUid:'private-owner',nickname:'Tester',nicknameKey:'tester',openingId:'song',
  personalScore:1,comment:'private-text',score:8,songScore:'8.5',visualScore:null};
const now = Date.now();
function setup({admin=false, shared, local, error}={}) {
  const calls = {reads:[],writes:[],received:[],errors:[],local:[]};
  const api = {
    db:{}, doc:(db, ...path)=>path.join('/'), collection:(db,name)=>name, query:(...args)=>args,
    where:(...args)=>args, Timestamp:{fromMillis:ms=>ms}, isAdmin:()=>admin,
    getDocFromServer: async ref=>{ calls.reads.push(ref); if(error) throw error; return {data:()=>shared}; },
    setDoc:async (...args)=>calls.writes.push(args),
    store:{publicScores:async data=>{ if(data) calls.local.push(data); return local; }},
    onSnapshot:(target,options,receive)=>{
      calls.reads.push(target);
      calls.emit=(rows,metadata={})=>receive({metadata,docChanges:()=>[{}],docs:rows.map(data=>({id:data.id,data:()=>data}))});
      return ()=>calls.stopped=true;
    }
  };
  return {calls, args:[api,rows=>calls.received.push(rows),e=>calls.errors.push(e)]};
}

test('score index only serializes public votes and stays within the guard at catalog scale', async()=>{
  const {packScores,unpackScores} = await import('../rating-index.js');
  const data = packScores([source,{...source,score:null,songScore:null,openingId:'empty'}], now,now);
  assert.doesNotMatch(data.payload,/private|personalScore|ownerUid|comment/);
  assert.deepEqual([...unpackScores(data).values()],[{
    id:'tester__song',openingId:'song',nickname:'Tester',nicknameKey:'tester',score:8,songScore:8.5,visualScore:null
  }]);
  assert.equal(unpackScores({...data,payload:'x'}),null);
  const rows = Array.from({length:10174},(_,i)=>({...source,openingId:String(i).padStart(20,'x')}));
  const full = packScores(rows, now,now);
  assert.ok(Buffer.byteLength(full.payload)<950000);
  assert.equal(unpackScores(full).size,rows.length);
});

test('server baseline reads only updates, applies cleared votes, stops cleanly, never writes as guest',async()=>{
  const {packScores,watchPublicScores} = await import('../rating-index.js?warm');
  const since=now-3600000;
  const env = setup({shared:packScores([source],since,since)});
  const stop = watchPublicScores(...env.args);
  await tick();
  const c=env.calls;
  assert.deepEqual(c.reads,['meta/publicScoresV1',['ratings',['updatedAt','>=',since-120000]]]);
  assert.equal(c.received.at(-1)[0].score,8);
  c.emit([],{fromCache:true});assert.equal(c.received.length,1);
  c.emit([{...source,score:null,songScore:null},{...source,openingId:'added',score:10,updatedAt:{toMillis:()=>now}}]);
  assert.deepEqual(c.received.at(-1).map(row=>row.openingId),['added']);
  assert.equal(c.local[0].since,now); assert.equal(c.writes.length,0);
  stop(); assert(c.stopped); c.emit([]); assert.equal(c.received.length,2);
});

test('admin bootstraps once from server rows only, ignores local data and pending writes', async()=>{
  const {packScores,watchPublicScores} = await import('../rating-index.js?admin');
  const env=setup({admin:true,local:packScores([{...source,nickname:'injected'}],now,now)});
  const stop=watchPublicScores(...env.args);
  await tick();
  const c=env.calls;
  assert.deepEqual(c.reads,['meta/publicScoresV1','ratings']);
  c.emit([source],{hasPendingWrites:true});assert.equal(c.writes.length,0);
  c.emit([source]); c.emit([{...source,score:7}]);
  assert.equal(c.writes.length,1); assert.equal(c.writes[0][0],'meta/publicScoresV1');
  assert.doesNotMatch(c.writes[0][1].payload,/private|injected/);
  assert.equal(c.errors.length,0);
  stop();
});

test('quota exhaustion uses the device copy without a second Firestore request',async()=>{
  const {packScores,watchPublicScores} = await import('../rating-index.js?quota');
  const env=setup({error:Error('429'),local:packScores([source],now,now)});
  watchPublicScores(...env.args);
  await tick();
  assert.equal(env.calls.reads.length,1); assert.equal(env.calls.received[0][0].score,8);
  assert.equal(env.calls.errors.length,0);
  const empty=setup({error:Error('429')});watchPublicScores(...empty.args);await tick();
  assert.equal(empty.calls.reads.length,1);assert.equal(empty.calls.errors.length,1);
});
