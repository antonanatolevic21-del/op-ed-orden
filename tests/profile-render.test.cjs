const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const source=fs.readFileSync('index-app.js','utf8');
const calls=[];
const ctx={profilePanel:{dataset:{profileView:'overview'}},profileUserSelect:{value:'Alice'},profileDeleteBtn:null,registerNameInput:null,
 myName:'Alice',entries:[],ratingScale:'int',dataVersion:1,manualRanksVersion:1,firebaseRatingsScope:'all',remoteDataState:{ratings:{ready:true},openings:{ready:true}},
 renderProfileResume(){},renderProfileAppearance(){},dailyProfileFor(){},currentPersonalUid(){return '';},
 populateProfileUsers(){},ratedListFor:()=>[],applyFilters:rows=>rows,applyFiltersIgnoringType:rows=>rows,
 computeProfileStats:()=>{calls.push('compute');return {};},renderProfileStats:()=>calls.push('statistics'),renderProfileOverview:()=>calls.push('overview'),
 populateArScoreOptions:()=>calls.push('score-options'),renderAllRatings:()=>calls.push('ratings'),renderProfileRerate:()=>calls.push('rerate'),renderDailyProfilePanel:()=>calls.push('daily')};
vm.createContext(ctx);
vm.runInContext(source.slice(source.indexOf("    let profileOverviewRenderKey = '';"),source.indexOf('    function setTopMode(')),ctx);
ctx.renderProfile();assert.deepEqual(calls,['overview']);
ctx.renderProfile();assert.equal(calls.length,1,'unchanged overview is reused');
ctx.dataVersion++;ctx.renderProfile();assert.equal(calls.length,2,'new ratings invalidate overview');
ctx.manualRanksVersion++;ctx.renderProfile();assert.equal(calls.length,3,'manual top updates refresh favorites');
for(const [view,expected] of [['statistics',['compute','statistics']],['ratings',['score-options','ratings']],['rerate',['rerate']],['daily',['daily']],['events',[]],['comparison',[]]]) {
 calls.length=0;ctx.profilePanel.dataset.profileView=view;ctx.renderProfile();assert.deepEqual(calls,expected,view+' renders only its visible content');
}
console.log('PASS: overview cache invalidation and independent ratings/rerate/daily/events/comparison rendering');
