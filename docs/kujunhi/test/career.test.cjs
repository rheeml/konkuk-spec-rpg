// node --test docs/edition/career.test.cjs
// Run after building docs/Kujunhi.html. Only the embedded catalog, scoring,
// and local quest handlers run here. No browser or external service is used.
"use strict";
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const test=require("node:test"), assert=require("node:assert/strict");
const read=name=>fs.readFileSync(name,"utf8");
const standalone=process.env.KU_CAREER_DIR;
const html=read(standalone?path.join(standalone,"index.html"):(process.argv[2]||path.resolve(__dirname,"../Kujunhi-Final.html")));
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
const moduleText=(filename,marker)=>standalone?read(path.join(standalone,filename)):scripts.find(t=>t.includes(marker));
const env={URL}; env.window=env;
vm.runInNewContext(moduleText("js/path-core.js","root.KULife={"),env);
vm.runInNewContext(moduleText("data/offline.js","window.KU_DATA="),env);
if(!standalone)vm.runInNewContext(moduleText("proof.js","root.KUProof={"),env);
const L=env.KULife,D=env.KU_DATA;
const roundtrip=s=>JSON.parse(JSON.stringify(s));
const fresh=()=>({profile:{},experiences:[],tracked:{},nextExpNum:1,customQuests:[],aiQuests:[],questExpLedger:{},completedQuests:{}});
const daily=s=>s.questExpLedger[L.today()]||{claimedExp:0,count:0};
const sum=s=>Object.values(s.completedQuests).reduce((a,r)=>a+r.awardedExp,0);
const toggle=(s,q)=>{
  const before=s.completedQuests[q.id];
  const shown=L.questLabel(s,q);
  L.toggleReward(s,q);
  assert.equal(L.validLedger(s),true);
  if(!before)assert.match(shown,new RegExp("\\+"+s.completedQuests[q.id].awardedExp+" EXP"));
};
const article=(s,row)=>{
  const id=L.noticeQuestId(row);
  if(!s.customQuests.some(q=>q.id===id))s.customQuests.push({title:row.title,id,exp:250,category:"공지"});
  return s.customQuests.find(q=>q.id===id);
};
const manual=(s,title,category="내 목표")=>{
  const q={id:"custom_"+s.customQuests.length,title,category,exp:L.QUEST_RATES[category]};
  s.customQuests.push(q);return q;
};
const uni=source_id=>D.notices.items.find(i=>i.source_id===source_id);
const feed=id=>D.feed.items.find(i=>i.id===id);
const wein=id=>D.wein.items.find(i=>i.id===id);
const career=id=>D.careers.jobs.find(i=>i.id===id);

test("C1. 두 진입 순서, 재시작, 삭제 후 재등록해도 공지 한 건의 순 보상은 250",()=>{
  const pair=[uni("1215152"),feed("85fdc272b215780215")];
  for(const [a,b] of [pair,[...pair].reverse()]){
    let s=fresh();
    toggle(s,article(s,a));
    s=roundtrip(s);
    assert.equal(article(s,b).id,L.noticeQuestId(a));
    assert.equal(s.customQuests.length,1);
    assert.equal(sum(s),250);
    assert.equal(L.revokeReward(s,s.customQuests.pop().id),250);
    assert.equal(sum(s),0);
    s=roundtrip(s);
    toggle(s,article(s,b));
    assert.equal(sum(s),250);
    assert.equal(daily(s).count,0);
  }
});
test("C1. eDISC 세 경로와 실제 공통 URL, 질의 문자열, 해시 주소를 구분",()=>{
  const rows=[uni("1214771"),feed("b2bd4de3970573a5dd"),wein("wein-job-1214771")];
  assert.equal(new Set(rows.map(L.noticeQuestId)).size,1);
  const distinct=rows=>assert.equal(new Set(rows.map(L.noticeQuestId)).size,rows.length);
  distinct(D.notices.items.filter(i=>i.category==="현장실습"));
  distinct(D.notices.items.filter(i=>i.category==="eCampus"));
  distinct(D.notices.items.filter(i=>i.category==="도서관"));
  distinct(D.wein.items);
  distinct(D.careers.certificates);
  const sample=url=>L.noticeQuestId({url});
  const url="https://example.test/detail?article=123&board=7";
  assert.notEqual(sample(url),sample(url.replace("123","124")));
  assert.equal(sample(url),sample("https://example.test/detail?board=7&article=123&utm_source=a"));
});
test("C1. 동일 제목의 서로 다른 현장실습은 보상을 분리하고 한 건만 취소 가능",()=>{
  const s=fresh();
  const [a,b]=D.notices.items.filter(i=>i.category==="현장실습");
  const x=article(s,a),y=article(s,{...b,title:a.title});
  toggle(s,x);toggle(s,y);assert.equal(sum(s),500);
  toggle(s,x);assert.equal(sum(s),250);
  toggle(s,x);assert.equal(sum(s),500);
  toggle(s,y);assert.equal(sum(s),250);
  assert.equal(L.validLedger(roundtrip(s)),true);
});

