// Re-run the bundled 5th-round exercise in virtual controls, not a real browser.
// Run: node check4.cjs [absolute path to the lab HTML]. Use KU_FLOW for a separate fixture path.
const test=require('node:test'),assert=require('node:assert/strict');
const simulate=require(process.env.KU_FLOW||'./flow.cjs');
const key='kujunhi_lab_1222_v3';
const clone=o=>JSON.parse(JSON.stringify(o));
function openLab(){
  const v=simulate();v.$('quickProof').click();return v;
}
function example({$},kind){
  const b={dataset:{example:kind},closest(s){return s==='[data-example]'?b:null}};
  $('proofTrial').dispatch('click',b);
}
function testClaim(v,draft){
  const {app,ctx,$}=v,d=clone(ctx.KU_CASE),story=d.storylines[0];story.draft=draft;
  $('jsonPasteInput').value=JSON.stringify(d);$('btnApplyJson').click();
  assert.equal(app.s.lastPlaybookSource,'modeB');
  return {ui:$('playbookResultWrap').innerHTML,assessed:ctx.KUProof.assess(story,app.s.experiences),
    store:()=>ctx.KUProof.edit(story,app.s.experiences,draft,'검증용 가상 입력',true)};
}
test('모드 B · 기존 제목과 STAR를 유지하고 피해 건물 수로 바꾼 24%에 경고와 보관 제한',()=>{
  const result=testClaim(openLab(),'침수된 건물 수가 24% 감소했습니다.');
  assert.throws(result.store);
  assert(result.assessed.flags.some(t=>t.includes('측정 대상')));
  assert(result.ui.includes('24%의 측정 대상')&&result.ui.includes('첨두유량 확인'));
});
test('문서 9쪽에 공개한 검사 한계 · 같은 측정 대상의 지역 범위를 시 전체로 넓힌 경우',()=>{
  const result=testClaim(openLab(),'우리 시 전체 모의 첨두유량은 기존안보다 24% 낮았습니다.');
  assert.equal(result.assessed.verified,false);
  // Describes an observed limitation. If detection improves, update this slide before submitting.
  assert.equal(result.assessed.flags.length,0);
  assert(result.ui.includes(simulate.baseline?'직접 확인하세요':
    '<p class="kCaution">경험 번호가 일치해요. 역할과 수치의 의미는 직접 확인해 주세요.</p>'));
  assert(result.store().checked);
});
test('문서 4~6쪽 · 평점 분모, 계획과 설계, 학점과 게임 보상, 취업 준비도',()=>{
  const {app,ctx}=openLab(),s=app.s,m=app.computeMetrics(s),p=s.profile;
  const plan=clone(ctx.KUStudy.plan(s,ctx.Campus.goalKey(p))),estimate=(x=p)=>ctx.KULife.semester(x,m.rule,plan);
  assert.equal(estimate().nextGpa,276/73);assert.equal(estimate().deficits.design,10);
  plan.courses[0].kind='design';assert.equal(estimate().deficits.design,7);assert.equal(estimate().after.total,80);
  assert.equal(estimate({...p,graded:null}).prior,77);assert.equal(estimate({...p,graded:null}).nextGpa,302.25/80);
  plan.courses[0].mark='';assert.equal(estimate().nextGpa,null);
  assert.equal(m.totalExp,3438);assert.equal(m.level,9);assert.equal(m.balanceMult,1);
  const scores=ctx.KULife.readiness(s.jobTarget,s);
  assert.equal(scores.total,59);assert.deepEqual(clone(scores.parts.map(r=>r[1])),[18,13,13,15]);
  assert.equal(scores.exact[0].word,'SWMM');assert.equal(scores.near[0].word,'침수');
});
test('문서 9·10·14쪽 · 미등록 → 변조 → 수정·이유 보관 → 새 과제 전환',()=>{
  const v=openLab(),{app,$}=v;example(v,'missing');
  const pane=$('playbookResultWrap');assert(pane.innerHTML.includes('EXP-99')&&!pane.innerHTML.includes('검토용 초안'));
  example(v,'claim');assert(pane.innerHTML.includes('42%')&&pane.innerHTML.includes('원기록에서 찾지 못한 표현'));
  const words='저는 일감호 유역의 두 배치안을 SWMM으로 해석하고 비교표를 작성했습니다. 같은 강우에서 저영향개발 배치안의 모의 첨두유량이 기존안보다 24% 낮았습니다. 실제 피해는 조사하지 않았습니다.';
  const why='기록에 없는 팀장 직책을 빼고, 제가 담당한 해석과 표 작성을 적었습니다. 모의 결과를 실제 피해에 적용할 수 없어서 비교 대상과 강우 조건을 남겼습니다.';
  const controls={'[data-rewrite]':{value:words},'[data-why]':{value:why},'[data-agree]':{checked:true},'[data-issue]':{textContent:''}};
  const form={querySelector:k=>controls[k]}, b={dataset:{check:'0'},closest:s=>s==='[data-check]'?b:s==='.kEdit'?form:null};
  pane.dispatch('click',b);assert.equal(controls['[data-issue]'].textContent,'');
  assert($('myRevisions').innerHTML.includes(words)&&$('myRevisions').innerHTML.includes(why));
  const button={dataset:{gapIdx:'0'},closest:s=>s==='.btn-add-ai-quest'?button:null};
  pane.dispatch('click',button);
  assert.equal(app.s.aiQuests.length,1);assert.equal(app.s.experiences.length,5);
  assert(!app.s.lastPlaybook);assert($('myRevisions').innerHTML.includes(words));
});
// Extend the virtual DOM locally so the real bundled exercise, including drawTrial, owns its state.
function practice(){
  const v=simulate(),{app,$,mem}=v;
  Object.assign(app.s.profile,{department:'경영학과',age:22,entryYear:'2023',grade:'3학년 1학기'});
  app.saveState();const before=mem.get(key);
  const el=$('practiceTransfer');let html='',fields={},radios=[],selected='';
  Object.defineProperty(el,'innerHTML',{get(){return html},set(markup){
    html=markup;fields={};radios=[];selected='';
    for(const [tag,id] of markup.matchAll(/<[^>]*\bdata-([a-z]+)[^>]*>/g)){
      fields[id]={value:'',textContent:'',hidden:tag.includes('hidden'),focus(){selected=id},select(){selected='sheet-all'}};
    }
    for(const [,name,value] of markup.matchAll(/name="(transfer-\d+-[01])" value="(\d+)"/g))radios.push({name,value,checked:false,focus(){selected=name}});
  }});
  el.querySelector=q=>q.startsWith('input')?radios.find(r=>q.includes('"'+r.name+'"')&&(!q.endsWith(':checked')||r.checked)):fields[q.slice(6,-1)];
  el.querySelectorAll=()=>radios;
  $('profileDialog').close();$('walkFromHome').click();
  function attempt(a,b,tag){
    assert.equal(radios.length,6);radios[a].checked=radios[3+b].checked=true;
    fields.words.value='모의 답변 '+tag;fields.why.value='근거 '+tag;fields.done.onclick();
    assert.equal(fields.report.hidden,false);assert.equal(fields.task.hidden,true);
    assert(fields.sheet.value.includes('모의 답변 '+tag)&&fields.sheet.value.includes('근거 '+tag));
    assert.equal(mem.get(key),before);assert.equal(v.requests.length,0);
    return fields.sheet.value;
  }
  return {v,el,attempt,get f(){return fields},get focus(){return selected},before};
}
test('문서 13쪽 · 내장 경영학과 선택형 9개 조합을 임의 서술과 함께 제출하고 점수와 피드백 대조',()=>{
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){
    const p=practice(),log=p.attempt(a,b,'임의 서술');
    assert.equal(p.f.total.textContent,'첫 시도 · 선택 문항 '+(Number(a===1)+Number(b===2))+' / 2');
    assert(log.includes('1,000명')&&log.includes('A안 40명')&&log.includes('B안 50명'));
    assert(p.f.a.textContent.includes(a===1?'정답':'다시 확인'));
    assert(p.f.b.textContent.includes(b===2?'정답':'다시 확인'));
    p.f.select.onclick();assert.equal(p.focus,'sheet-all');
  }
});
test('문서 12~13쪽 · 공란 거절, 첫·최근 시도만 보존, 개인 상태 및 새 체험 격리',()=>{
  const p=practice(),{app,$,mem}=p.v;
  p.f.done.onclick();assert(p.focus.endsWith('-0'));
  p.attempt(0,0,'처음');p.f.retry.onclick();p.attempt(1,0,'중간');p.f.retry.onclick();
  const latest=p.attempt(1,2,'마지막');assert(latest.includes('처음')&&latest.includes('마지막')&&!latest.includes('중간'));
  app.switchTab('viewStatus');app.switchTab('viewPlaybook');assert.equal(p.f.sheet.value,latest);
  assert(!JSON.stringify(app.s).includes('모의 답변'));assert(!app.buildPlaybookPrompt(app.computeMetrics(app.s)).includes('모의 답변'));
  const fresh=simulate(mem);assert(fresh.$('practiceTransfer').hidden);assert(!JSON.stringify(fresh.app.s).includes('모의 답변'));
  $('restoreProfile').click();assert(p.el.hidden&&!p.el.innerHTML);assert.equal(mem.get(key),p.before);
  $('walkFromHome').click();assert.equal(p.f.sheet.value,'');assert(p.f.report.hidden);
  assert(!p.attempt(1,2,'새 체험').includes('마지막'));assert.equal(mem.get(key),p.before);
});
test('6차 · 같은 강우에서 기존안과 배치안의 비교 기준을 뒤집으면 경고하고 보관 거절',()=>{
  const r=testClaim(openLab(),'기존안의 모의 첨두유량은 저영향개발 배치안보다 24% 낮았습니다.');
  assert(r.ui.includes('기존안과 배치안의 비교 순서'));
  assert.throws(r.store);
});
test('6차 · 동일 입력란의 앞 문장에 측정 대상이 있는 자연스러운 연속 문장 허용',()=>{
  const r=testClaim(openLab(),'두 배치안의 모의 첨두유량을 비교했습니다. 기존안보다 24% 낮았습니다.');
  assert.equal(r.assessed.flags.length,0);assert(r.store().checked);
});
test('6차 · 다른 STAR 칸의 첨두유량 문구를 피해 건물 수의 근거로 쓰지 않음',()=>{
  const {app,ctx,$}=openLab(),d=clone(ctx.KU_CASE),st=d.storylines[0];
  st.star.A='두 안의 첨두유량을 대조했습니다';st.star.R='침수된 건물 수가 24% 감소했습니다.';
  $('jsonPasteInput').value=JSON.stringify(d);$('btnApplyJson').click();
  assert.equal(app.s.lastPlaybookSource,'modeB');
  assert($('playbookResultWrap').innerHTML.includes('24%의 측정 대상'));
});
test('6차 · 내장 저장본 집계와 학번·학과의 직접 일치 개수',()=>{
  const {ctx}=openLab(),d=ctx.KU_DATA,majors=new Set(Object.keys(d.majors));
  assert.equal(majors.size,65);assert.equal(new Set(Object.values(d.majors).map(x=>x.college)).size,13);
  const all=Object.values(d.bulletins).flatMap(x=>Object.keys(x.majors));
  assert.equal(all.length,481);assert.equal(all.filter(x=>majors.has(x)).length,438);
  const rows=d.notices.items;
  assert.equal(new Set(rows.map(x=>x.source)).size,9);assert.equal(rows.length,90);
  assert.deepEqual([1,2,3].map(k=>rows.filter(x=>x.summary_lines.length===k).length),[9,15,66]);
  assert.equal(rows.filter(x=>x.source==='field:notice').length,10);
  assert.match(d.notices.updatedAt,/2026-12-22T14:14/);
});
