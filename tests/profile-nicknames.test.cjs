const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const firebase=fs.readFileSync('firebase-app.js','utf8');
const requests=[];
const ctx={console:{warn(){}},URL,AbortController,setTimeout,clearTimeout,appCheckInstance:null,
  init:async()=>{},auth:{currentUser:{getIdToken:async()=> 'test-token'}},firebaseConfig:{projectId:'test-project',apiKey:'public-test-key'},
  normalizeNickname:n=>n.toLowerCase(),fetch:async(url,options)=>{
    requests.push({url:new URL(url),options});
    return {ok:true,json:async()=>requests.length===1
      ? {documents:[{fields:{nickname:{stringValue:'Alice'},avatar:{stringValue:'🌸'}}},{fields:{displayName:{stringValue:'Bob'},avatar:{stringValue:'🐱'}}}],nextPageToken:'next'}
      : {documents:[{fields:{nickname:{stringValue:'ALICE'}}},{fields:{name:{stringValue:'Carol'}}}]}};
  }};
vm.createContext(ctx);
vm.runInContext(firebase.slice(firebase.indexOf('    let profileNicknameDirectoryPromise'),firebase.indexOf('    // Only subscribe')).replace('import.meta.url', '"https://example.test/firebase-app.js"'),ctx);
(async()=>{
  const first=ctx.listProfileNicknames();assert.equal(first,ctx.listProfileNicknames(),'concurrent directory loads share one request');
  const names=await first;assert.equal(names.length,3);
  for(const request of requests){
    assert.deepEqual(request.url.searchParams.getAll('mask.fieldPaths'),['nickname','displayName','name','avatar']);
    assert.ok(request.url.pathname.endsWith('/userProfiles'));
    assert.equal(request.url.searchParams.get('key'),'public-test-key');
    assert.equal(request.options.headers.Authorization,undefined,'public names do not depend on an auth token');
  }
  assert.equal(requests[1].url.searchParams.get('pageToken'),'next');
  const directory=await ctx.listProfileDirectory();
  assert.equal(directory.find(profile=>profile.nickname==='ALICE').avatar,'🌸');
  assert.equal(directory.find(profile=>profile.nickname==='Bob').avatar,'🐱');
  await ctx.listProfileNicknames();assert.equal(requests.length,2,'nicknames and emoji share one public directory load');
  let failed=true;
  const retryCtx={...ctx,fetch:async()=>{if(failed) return {ok:false,status:503};return {ok:true,json:async()=>({documents:[]})};}};
  vm.createContext(retryCtx);vm.runInContext(firebase.slice(firebase.indexOf('    let profileNicknameDirectoryPromise'),firebase.indexOf('    // Only subscribe')).replace('import.meta.url', '"https://example.test/firebase-app.js"'),retryCtx);
  await assert.rejects(retryCtx.listProfileNicknames());failed=false;await retryCtx.listProfileNicknames();
  const fallbackCtx={...ctx,auth:{currentUser:null},init:()=>{throw Error('auth must not be used');},fetch:async url=> String(url).includes('profile-nicknames.snapshot')
    ? {ok:true,json:async()=>['Alice','Bob']} : {ok:false,status:503}};
  vm.createContext(fallbackCtx);vm.runInContext(firebase.slice(firebase.indexOf('    let profileNicknameDirectoryPromise'),firebase.indexOf('    // Only subscribe')).replace('import.meta.url', '"https://example.test/firebase-app.js"'),fallbackCtx);
  assert.deepEqual(Array.from(await fallbackCtx.listProfileNicknames()),['Alice','Bob'],'public fallback works even without a restored account');
  const lookup = [];
  const sdkCtx = { ...fallbackCtx,
    db:{}, documentId:()=> '__name__', where:(...args)=>args,
    collection:(_,name)=>name, query:(...args)=>args,
    getDocsFromServer: async target => {
      lookup.push(target);
      return {docs:[{id:'bob',data:()=>({avatar:'🐾'})}]};
    }
  };
  vm.createContext(sdkCtx);
  vm.runInContext(firebase.slice(firebase.indexOf('    let profileNicknameDirectoryPromise'),firebase.indexOf('    // Only subscribe')).replace('import.meta.url', '"https://example.test/firebase-app.js"'),sdkCtx);
  const sdkDirectory=await sdkCtx.listProfileDirectory();
  assert.equal(sdkDirectory.find(profile=>profile.nickname==='Bob').avatar,'🐾');
  assert.equal(sdkDirectory.find(profile=>profile.nickname==='Alice').avatar,'');
  assert.deepEqual(JSON.parse(JSON.stringify(lookup)), [['userProfiles',['__name__','in',['alice','bob']]]]);

  const handlers={};
  const picker={window:{OC_PROFILE_DIRECTORY:[{nickname:'Alice',avatar:'🌸'},{nickname:'Bob',avatar:'🐈'},{nickname:'Carol',avatar:'🌊'}],OC_APP_DATA:{userProfiles:[{nickname:'Alice',avatar:'🙂'}]},addEventListener:(type,fn)=>handlers[type]=fn},
    document:{documentElement:{},addEventListener(){}},requestAnimationFrame(){},MutationObserver:class{observe(){}},localStorage:{getItem:()=>null}};
  vm.createContext(picker);
  const source=fs.readFileSync('registered-users-only.js','utf8').replace('})();',"window.testProfiles = () => [...knownByKey.values()]; })();");
  vm.runInContext(source,picker);
  assert.equal(picker.window.testProfiles().length,3);
  assert.equal(picker.window.testProfiles().find(profile=>profile.nickname==='Alice').avatar,'🙂');
  assert.equal(picker.window.testProfiles().find(profile=>profile.nickname==='Carol').avatar,'🌊');
  handlers['oped:user-profiles-updated']({detail:{rows:[{nickname:'Bob',avatar:'🐱'}]}});
  assert.equal(picker.window.testProfiles().length,3,'selected-profile snapshot cannot erase the nickname directory');
  assert.equal(picker.window.testProfiles().find(profile=>profile.nickname==='Bob').avatar,'🐱');
  assert.equal(picker.window.testProfiles().find(profile=>profile.nickname==='Carol').avatar,'🌊');
  handlers['oped:profile-nicknames-updated']({detail:{names:['Alice','Bob','Carol','Dave']}});
  assert.equal(picker.window.testProfiles().length,4);
  console.log('PASS: server field masks, pagination, shared requests, retry and full nickname list retained across scoped profile updates');
})().catch(error=>{console.error(error);process.exitCode=1;});
