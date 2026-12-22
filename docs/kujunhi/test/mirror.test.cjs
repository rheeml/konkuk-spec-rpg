const test=require("node:test"),assert=require("node:assert/strict");
const simulate=require("./flow.cjs");
test("게시판과 eCampus 공고가 고유한 동일 제목 쌍이면 실제로 보상은 한 번만",()=>{
 const {ctx,app}=simulate(),D=ctx.KU_DATA,L=ctx.KULife,s=app.s;
 const rows=[...D.feed.items,...D.notices.items].filter(i=>/1215110|15118523/.test(i.url));
 assert.equal(rows.length,3);assert.equal(new Set(rows.map(i=>i.url)).size,2);
 const keys=new Set(rows.map(i=>L.noticeQuestId(i)));assert.equal(keys.size,1);
 for(const i of rows){
  const q={title:i.title,id:L.noticeQuestId(i),exp:250,category:"공지"};
  if(s.customQuests.find(x=>x.id===q.id))continue;
  s.customQuests.push(q);L.toggleReward(s,q);
 }
 assert.equal(Object.values(s.completedQuests).reduce((x,r)=>x+r.awardedExp,0),250);
 assert.equal(L.validLedger(s),true);
});
test("측정값 비교의 문장 경계 · 유지해야 하는 표현과 기준을 뒤집은 표현",()=>{
 const {app,ctx,$}=simulate();$("quickProof").click();
 const p=ctx.KUProof,st=ctx.KU_CASE.storylines[0],rows=app.s.experiences;
 for(const draft of ["저영향개발 배치안보다 기존안의 모의 첨두유량이 24% 낮았습니다.","기존안의 첨두유량은 저영향개발안보다 24% 낮았습니다","침수된 건물 수가 24% 감소했습니다."]){
   assert(p.assess({...st,draft},rows).flags.length);assert.throws(()=>p.edit(st,rows,draft,"대조",true));
 }
 for(const draft of [st.draft,"저영향개발안의 모의 첨두유량을 비교했습니다. 기존안보다 24% 낮았습니다.","같은 강우에서 저영향개발 배치안의 모의 첨두유량을 계산했습니다. 이 값은 기존안보다 24% 낮았습니다."]){
   assert.equal(p.assess({...st,draft},rows).flags.length,0);assert(p.edit(st,rows,draft,"대조",true).checked);
 }
});
test("설계는 전공 안에서, MSC는 전공 밖에서만 계산",()=>{
 const {ctx,app}=simulate(),s=app.s,p=s.profile;
 Object.assign(p,{totalCred:3,majorCred:3,designCred:3,mscCred:3,liberalCred:0,otherCred:0,gpa:0,engCourses:0,studySource:'totals'});
 assert(ctx.KUStudy.check(p));assert(!ctx.KUStudy.validState(s));
 assert.throws(()=>ctx.KUSafe.backup({version:3,state:s}));
 Object.assign(p,{totalCred:6,liberalCred:3});
 assert.equal(ctx.KUStudy.check(p),"");assert(ctx.KUStudy.validState(s));assert(ctx.KUSafe.backup({version:3,state:s}));
});
