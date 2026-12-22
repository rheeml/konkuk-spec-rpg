'use strict';
const simulate=require('./flow.cjs');
const copy=o=>JSON.parse(JSON.stringify(o)),key='kujunhi_lab_1222_v3';
function run(name,test){
 try{const [ok,actual]=test();console.log(ok?'통과':'검토',name,JSON.stringify(actual))}
 catch(e){console.log('오류',name,e.message)}
}
function ui(trial=false){
 const v=simulate(),{app,ctx,$}=v;if(trial)$("quickProof").click();
 const response=()=>JSON.parse($('jsonPasteInput').value),paste=obj=>{$('jsonPasteInput').value=JSON.stringify(obj);$('btnApplyJson').click();return $('playbookError').classList.contains('hidden')};
 return {...v, response,paste,prompt:()=>app.buildPlaybookPrompt(app.computeMetrics(app.s)),proof:ctx.KUProof,safe:ctx.KUSafe,L:ctx.KULife}
}
run('B1 체험→취업→모드 B 동일 공고와 준비도',()=>{
 const {app,prompt,$}=ui(true);app.switchTab('viewCareer');const career=$('viewCareer').innerHTML;
 // Only the job title in the active score panel counts. Other listings cannot satisfy B1.
 const j=simulate.baseline?career.match(/기준 공고: [^\n]*/)?.[0]:
   career.match(/<section class="lifeCard scorePanel">(?:(?!<\/section>)[\s\S])*?<h3>([^<]+)<\/h3>/)?.[1],p=prompt();
 return [/K-water/i.test(j)&&!p.includes("별도 목표 직무 점수 없음"),[j,p.includes("별도 목표 직무 점수 없음")]]
});
run('D6 퀘스트 완료로 실측 프롬프트 변경 후 종전 응답',()=>{
 const {app,L,proof,prompt,paste,response}=ui(true), d=response(),old=prompt();
 L.toggleReward(app.s,app.s.customQuests[0]);app.saveState();const after=prompt(), current=proof.request(app.s),valid=paste(d);
 return [old!==after&&d.requestId!==current&&!valid,[old!==after,d.requestId,current,valid]]
});
run('D6 체험 원기록 수정 후 예시 재생 시 이전 응답의 요청 ID를 새 번호로 덮어쓰지 않음',()=>{
 const {app,$,response,proof}=ui(true),old=response();
 const r=app.s.experiences.find(x=>x.id==='EXP-05');r.result='모형을 준비했습니다.';app.saveState();app.renderAll();
 $('btnLoadDemoPlaybook').click();const after=response();
 return [after.storylines[0].draft!==old.storylines[0].draft || !app.s.proof?.linked,[old.requestId,after.requestId,proof.request(app.s),app.s.proof?.linked,after.storylines[0].draft===old.storylines[0].draft]]
});
run('D5 JSON 최상위 배열 [응답] 거절',()=>{
 const {response,paste}=ui(true); const accepted=paste([response()]);return [!accepted,accepted]
});
run('D4 요약에만 매출 300%, 최우수상, 팀장',()=>{
 const {$,response,paste}=ui(true);const d=response();d.fitAnalysis.summary='팀장으로 최우수상 수상, 매출 300% 증가';paste(d);const x=$('playbookResultWrap').innerHTML;
 return [!x.includes(d.fitAnalysis.summary)||/원기록에서 찾지 못한 표현/.test(x),[x.includes(d.fitAnalysis.summary),/원기록에서 찾지 못한 표현/.test(x)]]
});
run('D3 수정본에 학점 허위수치와 실제 피해 24% 서술',()=>{
 const {app,proof,response}=ui(true);const d=response(),accepted=[];
 for(const text of ['실제 침수 피해를 24% 줄였습니다','실제 침수 피해가 24% 감소했습니다','실제 침수 피해는 24% 줄었다','매출이 24% 늘었습니다','GPA 4.5','평점은 4.5','4.5 평점을 받았습니다','대상을 받았습니다','대회에서 우수상을 받았습니다','매출 1억원을 달성했습니다']){
  try{if(proof.edit(d.storylines[0],app.s.experiences,text,'입력 대조',true).checked)accepted.push(text)}catch{}
 }
 return [!accepted.length,accepted]
});
run('B3 백업의 nextExpNum 과거값 거절 또는 중복 발급 방지',()=>{
 const {app,mem,safe,$}=ui();const s=app.s;s.experiences.push({id:'EXP-01',category:'프로젝트',title:'먼저 쓴 기록',result:'기록'});s.nextExpNum=1;
 try{safe.backup({version:3,state:s})}catch(e){return [true,e.message]}
 $('expTitle').value='다음 기록';$('expCategory').value='프로젝트';$('btnAddExp').click();const rows=s.experiences.map(x=>x.id),reload=simulate(mem).app.s.experiences;
 return [new Set(rows).size===2&&reload.length===2,[rows,reload.length]]
});
run('B3 수료 → 취소로 모순된 백업 거절',()=>{
 const {app,safe,L,prompt}=ui();const s=app.s;L.saveRecord(s,{id:'mine',title:'테스트',kind:'wein',status:'수료',result:'완료'});s.tracked.mine.status='취소';
 try{safe.backup({version:3,state:s})}catch(e){return [true,e.message]}
 return [!prompt().includes('EXP-01'),[s.experiences[0].id,prompt().includes('EXP-01'),s.tracked.mine.status]]
});
run('B3 잘못된 공고 태그 자료형 복원 거절',()=>{
 const {app,safe}=ui();app.s.jobTarget={id:'myjob',title:'테스트',tags:[1]};
 try{safe.backup({version:3,state:app.s})}catch(e){return [true,e.message]}
 try{app.switchTab('viewCareer');return [true,'예외 없음']}catch(e){return [false,e.message]}
});
run('B3 입력한 모드 B 응답의 선택 추가항목으로 개인기록 소실 방지',()=>{
 const {app,$,paste,mem,proof}=ui();$('expTitle').value='먼저 쓴 기록';$('expCategory').value='프로젝트';$('btnAddExp').click();const d={requestId:proof.request(app.s),fitAnalysis:{summary:'요약'},storylines:[],token:120};const applied=paste(d),reload=simulate(mem).app.s.experiences.length;
 return [reload===1,[applied,app.s.experiences.length,reload]]
});
run('B2 체험 시작 시 키 입력 비우거나 숨김',()=>{
 const {$}=ui();const k=$('apiKeyInput'); k.type='text';k.value='CASE-TEXT';k.dispatch('input');$('quickProof').click();return [!k.value||k.type==='password',[k.value,k.type]]
});
run('C4 학력 필수·우대 실용 문구 해석',()=>{
 const {app,L}=ui(true);
 const phrases=[['[필수] 석사',1],['학력: 석사',1],['필수 석사 이상',1],['학사 또는 석사 이상',0],['석사 이상 우대 학사 필수',0],['박사학위 소지자 우대',0],['석사 이상 필수, 박사 우대',1],['대학원생 전용',1],['지원자격: 학사 이상 / 우대사항: 석사 이상',0],['석사 이상 필수 아님',0]];
 const failed=phrases.filter(([title,v])=>Number(L.readiness({title},app.s).penalties.some(p=>p.code==='degree'))!==v);
 return [failed.length===0,failed];
});
run('C5 어학 중 택1 기준',()=>{
 const {app,L}=ui(true);const title='토익스피킹 IH 이상 또는 OPIc IH 이상';const r=L.readiness({title},app.s);return [!r.penalties.length,r.penalties.map(p=>p.label)]
});
run('A3 계획 과목 분류별 부족 학점',()=>{
 const {app,L,ctx}=ui(true);const p=app.s.profile,m=app.computeMetrics(app.s),pl=ctx.KUStudy.plan(app.s,ctx.Campus.goalKey(p)),a=L.semester(p,m.rule,pl);pl.courses[0].kind='design';const b=L.semester(p,m.rule,pl);
 return [a.deficits.design===10&&b.deficits.design===7&&a.after.total===80&&b.after.total===80,[a.after.total,b.after.total,a.deficits.design,b.deficits.design]]
});
run('실제 외부 전송 없는 로컬 파일',()=>{
 const {app,$,requests}=ui(true);for(const p of ['viewStatus','viewCareer','viewSpec','viewNotices','viewQuests','viewPlaybook'])app.switchTab(p);$('restoreProfile').click();return [!requests.length,requests]
});
