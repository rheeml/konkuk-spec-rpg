// Independent 2nd-round regressions, all local, using simulated input events.
// Run: node check2.cjs [absolute path to Kujunhi.html]
// Set KU_FLOW to use a different local flow.cjs implementation of the DOM fixture.
const assert=require('node:assert/strict');
const test=require('node:test');
const simulate=require(process.env.KU_FLOW||'./flow.cjs');
const key='kujunhi_lab_1222_v3';
const text={job:'백엔드 개발',source:'비교표 작성',title:'개인프로젝트',draft:'비교표를 작성했습니다.',edit:'제가 비교표를 작성했습니다.',reason:'실제 담당 업무 대조'};
function add({$},overrides={}){
  const fields={expCategory:'프로젝트',expTitle:text.title,expRole:'비교 담당',expResult:text.source,...overrides};
  for(const [k,v] of Object.entries(fields))$(k).value=v;
  $('btnAddExp').click();
}
function job({$},str){$('jobPostingInput').value=str;$('jobPostingInput').dispatch('input')}
function paste({$},d){$('jsonPasteInput').value=JSON.stringify(d);$('btnApplyJson').click();return $('playbookError').classList.contains('hidden')}
function record({$},draft=text.edit,reason=text.reason){
  const issue={textContent:''};
  const box={querySelector:q=>({'[data-why]':{value:reason},'[data-rewrite]':{value:draft},'[data-agree]':{checked:true},'[data-issue]':issue})[q]};
  const edit={dataset:{check:'0'},closest:s=>s==='[data-check]'?edit:s==='.kEdit'?box:null};
  $('playbookResultWrap').dispatch('click',edit);
  return issue.textContent;
}
function addQuest({$}){
  const b={dataset:{gapIdx:'0'},closest:s=>s==='.btn-add-ai-quest'?b:null};
  $('playbookResultWrap').dispatch('click',b);
}
function checkHistory(v){
  const {app,$}=v;
  app.switchTab('viewPlaybook');
  assert.equal(app.s.reviews.length,1);
  const row=app.s.reviews[0];assert.equal(row.job,text.job);assert.equal(row.draft,text.edit);
  assert.equal(row.before,text.draft);assert.equal(row.reason,text.reason);assert(row.evidence.includes(text.title));
  const history=$('myRevisions');assert(!history.hidden);
  for (const t of ['EXP-01',...Object.values(text)])assert(history.innerHTML.includes(t),t);
  assert.equal(v.requests.length,0);
}
function setup(){
  const v=simulate(),{app,ctx,$}=v;
  $('profileDialog').close();
  Object.assign(app.s.profile,{department:'사회환경공학부',age:22,entryYear:'2023',grade:'3학년 1학기'});
  add(v);job(v,text.job+'\n');
  const d={requestId:ctx.KUProof.request(app.s),fitAnalysis:{},storylines:[{headline:'프로젝트',draft:text.draft,citedIds:['EXP-01']}],gapStrategies:[{targetStat:'수치',actionTitle:'보고서 작성',detail:'시험값과 비교'}]};
  v.d=d;
  assert(paste(v,d));assert.equal(record(v),'');checkHistory(v);
  return v;
}
test('게스트 보관함에 최초 문장·수정본·이유·근거가 함께 남고 재접속 후 다시 표시',()=>{
  const v=setup();checkHistory(simulate(v.mem))
});
test('모드 B의 보완 과제를 추가한 후에도 수정 이력은 유지하며 이전 응답은 재사용 불가',()=>{
  const v=setup();addQuest(v);
  assert.equal(v.app.s.aiQuests.length,1);assert(!v.app.s.lastPlaybook);
  checkHistory(v);checkHistory(simulate(v.mem));
  assert(!paste(v,v.d));checkHistory(v);
});
test('같은 JSON을 재적용해도 수정 이력은 한 건이고 검토본이 그대로 표시',()=>{
  const v=setup();assert(paste(v,v.d));
  assert.equal(v.app.s.proof.edits[0].draft,text.edit);checkHistory(v);checkHistory(simulate(v.mem));
});
test('다른 공고 선택과 예시 체험 · 복귀 시 개인 보관함은 격리되고 원래 자료 보존',()=>{
  const v=setup();job(v,'다른 공고');const prev=v.mem.get(key);
  assert(!paste(v,v.d));checkHistory(v);
  v.$('walkFromHome').click();assert(v.$('myRevisions').hidden);assert(!v.$('myRevisions').innerHTML.includes(text.reason));
  assert.equal(record(v,'모의 첨두유량이 24% 낮았습니다.','가상 실습 근거 확인'),'');
  assert.equal(v.mem.get(key),prev);v.$('restoreProfile').click();checkHistory(v);assert.equal(v.mem.get(key),prev);
});
test('저장 실패를 모의한 뒤 이전 보관함을 유지하고 원래 수정본과 사유를 표시',()=>{
  const v=setup();const prev=v.mem.get(key);v.ctx.localStorage.setItem=()=>{throw Error('저장 실패')};
  assert(record(v,'새로운 문장입니다','다른 이유'));checkHistory(v);assert.equal(v.mem.get(key),prev);
});
test('잘못된 요청 번호, 연결된 응답에서 번호 삭제, 보관함 자료형 오류는 백업 교체 전 거절',()=>{
  const v=setup(),prev=v.mem.get(key);let changed=0;
  for(const transform of [s=>s.lastPlaybook.requestId='KU-old',s=>delete s.lastPlaybook.requestId,s=>s.reviews[0].draft=5]){
    const s=JSON.parse(prev);transform(s);
    assert.throws(()=>v.ctx.KUSafe.exchange({version:3,state:s},v.app.s,()=>true,()=>{changed++;return true}));
  }
  assert.equal(changed,0);assert.equal(v.mem.get(key),prev);checkHistory(v);
});
test('정상 버전 3 백업을 다른 메모리 저장소로 이전해도 원문과 수정 이력 보존',()=>{
  const v=setup(),target=simulate(),state=JSON.parse(v.mem.get(key));
  target.ctx.KUSafe.exchange({version:3,state},target.app.s,()=>true,next=>{target.mem.set(key,JSON.stringify(next));return true});
  checkHistory(simulate(target.mem));
});
for(const field of ['jobPostingInput','expTitle','expRole','expResult']){
  test(field+' · 12,000자 정상 왕복, 12,001자 및 49,999자·50,000자 거절 시 원본 보존',()=>{
    const v=setup(),set=n=>field==='jobPostingInput'?job(v,'가'.repeat(n)):add(v,{[field]:'가'.repeat(n)});
    set(12000);
    const stored=v.mem.get(key),state=JSON.parse(stored);
    if(field==='jobPostingInput')assert.equal(state.jobPosting.length,12000);
    else assert.equal(state.experiences[1][{expTitle:'title',expRole:'role',expResult:'result'}[field]].length,12000);
    for(const n of [12001,49999,50000]){set(n);assert.equal(v.mem.get(key),stored);}
    const restored=simulate(v.mem);checkHistory(restored);
    assert.equal(restored.app.s.experiences.length,field==='jobPostingInput'?1:2);
  })
}
test('개인 보관함이 고지한 30건까지 최신순으로 남으며 오래된 두 건만 제외',()=>{
  const v=setup();
  for(let i=0;i<31;i++)assert.equal(record(v,'개별 비교 '+i,'과정 참고 '+i),'');
  const reload=simulate(v.mem),history=reload.app.s.reviews;
  assert.equal(history.length,30);assert.equal(history[0].draft,'개별 비교 30');assert.equal(history.at(-1).draft,'개별 비교 1');
  assert(reload.$('myRevisions').innerHTML.includes('30건'));
});
