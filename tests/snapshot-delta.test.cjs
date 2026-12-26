const test = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp,cp,readFile,writeFile,rm,mkdir} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {execFileSync} = require('node:child_process');
const response = (data,status=200)=>({ok:status===200,status,json:async()=>data});
const result = (id,fields)=>({document:{name:'docs/'+id,fields}});
const since=Date.now()-86400000;

test('daily snapshot needs three requests on an unchanged day with no list calls',async()=>{
  const {deltaSource}=await import('../scripts/snapshot-delta.mjs');
  const requests=[];
  const delta=deltaSource('test','',data=>data,async(url,options)=>{
    if(!options) { requests.push('removals'); return response({},404); }
    assert.ok(url.includes(':runQuery'));
    const q=JSON.parse(options.body).structuredQuery;
    assert.equal(q.where.fieldFilter.value.timestampValue,new Date(since-120000).toISOString());
    requests.push(q.from[0].collectionId);
    return response([{readTime:new Date().toISOString()}]);
  });
  assert.deepEqual(await delta.catalog({rows:[{id:'a'}],catalogReadStartedAt:since}),[{id:'a'}]);
  assert.equal((await delta.ratings({rows:[],version:1,ratingsReadStartedAt:since})).ids.size,0);
  assert.deepEqual(requests,['openings','removals','ratings']);
});

test('changed votes are deduplicated and queried in batches of 30 with public fields only',async()=>{
  const {deltaSource}=await import('../scripts/snapshot-delta.mjs');
  const sizes=[];
  const delta=deltaSource('test','',data=>data,async(url,options)=>{
    const q=JSON.parse(options.body).structuredQuery;
    const f=q.where.fieldFilter;
    if(f.op==='GREATER_THAN_OR_EQUAL') {
      assert.deepEqual(q.select.fields,[{fieldPath:'openingId'}]);
      return response(Array.from({length:40},(_,i)=>result(i,{openingId:'id'+i%31})));
    }
    assert.equal(f.op,'IN');
    assert.doesNotMatch(JSON.stringify(q.select),/comment|personalScore/);
    const ids=f.value.arrayValue.values.map(v=>v.stringValue);
    sizes.push(ids.length);
    return response(ids.map(openingId=>result(openingId,{openingId,score:8})));
  });
  const resultRows=await delta.ratings({version:1,rows:[],generatedAt:since});
  assert.equal(resultRows.ratings.length,31);
  assert.deepEqual(sizes,[30,1]);
});

test('failed or incomplete Firestore answers never become a valid daily baseline',async()=>{
  const {deltaSource}=await import('../scripts/snapshot-delta.mjs');
  for(const res of [response({},429),response([{error:{code:429}}]),response([])]) {
    const delta=deltaSource('test','',v=>v,async()=>res);
    await assert.rejects(delta.catalog({rows:[{id:'a'}],generatedAt:since}),/failed|Incomplete/);
  }
});

test('both scheduled steps preserve unaffected rows and handle updates, deletions and monthly fallback', async t=>{
  const {previousSnapshot}=await import('../scripts/snapshot-delta.mjs');
  const dir=await mkdtemp(join(tmpdir(),'aboba-snapshot-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,'scripts'));
  for(const path of ['scripts/build-catalog-snapshot.mjs','scripts/snapshot-delta.mjs','scripts/catalog-preview.mjs','weekly-quiz.js','package.json'])
    await cp(path,join(dir,path));
  const save=(path,data)=>writeFile(join(dir,path),JSON.stringify(data));
  await save('anime-ids.json',{});
  const catalog='catalog.snapshot.json', scores='rating-aggregates.snapshot.json';
  await save(catalog,{generatedAt:since,rows:[{id:'a'},{id:'delete'},{id:'keep'}]});
  const row=id=>[id,1,7,...Array(10).fill(0)];
  await save(scores,{version:1,generatedAt:since,rows:['a','cleared','keep'].map(row)});
  await writeFile(join(dir,'mock.mjs'),`
    const doc=(id,fields)=>({document:{name:'docs/'+id,fields}});
    const id=stringValue=>({stringValue});
    globalThis.fetch=async (url,options)=>{
      if(!options&&url.includes('catalogRemovals'))return Response.json({fields:{ids:{arrayValue:{values:[id('delete')]}}}});
      if(!url.includes(':runQuery'))throw Error('full scan');
      const q=JSON.parse(options.body).structuredQuery;
      if(q.from[0].collectionId==='openings')return Response.json([doc('a',{title:id('new')}),doc('b',{title:id('another')})]);
      if(q.where.fieldFilter.op==='IN')return Response.json([doc('1',{openingId:id('a'),nickname:id('private'),score:{integerValue:'9'}}),
        doc('2',{openingId:id('cleared')})]);
      return Response.json([doc('1',{openingId:id('a')}),doc('2',{openingId:id('cleared')})]);
    };`);
  for(const flag of ['0','1'])execFileSync(process.execPath,['--import','./mock.mjs','scripts/build-catalog-snapshot.mjs'],
    {cwd:dir,env:{...process.env,GITHUB_EVENT_NAME:'schedule',AGGREGATES_ONLY:flag,REBUILD_AGGREGATES_FROM_RATINGS:flag}});
  const tracks=JSON.parse(await readFile(join(dir,catalog),'utf8'));
  const averages=JSON.parse(await readFile(join(dir,scores),'utf8'));
  assert.deepEqual(tracks.rows,[{id:'a',title:'new'},{id:'b',title:'another'},{id:'keep'}]);
  assert.equal(averages.rows.find(r=>r[0]==='a')[2],9);
  assert.equal(averages.rows.find(r=>r[0]==='cleared')?.[1]||0,0);
  assert.deepEqual(averages.rows.find(r=>r[0]==='keep'),row('keep'));
  assert.doesNotMatch(JSON.stringify(averages),/private/);
  assert.equal(averages.lastFullRead,since);
  assert.equal(await previousSnapshot(join(dir,scores),since+31*86400000,30),null);
});
