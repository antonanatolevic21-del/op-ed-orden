const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync('home-read.js','utf8');
function client(fetch) {
  const ctx = { URL, fetch, AbortController, setTimeout, clearTimeout };
  vm.runInNewContext(source.replace(/const origin = '[^']*'/,"const origin = 'https://mirror.test'"),ctx);
  return ctx.AbobaHome;
}
test('only allow public endpoints, never transmit credentials, bypass edited votes',async()=>{
  let count=0;
  const c=client(async(url,opts)=>{
    count++;
    assert.equal(url,'https://mirror.test/v1/votes/x');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'error');
    return Response.json({version:1,openingId:'x',rows:[]});
  });
  assert.equal((await c.votes('x')).length,0);
  c.invalidate('x');
  assert.equal(await c.votes('x'),null);
  assert.equal(await c.votes('../x'),null);
  assert.equal(await c.snapshot('./private'),null);
  assert.equal(count,1);
});
test('offline or corrupt mirror falls back with cooldown',async()=>{
  for(const answer of [()=>Promise.reject(Error()),()=>Response.json({rows:[]})]){
    let count=0;
    const c=client(()=>{count++;return answer()});
    assert.equal(await c.snapshot('./catalog.snapshot.json'),null);
    assert.equal(await c.votes('x'),null);
    assert.equal(count,1);
  }
});
test('local cancellation does not disable mirror',async()=>{
  const c=client(()=>Response.json({version:1,openingId:'x',rows:[]}));
  assert.equal(await c.votes('x',AbortSignal.abort()),null);
  assert.equal((await c.votes('x')).length,0);
});
