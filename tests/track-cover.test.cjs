const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(user = 'admin') {
  const writes = [], journal = [];
  const row = {image:'old.jpg',title:'Track',link:'video.webm',coverPositionY:64};
  const source = fs.readFileSync('firebase-app.js','utf8');
  const context = {
    requirePersonalUid:()=>user, adminUids:['admin'], auth:{currentUser:{}},
    db:{}, doc:(_,collection,id)=>collection+'/'+id, serverTimestamp:()=>42,
    runTransaction:(_,save)=>save({
      get:async()=>({exists:()=>true,data:()=>row}),
      update:(ref,patch)=>writes.push({ref,patch})
    }),
    appendCatalogJournal:(...args)=>journal.push(args)
  };
  vm.runInNewContext(source.slice(source.indexOf('    async function updateOpeningCover('),
    source.indexOf('    async function updateOpeningFallbackImage(')),context);
  return {save:context.updateOpeningCover,writes,journal};
}

test('Cover save writes a WebP path with a fallback and leaves track details intact', async()=>{
  const {save,writes,journal} = fixture();
  await save('a','old.jpg','images/cover-ed-123.webp');
  const {ref,patch} = writes[0];
  assert.equal(ref,'openings/a');
  assert.equal(patch.image,'images/cover-ed-123.webp');
  assert.equal(patch.fallbackImage,'old.jpg');
  assert.equal(patch.coverPositionY,50);
  assert.equal(patch.uncertainImage,false);
  assert.ok(!('title' in patch || 'link' in patch));
  assert.equal(journal.length,1);
  assert.equal(journal[0][3].image,patch.image);
});

test('Failed, conflicting and unauthorised cover updates leave the document untouched', async()=>{
  for (const [user,old,path] of [['admin','stale.jpg','images/a.webp'],['user','old.jpg','images/a.webp'],
    ['admin','old.jpg','images/a.png'],['admin','old.jpg','images/../a.webp']]){
    const {save,writes,journal}=fixture(user);
    await assert.rejects(save('a',old,path));
    assert.equal(writes.length+journal.length,0);
  }
});
