const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('index-app.js', 'utf8');

test('Half scores stay between the two adjacent integer tiers for OP and ED', () => {
  const context = {
    isPersonalScale: () => false,
    scoreFor: row => row.score,
    normalizePublicScore: Number
  };
  vm.runInNewContext(source.slice(source.indexOf('    function tierScoreForEntry'),source.indexOf('    function tierRowForEntry')),context);
  for (const type of ['OP','ED']) {
    const priority = (score,row) => context.tierItemPriority({type,score}, 'user', row);
    for(let i=1;i<10;i++){
      assert.deepEqual([...context.allowedTierRowsForScore(i+.5)],[i,i+1]);
      assert.equal(context.baseTierRowForScore(i+.5),i);
      assert.ok(priority(i+.5,i)<priority(i,i));
      assert.ok(priority(i+.5,i+1)>priority(i+1,i+1));
    }
  }
});

test('Guest profile stays unselected after directory refresh and allows explicit selection', () => {
  const context = {
    profileUserSelect:{value:'',dataset:{},getAttribute:()=>'',setAttribute(){}},
    profilePanel:{classList:{toggle(_,value){context.empty=value}}},
    $:()=>null, escapeHtml:String,avatarFor:()=>'',profileUsersCache:{},allVoterNames:()=>['A','B'],
    accessLevel:'',myName:'',dataVersion:1,avatarsVersion:1,manualRanksVersion:1
  };
  vm.runInNewContext(source.slice(source.indexOf('    function populateProfileUsers'),source.indexOf('    function titleMatchesAnySearch')),context);
  context.populateProfileUsers();
  assert.equal(context.empty,true);
  assert.equal(context.profileUserSelect.value,'');
  context.profileUserSelect.value='B';
  context.populateProfileUsers();
  assert.equal(context.empty,false);
  assert.equal(context.profileUserSelect.value,'B');
});