// Use the actual listeners with local DOM stubs, not a separate test version of the bonus formula.
function registerAI(s,bonusExp,actionTitle="보고서 수정",mode="linked"){
  const body=scripts.find(t=>t.includes("function alreadyAdded(title)"));
  const callbacks={};
  const el={btnAddCustomQuest:{addEventListener(){}},playbookResultWrap:{addEventListener:(_,f)=>callbacks.add=f}};
  const stub={window:env,el,state:s,activeQuestFilter:"all",showToast(){},renderAll(){},saveState:()=>true,switchTab(){},
    computeMetrics:s=>({allQuests:[...s.customQuests,...s.aiQuests]})};
  s.lastPlaybook={fitAnalysis:{},storylines:[],gapStrategies:[{actionTitle,detail:"계획",bonusExp}]};
  if(env.KUProof){
    stub.KUProof=env.KUProof;
    if(mode!=="unlinked")s.lastPlaybook.requestId=env.KUProof.request(s);
    s.proof=env.KUProof.prepare(s,s.lastPlaybook,"modeB");
    if(mode==="stale")s.jobPosting="이전 응답과 다른 공고";
  }
  // Stop at the end of the actual listener. There is now a dashboard between
  // that listener and the initial render. These tests only supply the quest UI.
  const listenerStart=body.indexOf("// Add AI Gap Strategy");
  const listenerEnd=body.indexOf("\n      });",listenerStart);
  assert(listenerStart>=0&&listenerEnd>listenerStart,"Missing AI quest listener");
  const source=body.slice(body.indexOf("function alreadyAdded(title)"),body.indexOf("function syncCustomQuestExpBadge()"))+
    body.slice(listenerStart,listenerEnd+"\n      });".length);
  vm.runInNewContext(source,stub);
  callbacks.add({target:{closest:()=>({dataset:{gapIdx:"0"}})}});
  return s.aiQuests.at(-1);
}
test("C2. AI 추가 리스너는 JSON 1·500·999를 각각 고정 250으로 처리",()=>{
  for(const n of [1,500,999]){
    const s=fresh(),q=registerAI(s,n);
    assert.equal(q.exp,250);toggle(s,q);assert.equal(sum(s),250);
    assert.equal(daily(s).claimedExp,250);
    registerAI(s,999,"보고 서   수정");assert.equal(s.aiQuests.length,1);
  }
});
test("C2. 직접 400+340은 400+200, 한도 초과 AI는 +0, 취소는 실제 지급액만 회수",()=>{
  const s=fresh(),a=manual(s,"인턴 면접","인턴"),b=manual(s,"프로젝트 결과","프로젝트"),c=registerAI(s,500);
  toggle(s,a);toggle(s,b);toggle(s,c);
  assert.deepEqual([a,b,c].map(q=>s.completedQuests[q.id].awardedExp),[400,200,0]);
  assert.deepEqual([daily(s).claimedExp,daily(s).count],[600,2]);
  toggle(s,b);assert.deepEqual([daily(s).claimedExp,daily(s).count],[400,1]);
  toggle(s,c);assert.equal(sum(s),400);
});
test("C2. 150×4와 AI 혼합 건수 상한, 공지와 자동 추천은 일일 한도에서 제외",()=>{
  for(const mix of [false,true]){
    const s=fresh();
    for(let i=0;i<4;i++)toggle(s,i===1&&mix?registerAI(s,999):manual(s,"개인 "+i));
    assert.deepEqual([sum(s),daily(s).count],[mix?550:450,3]);
    toggle(s,article(s,uni("1215152")));
    toggle(s,{id:"auto_grad_major",title:"전공학점",exp:220});
    assert.deepEqual([daily(s).claimedExp,daily(s).count],[mix?550:450,3]);
    assert.equal(sum(s),daily(s).claimedExp+470);
  }
});
test("C3. 정규화된 제목은 직접·AI에서 공유, 취소와 삭제 후 원장도 원복",()=>{
  let s=fresh();const a=manual(s,"GIS 보고서");
  toggle(s,a);registerAI(s,999,"Ｇｉｓ　보 고 서");
  assert.equal(s.aiQuests.length,0);
  s=roundtrip(s);toggle(s,a);assert.equal(sum(s),0);
  toggle(s,a);assert.equal(sum(s),150);
  L.revokeReward(s,s.customQuests.pop().id);
  toggle(s,manual(s," GIS 보 고  서 "));
  assert.deepEqual([sum(s),daily(s).count],[150,1]);
  assert.equal(L.validLedger(roundtrip(s)),true);
  daily(s).claimedExp+=1;assert.equal(L.validLedger(s),false);
});
test("C3. KST 자정 뒤 새 한도 적용, 과거 날짜 취소는 새 원장 불변",()=>{
  const s=fresh();
  vm.runInNewContext("globalThis.RealDate=Date;Date=class extends RealDate{static now(){return clock}}",env);
  try{
    env.clock=Date.parse("2026-12-23T14:59:59Z");
    const a=manual(s,"A","인턴");toggle(s,a);
    env.clock+=1000;toggle(s,manual(s,"B","인턴"));
    assert.equal(L.today(),"2026-12-24");assert.equal(sum(s),800);
    toggle(s,a);assert.equal(daily(s).claimedExp,400);
    assert.equal(s.questExpLedger["2026-12-23"],undefined);
  }finally{vm.runInNewContext("Date=RealDate",env)}
});
test("C4. 학위 필수·우대 혼합을 구분하고 타인의 학위는 본인 근거에서 제외",()=>{
  const s=fresh();s.profile.grade="3학년 2학기";
  s.experiences=[{id:"EXP-01",title:"석사 멘토와 협업",result:"박사 연구팀 참여"}];
  for(const [description,must] of [
    ["석사 이상",true],["대학원생 전용",true],["석사 이상 우대",false],
    ["학사 이상 필수, 석사 우대",false],["석사 이상 필수, 박사 우대",true],
    ["우대 사항: 석사 이상",false],["대학원 졸업 필수",true]]){
    const r=L.readiness({title:"분석",description},s);
    assert.deepEqual([r.capApplied,r.fitDeduction],[must?55:null,must?15:0],description);
  }
});
test("C5. 토익스피킹 IH, TOEIC 900점, 영어강의 3개는 OPIc IH를 대신할 수 없음",()=>{
  const s=fresh();s.profile={toeic:900,speaking:"IH",engCourses:3};
  const check=description=>L.readiness({title:"기획",description},s);
  let r=check("OPIc IH 이상");
  assert.equal(r.penalties[0].label,"OPIc 확인 필요");assert.equal(r.otherDeduction,6);
  s.profile.opic="IM3";assert.equal(check("OPIc IH 이상").otherDeduction,6);
  s.profile.opic="IH";assert.equal(check("OPIc IH 이상").otherDeduction,0);
  assert.equal(check("TOEIC 950점 이상, 토익스피킹 AL 이상, OPIc AL 이상").otherDeduction,18);
  assert.equal(check("OPIc AL 이상 우대").otherDeduction,0);
});
test("C5. 보유한 시험 등급을 취소하면 OPIc 확인 안내가 다시 나타남",()=>{
  const s=fresh();
  const run=status=>{
    L.saveRecord(s,{kind:"certificate",id:"eng",title:"OPIc IH",status});
    return L.readiness({title:"오픽 IH 이상"},s);
  };
  assert.equal(run("준비 중").otherDeduction,6);
  assert.equal(run("보유").otherDeduction,0);
  assert.equal(run("취소").otherDeduction,6);
});
test("C6. 공고별 40·25·20·15와 감점·상한, 진행·예정 제외",()=>{
  const s=fresh();s.profile={gpa:4.5,majorCred:48,internshipDone:true,speaking:"IH",planCred:30};
  for(let i=0;i<3;i++)L.saveRecord(s,{kind:"activity",status:"수료",id:"a"+i,title:"GIS CAD BIM 토목",result:"자료 25건 검토"});
  for(let i=0;i<2;i++)L.saveRecord(s,{kind:"certificate",status:"취득",id:"c"+i,title:"자격 "+i});
  const j={title:"토목 GIS CAD BIM"};
  let r=L.readiness(j,s);
  assert.deepEqual(Array.from(r.parts,t=>t[1]),[40,25,20,15]);assert.equal(r.total,100);
  r=L.readiness({...j,summary:"석사 이상 필수, OPIc IH 이상"},s);
  assert.equal(r.rawTotal,r.parts.reduce((n,a)=>n+a[1],0)-6);
  assert.deepEqual([r.rawTotal,r.capApplied,r.total],[79,55,55]);
  const no=fresh();no.profile.planCred=80;
  for(const status of ["관심","지원 완료","준비 중","선발","참여 중"])L.saveRecord(no,{kind:"activity",status,id:"z",title:"토목 GIS CAD BIM",result:"측량 7건"});
  assert.equal(L.readiness(j,no).total,0);
});
test("C7. 실제 역사답사와 job-359275에서 로그 오탐과 상태 문구 점수 제거",()=>{
  const s=fresh(),job=career("job-359275"),row=wein("wein-2026-34");
  const check=(status,result="")=>{
    L.saveRecord(s,{...row,kind:"wein",status,result});
    return L.readiness(job,s);
  };
  for(const [status,n,total] of [["관심",0,0],["수료",1,14],["수료",1,14],["관심",0,0]]){
    const r=check(status);
    assert.deepEqual([s.experiences.length,r.total,r.described,r.parts[1][1]],[n,total,0,0]);
    assert.equal(r.near.some(x=>x.word==="로그"),false);
  }
  assert.equal(check("수료","수료").described,0);
  const r=check("수료","서버 로그 분석");
  assert.equal(r.near.filter(x=>x.word==="로그").length,1);
  assert.equal(r.described,1);
});
test("C8. 공지 체크와 별도 수료·취소의 효과가 분리됨",()=>{
  const s=fresh();s.profile.totalCred=77;
  const row=wein("wein-job-1214771"),q=article(s,row);toggle(s,q);
  assert.deepEqual([s.profile.totalCred,s.experiences.length,sum(s)],[77,0,250]);
  for(const [status,n] of [["수료",1],["취소",0]]){
    L.saveRecord(s,{...row,kind:"wein",status});
    assert.deepEqual([s.profile.totalCred,s.experiences.length,sum(s)],[77,n,250]);
  }
});

