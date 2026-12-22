// Recheck local review findings on the bundled HTML. Virtual DOM only.
// Run node check3.cjs [absolute path to Kujunhi.html]. Set KU_FLOW for a different fixture path.
const test=require('node:test'),assert=require('node:assert/strict');
const simulate=require(process.env.KU_FLOW||'./flow.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
function trial(){
  const v=simulate();v.$('quickProof').click();return v;
}
test('복원 · 같은 요청에서 초안만 교체하거나 인용만 바꾸면 원래 검토 표시를 승계할 수 없음',()=>{
  const {ctx,app}=simulate(),s=app.s,P=ctx.KUProof;
  for(const title of ['비교표','발표 자료'])ctx.KULife.saveRecord(s,{id:'act-'+title,title,kind:'experience',status:'완료',result:'내용 정리'});
  const d={requestId:P.request(s),fitAnalysis:{},storylines:[{citedIds:['EXP-01'],draft:'비교표를 정리했습니다.'}]};
  app.applyProof(d,'modeB');
  s.proof.edits[0]=P.edit(d.storylines[0],s.experiences,'대안을 비교했습니다.','기록 내용 확인',true);
  const base={version:3,state:clone(s)};assert(ctx.KUSafe.backup(clone(base)));
  let changes=0;
  for(const change of [{draft:'다른 문장'}, {citedIds:['EXP-02']}, {citedIds:['EXP-01','EXP-02']}]){
    const v=clone(base);Object.assign(v.state.lastPlaybook.storylines[0],change);
    assert.throws(()=>ctx.KUSafe.exchange(v,s,()=>true,()=>{changes++;return true}));
  }
  assert.equal(changes,0);
});
const invalid=[
  ['전국 경진대회 금상을 받았습니다','금상'],
  ['저영향개발 배치안의 모의 첨두유량이 기존안보다 24% 높았습니다','첨두유량 변화 방향'],
  ['실제 침수 피해를 24% 낮췄습니다','실제 피해와 모의 결과'],
  ['실제 침수 피해가 24% 낮았습니다','실제 피해와 모의 결과'],
  ['연간 유지비가 24% 절감되었습니다','유지비']
];
for(const [draft,cue] of invalid)test('모드 B · '+draft,()=>{
  const {app,ctx,$}=trial(),d=clone(ctx.KU_CASE);d.storylines[0].draft=draft;
  $('jsonPasteInput').value=JSON.stringify(d);$('btnApplyJson').click();
  assert.equal(app.s.lastPlaybookSource,'modeB');
  assert($('playbookResultWrap').innerHTML.includes(cue));
  assert.throws(()=>ctx.KUProof.edit(d.storylines[0],app.s.experiences,draft,'실제 기록 대조',true));
});
test('정상 대조 · 모의 결과와 미조사 한계를 함께 밝히면 보관 가능, 미확인 상태는 유지',()=>{
  const {app,ctx}=trial(),st=ctx.KU_CASE.storylines[0],p=ctx.KUProof;
  const draft='같은 강우 조건에서 첨두유량이 24% 낮았습니다. 실제 침수 피해는 조사하지 않았습니다.';
  const result=p.assess({...st,draft},app.s.experiences);
  assert.equal(result.flags.length,0);assert.equal(result.verified,false);
  assert(p.edit(st,app.s.experiences,draft,'실제 피해와 구분',true).checked);
});
test('두 학기 3학점씩 A+와 B는 전체 계획 평균 3.75로 표시',()=>{
  const {app,ctx,$}=trial(),s=app.s,plan=ctx.KUStudy.plan(s,ctx.Campus.goalKey(s.profile));
  assert.equal(plan.courses[0].term,'3학년 1학기');
  plan.courses.push({title:'다른 과목',term:'3학년 2학기',mark:'B',kind:'major',credits:3,english:false,repeat:false});
  app.switchTab('viewStatus');app.renderAll();
  assert.equal($('statusTermGpa').textContent,'3.75');
  assert.match($('studyContent').innerHTML,simulate.baseline?
    /전체 계획 평균 <b id="predictedTerm">3\.75<\/b>/:
    /<summary>예상 평점 계산식<\/summary><p class="miniCopy">계획 평균 <b id="predictedTerm">3\.75<\/b>/);
  assert.equal(s.profile.totalCred,77);
});
test('전공 0학점일 때 전공평점·전공 영어강의 상충값은 거절, 정상 교양 기록은 유지',()=>{
  const {app,ctx}=simulate(),s=app.s;
  Object.assign(s.profile,{totalCred:3,liberalCred:3,majorCred:0,graded:3,gpa:4.0});
  assert(ctx.KUStudy.validState(s));
  for(const patch of [{majorGpa:4.5},{engCourses:50},{majorGpa:4.5,engCourses:50}]){
    const row=clone(s);Object.assign(row.profile,patch);
    assert.match(ctx.KUStudy.check(row.profile),/전공/);
    assert(!ctx.KUStudy.validState(row));assert.throws(()=>ctx.KUSafe.backup({version:3,state:row}));
  }
});
test('경력 10년 이상은 인턴 완료 후에도 확인 필요와 상한 60점 유지, 우대만 있으면 미적용',()=>{
  const {app,ctx}=trial(),s=app.s,L=ctx.KULife;
  s.profile.internshipDone=true;
  L.saveRecord(s,{id:'intern0',title:'분석 연구',kind:'intern',status:'근무 완료'});
  const r=L.readiness({title:'경력 10년 이상'},s);assert.equal(r.capApplied,60);
  assert(r.penalties.some(p=>p.code==='experience'&&p.label.includes('확인 필요')));
  assert.equal(L.readiness({title:'경력 10년 이상 우대'},s).capApplied,null);
});