test("C1. 저장본에 있는 퀘스트 원본 번호가 백업 ID 제한을 넘지 않음",()=>{
  for(const rows of [D.feed.items,D.notices.items,D.wein.items,D.careers.certificates,D.careers.jobs]){
    for(const row of rows){
      const id=L.noticeQuestId(row);
      assert.ok(id.length>0&&id.length<300,row.id||row.source_id);
    }
  }
});
test("C2. 모드 B 요청 미연결·공고 변경 응답에서 AI 퀘스트 추가 차단",{skip:!!standalone},()=>{
  for(const mode of ["unlinked","stale"]){
    const s=fresh();
    registerAI(s,999,"미확인 과제",mode);
    assert.equal(s.aiQuests.length,0);
    assert.equal(sum(s),0);
  }
});
test("C3. 추천이 사라지거나 같은 번호로 바뀌어도 기존 완료 카드를 한 장만 유지하며 취소 가능",()=>{
  const body=scripts.find(t=>t.includes("function keepCompletedRecommendations("));
  const stub={window:env};
  vm.runInNewContext(body.slice(body.indexOf("function keepCompletedRecommendations("),body.indexOf("function generateAutoQuests(")),stub);
  for(const active of [[],[{id:"auto_grad_major",title:"전공 +2학점 이수",exp:220}]]){
    const s=fresh(),q={id:"auto_grad_major",title:"전공 +5학점 이수",exp:220};
    toggle(s,q);
    s.completedQuests[q.id].title=q.title;
    const after=roundtrip(s),cards=stub.keepCompletedRecommendations(after,active);
    assert.equal(cards.length,1);
    assert.equal(cards[0].title,q.title);
    toggle(after,cards[0]);
    assert.equal(sum(after),0);
    assert.equal(stub.keepCompletedRecommendations(after,active).length,active.length);
  }
});
test("C4. 검토 문구 10개와 학력 표기·양자택일 인접 사례",()=>{
  const s=fresh();s.experiences=[{id:"EXP-01",title:"석사 멘토와 협업"}];
  for(const [title,must] of [
    ["[필수] 석사",1],["학력: 석사",1],["필수 석사 이상",1],["학사 또는 석사 이상",0],
    ["석사 이상 우대 학사 필수",0],["박사학위 소지자 우대",0],["석사 이상 필수, 박사 우대",1],
    ["대학원생 전용",1],["지원자격: 학사 이상 / 우대사항: 석사 이상",0],["석사 이상 필수 아님",0],
    ["학력：박사",1],["최종학력 석사",1],["석사 이상 또는 학사",0],["학사/석사 이상",0],
    ["학사·석사 이상",0],["대졸 혹은 석사 이상",0],["석사 멘토와 협업",0],["[우대] 석사",0],
    ["연구직 [필수] 박사",1],["우대사항: 석사 이상\n필수: 박사",1],["석·박사 이상",1]
  ]){
    const r=L.readiness({title},s);
    assert.deepEqual([r.capApplied,r.fitDeduction],[must?55:null,must?15:0],title);
  }
});
test("C5. 서로 다른 어학 기준 중 택1만 적용하며 둘 다 부족해도 한 번만 감점",()=>{
  const s=fresh();
  for(const title of ["토익스피킹 IH 이상 또는 OPIc IH 이상","OPIc IH 이상 혹은 TOEIC Speaking IH 이상",
    "오픽 IH 이상, 토익스피킹 IH 이상 중 택1","OPIc IH 이상 OR TOEIC Speaking IH 이상"]){
    s.profile={speaking:"IH"};
    assert.equal(L.readiness({title},s).penalties.length,0,title);
    s.profile={opic:"AL"};
    assert.equal(L.readiness({title},s).penalties.length,0,title);
    s.profile={speaking:"IM2",opic:"IM1",toeic:990};
    assert.equal(L.readiness({title},s).otherDeduction,6,title);
  }
  s.profile={speaking:"IH"};
  assert.equal(L.readiness({title:"토익스피킹 IH 이상 및 OPIc IH 이상"},s).otherDeduction,6);
});
test("C6. K-water 연습 공고에서 SWMM 실기록과 침수 연관어가 표시되고 다른 영문 단어에는 반응하지 않음",()=>{
  const [title,...lines]=html.match(/kwater: \x60([^\x60]+)\x60/)[1].split("\n");
  const job={title,description:lines.join("\n")};
  const s=fresh();
  s.experiences=[{id:"EXP-05",title:"일감호 유역 침수 모의",role:"SWMM 해석과 비교표 작성",result:"첨두유량 24% 감소"}];
  const r=L.readiness(job,s);
  assert.ok(r.direct.includes("SWMM")&&r.direct.includes("홍수"));
  assert.equal(r.exact.find(x=>x.word==="SWMM").ids[0],"EXP-05");
  assert.equal(r.near.find(x=>x.word==="침수").ids[0],"EXP-05");
  assert.equal(r.parts[0][1],18);
  const many=L.keywords({title:"건설 자격 토목 도시 설계 분석 데이터 통계 안전 GIS BIM CAD 토질 품질 SWMM 홍수 침수"});
  assert.ok(["SWMM","홍수","침수"].every(word=>many.direct.includes(word)));
  for(const word of ["SWMMX","ASWMM","SWMM5","SWMMing"])assert.equal(L.has(word,"SWMM"),false,word);
  for(const word of ["EPA-SWMM","swmm 해석","SWMM으로"])assert.equal(L.has(word,"SWMM"),true,word);
});
