// Run with node docs/edition/study_test.cjs [path-to-Kujunhi.html].
// Executes the packaged JS with isolated DOM doubles. No network or browser.
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const assert=require("node:assert/strict"), test=require("node:test");
const html=fs.readFileSync(process.argv[2]||path.resolve(__dirname,"../Kujunhi-Final.html"),"utf8");
const scripts=[...html.matchAll(/<script>([\s\S]+?)<\/script>/g)].map(m=>m[1]);
const part=anchor=>{
  const src=scripts.find(s=>s.includes(anchor));
  if(!src)throw Error("Missing packaged script "+anchor);
  return src;
};
const app=part("function makeTrial()");
const slice=(a,b)=>{
  const start=app.indexOf(a),end=app.indexOf(b,start+a.length);
  assert.ok(start>=0&&end>start,a+" to "+b);
  return app.slice(start,end);
};
function harness(){
  const map=new Map(),calls={};
  const node=id=>{
    if(!map.has(id))map.set(id,{id,open:false,dataset:{},value:"",textContent:"",innerHTML:"",
      querySelector:k=>k==="#studyText"?node("studyText"):null,
      querySelectorAll:()=>[],focus(){},scrollIntoView(){},replaceChildren(){},remove(){},
      addEventListener(){},showModal(){this.open=true},close(){this.open=false}});
    return map.get(id);
  };
  node("lifeForm").elements={major:{value:""},kind:{value:"unknown"},english:{checked:false}};
  const ctx=vm.createContext({console,URL,FormData:class{
    constructor(f){return Object.entries(f.testValues)}
  },
    document:{getElementById:node,querySelectorAll:()=>[],addEventListener(type,fn){calls[type]=fn}},
    Option:class{}, KUAvatar:{render(){}},confirm:()=>true,
    renderAll(){},clearJobResult(){},showToast(){},saveState:()=>true,
    escapeHtml:s=>String(s??"").replaceAll("<","&lt;"),
    el:new Proxy({}, {get:(_,key)=>node(key)})});
  const run=js=>vm.runInContext(js,ctx);
  run("window=globalThis");
  for(const id of ["window.KU_DATA=","window.Campus={","root.KUStudy=","window.KUOcr =","window.KUHub={"])run(part(id));
  run([slice("const DEPT_RULES =","function createEngineeringSampleState()"),slice("function clamp(val,","const el = {"),
    slice("const SEMESTER_LIST =","function renderAll("),slice("function pairTarget(", "function openTrial("),slice("function makeTrial()", '$("btnFillDemoAccount").onclick'),
    "let state=makeTrial();",slice("const study=window.KUStudy;","if (el.questFilterBar) {"),
    `const hub=KUHub.connect({getState:()=>state,save:saveState,metrics:()=>computeMetrics(state),
       render:()=>hub.draw(computeMetrics(state)),go(){},toast(){},escape:escapeHtml,campus:{},sync(){},clearJob(){}});
    const plan=()=>KUStudy.plan(state,C.goalKey(state.profile));
    const report=()=>KULife.semester(state.profile,computeMetrics(state).rule,plan());
    const draw=()=>hub.draw(computeMetrics(state));
    draw()`].join("\n"));
  const act=(act,id="")=>calls.click({target:{closest:()=>({dataset:{act,id},hasAttribute:()=>false})}});
  function submit(values){
    const f=node("lifeForm");
    f.testValues=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,String(v)]));
    f.onsubmit({preventDefault(){}});
  }
  return {ctx,run,node,act,submit,read:js=>JSON.parse(JSON.stringify(run(js)))};
}

test("A1. Two editor saves preserve earned hours, points, plan, EXP and five stats",()=>{
  const {run,node,read}=harness();
  const key="(()=>{const m=computeMetrics(state);return [m.totalExp,m.stats,state.profile,state.semesterCourses,plan()]})()";
  const initial=read(key);
  assert.equal(initial[1].length,5);
  for(let i=0;i<2;i++){
    run("openKuCourseEditor()");node("ceApplyAllBtn").onclick();
    assert.deepEqual(read(key),initial);
  }
  assert.deepEqual(read("[state.profile.totalCred,state.profile.majorCred,state.profile.liberalCred,state.profile.otherCred,state.profile.designCred,report().deficits.liberal,report().prior,report().gained]"),
    [77,17,50,10,2,9,70,3]);
  assert.deepEqual(read("(()=>{const st=KUStudy.stats(Object.values(state.semesterCourses).flat());return [st.weightedSum,st.majorWeightedSum,st.majorGradedCred]})()"),[262.5,67.5,17]);
  assert.deepEqual(read("[state.profile.gpa,state.profile.majorGpa.toFixed(2)]"),[3.75,"3.97"]);
  assert.equal(run("KUStudy.validState(state)"),true);
  assert.match(node("studyContent").innerHTML,/기타 10학점/);
  console.log("A1 EXP",initial[0],"stats",initial[1].map(s=>s.score));
});

test("A2. Unnamed rows ignored, cancel reversible, clear-all removes derived values",()=>{
  const {run,node,read}=harness(),before=read("state");
  run("openKuCourseEditor()");node("ceAddRowBtn").onclick();
  run('Object.assign(ceDraftCourses[ceActiveSemester].at(-1),{name:"   ",credits:3,grade:"A+"})');
  node("ceApplyAllBtn").onclick();assert.deepEqual(read("state"),before);
  run("openKuCourseEditor()");node("studyClear").onclick();node("ceCancelBtn").onclick();
  assert.deepEqual(read("state"),before);
  run("openKuCourseEditor()");node("studyClear").onclick();node("ceApplyAllBtn").onclick();run("draw()");
  assert.deepEqual(read("[report().base,report().prior,report().gained,report().nextGpa,state.profile.majorGpa,plan().courses.length,Object.keys(state.semesterCourses).length]"),
    [{total:0,major:0,liberal:0,design:0,msc:0,engCourses:0},0,0,null,null,0,0]);
  assert.equal(node("statusCurrGpa").textContent,"—");
  assert.equal(node("statusCumGpa").textContent,"—");
});

test("A3. A+ plan persists once and unset marks withhold both projections",()=>{
  const {run,node,read}=harness();
  assert.deepEqual(read("[report().termGpa,report().nextGpa]"),[4.5,276/73]);
  assert.equal(node("statusTermGpa").textContent,"4.50");
  assert.equal(node("statusCumGpa").textContent,"3.78");
  run("openKuCourseEditor()");assert.equal(run("ceDraftCourses[ceActiveSemester][0].expected"),"A+");
  run('ceDraftCourses[ceActiveSemester][0].expected=""');node("ceApplyAllBtn").onclick();run("draw()");
  assert.deepEqual(read("[report().termGpa,report().nextGpa,report().required,report().after.total,report().base.total,state.profile.gpa,plan().courses.length]"),[null,null,null,80,77,3.75,1]);
  assert.equal(node("statusCumGpa").textContent,"—");
  run("openKuCourseEditor()");assert.equal(run("ceDraftCourses[ceActiveSemester][0].expected"),"");
});

test("A4. A0, P, F, NP, N and retakes follow their separate rules",()=>{
  const {ctx}=harness();
  const rows=[["major",3,"A0"],["liberal",2,"P"],["other",1,"F"],["other",2,"NP"],["other",2,"N"]].map(([kind,credits,grade],i)=>({kind,name:"과목"+i,credits,grade}));
  const x=ctx.KUStudy.stats(rows);
  assert.deepEqual([x.acquiredCred,x.majorCred,x.liberalCred,x.gradedCred,x.weightedSum,x.gpa],[5,3,2,4,12,3]);
  const r=ctx.KUStudy.stats([...rows,{...rows[0],repeat:true}]);assert.deepEqual([r.acquiredCred,r.gradedCred],[5,7]);
  assert.throws(()=>ctx.KUStudy.split({t:[{...rows[0],credits:3.1}]}),/0\.5/);
});

test("A5. Total-only credits cannot buy missing major hours",()=>{
  const {ctx}=harness(),p={entryYear:"2023",department:"경영학과",totalCred:124,majorCred:54,liberalCred:43,engCourses:2};
  const rule=ctx.Campus.ruleFor(p,{});
  for(const [kind,deficit] of [["unknown",3],["other",3],["major",0]]){
    const r=ctx.KULife.semester(p,rule,{courses:[{kind,title:"실습",credits:3,mark:"A+"}]});
    assert.deepEqual([r.after.total,r.deficits.major,r.remain],[127,deficit,deficit]);
  }
  const manual=ctx.KULife.semester({...p,planCred:3},rule);
  assert.deepEqual([manual.after.total,manual.remain,manual.nextGpa],[127,3,null]);
});

test("A6. Design requires explicit recognition. Show both university references",()=>{
  const {run,node,read}=harness();
  assert.match(node("studyContent").innerHTML,/설계 12학점.+9학점 이상/);
  assert.match(node("studyContent").innerHTML,/학부 개정 안내/);
  assert.deepEqual(read("[report().after.total,report().deficits.design]"),[80,10]);
  run('plan().courses[0].kind="design";draw()');
  assert.deepEqual(read("[report().after.total,report().deficits.design]"),[80,7]);
  assert.match(node("studyContent").innerHTML,/설계 <b>2 → 5<\/b> \/ 12/);
});

test("A7. Unknown bulletin, linked major, manual goals, local text review and cancellation",()=>{
  const {ctx,run,node,act,read}=harness();
  const before=read("state");
  act("ocrTranscript");
  const dlg=node("ocrDialog");assert.ok(dlg.open);assert.match(dlg.innerHTML,/OCR을 제공하지 않습니다/);
  node("studyText").value="전선 설계실습 3 A0\n교양 독서 2 P\n일선 체육 1 F\n일선 실기 2 NP";
  dlg.onclick({target:{closest:()=>({dataset:{ocr:"parse"}})}});
  assert.match(dlg.innerHTML,/설계실습/);
  assert.match(dlg.innerHTML,/누적 평점<\/small><b>3\.00/);
  dlg.close();assert.deepEqual(read("state"),before);
  assert.equal(ctx.KUOcr.mapCategory("전선","설계실습",true),"major");
  assert.equal(ctx.KUOcr.mapCategory("","설계실습",true),"unknown");
  assert.equal(ctx.KUOcr.parseTextTable("전선 공학실습 3").courses[0].mark,"");
  const names=Object.keys(ctx.KU_DATA.majors), y=ctx.KU_DATA.bulletins["2026"];
  const missing=names.find(k=>!y.majors[k]),linked=Object.keys(y.majors)[0];
  ctx.missing=missing;ctx.linked=linked;
  run('Object.assign(state.profile,{department:missing,entryYear:"2026"});draw()');
  assert.match(node("studyContent").innerHTML,/요람 기준 확인 필요/);
  assert.match(node("studyContent").innerHTML,/data-act="annualMajor"/);
  assert.match(node("studyContent").innerHTML,/data-act="goals"/);
  run('state.profile.bulletinChoice={["2026:"+missing]:linked};draw()');
  assert.equal(run("computeMetrics(state).rule.verified"),true);
  run('state.profile.goals={[C.goalKey(state.profile)]:{total:135,major:65,liberal:40,design:0,msc:0,engCourses:2}};draw()');
  assert.equal(run("computeMetrics(state).rule.personal"),true);
  assert.match(node("studyContent").innerHTML,/직접 설정한 목표/);
});

test("Guard invalid records, preserve aggregate-only entry and recover from failed saving",()=>{
  const {run,node,read}=harness();
  run('Object.assign(state.profile,{studySource:"totals",totalCred:80,otherCred:13})');
  const previous=read("state");
  run("openKuCourseEditor()"); node("ceApplyAllBtn").onclick();assert.deepEqual(read("state"),previous);
  run("openKuCourseEditor(); saveState=()=>false");node("studyClear").onclick();node("ceApplyAllBtn").onclick();
  assert.deepEqual(read("state"),previous);
  assert.equal(run('plan().courses[0].mark="Q";KUStudy.validState(state)'),false);
  assert.equal(run('plan().courses[0].mark="A+";state.profile.studySource="rows";KUStudy.validState(state)'),false);
});


test("Input controls change plan classification and mark, keeping current grades unchanged",()=>{
  const {node,act,submit,read,run}=harness();
  const profile=read("state.profile");
  for(const [kind,mark,deficit,next] of [["design","A+",7,"3.78"],["major","",10,"—"]]){
    act("course","0");
    assert.match(node("lifeSheet").innerHTML,/예상 과목 수정/);
    submit({title:"설계실습",kind,mark,credits:3});
    assert.equal(node("lifeSheet").open,false);
    assert.equal(run("report().deficits.design"),deficit);
    assert.equal(node("statusCumGpa").textContent,next);
    assert.deepEqual(read("state.profile"),profile);
    assert.equal(run("plan().courses.length"),1);
  }
  act("dropCourse","0");assert.equal(run("report().after.total"),77);
  act("course","");submit({title:"분류 미정",kind:"unknown",mark:"",credits:3});
  assert.equal(run("report().after.total"),80);
  assert.equal(run("report().after.major"),17);
  node("studyYear").onchange({target:{value:"2025"}});
  assert.equal(run("report().after.total"),77);
  assert.equal(node("statusCumGpa").textContent,"3.75");
  node("studyYear").onchange({target:{value:"2023"}});
  assert.equal(run("report().after.total"),80);
  assert.equal(node("statusCumGpa").textContent,"—");
});

test("Aggregate form, manual goals, bulletin choice and reset each update active basis",()=>{
  const {node,act,submit,read,run,ctx}=harness();
  act("base");submit({totalCred:90,gpa:3.5,majorGpa:"",majorCred:45,liberalCred:30,designCred:4,mscCred:12,engCourses:2,graded:83});
  assert.deepEqual(read("[state.profile.studySource,state.profile.totalCred,state.profile.graded,state.profile.otherCred]"),["totals",90,83,15]);
  run("openKuCourseEditor()");node("ceApplyAllBtn").onclick();
  assert.equal(run("state.profile.totalCred"),90);
  act("annualMajor");submit({major:"경영학과"});
  assert.equal(run("computeMetrics(state).rule.total"),124);
  assert.equal(run("plan().courses.length"),0);
  act("goals");submit({total:130,major:0,liberal:0,msc:0,design:0,engCourses:0});
  assert.equal(run("computeMetrics(state).rule.personal"),true);
  assert.equal(run("Number.isFinite(computeMetrics(state).gradPct)"),true);
  assert.ok(run("KUStudy.validState(state)"));
  act("goals");node("studyRestoreRule").onclick();
  assert.equal(run("computeMetrics(state).rule.total"),124);
  assert.ok(ctx.KU_DATA.bulletins["2023"].majors["경영학과"]);
});

test("Text import confirms before replacement, keeps the plan and rejects missing grades",()=>{
  const {node,run,act,ctx,read}=harness();
  const before=read("state");
  const press=ocr=>node("ocrDialog").onclick({target:{closest:()=>({dataset:{ocr}})}});
  act("ocrTranscript");node("studyText").value="전선 유체역학 3";press("parse");press("apply");
  assert.match(node("ocrDialog").innerHTML,/기이수 과목은 등급이 필요/);assert.deepEqual(read("state"),before);
  press("reset");node("studyText").value="전선 유체역학 3 A0\n교양 철학 2 P\n일선 체육 1 F\n일선 실기 2 NP";
  press("parse");ctx.confirm=()=>false;press("apply");
  assert.deepEqual(read("state"),before);
  ctx.confirm=()=>true;press("apply");
  assert.deepEqual(read("[state.profile.totalCred,state.profile.gpa,state.profile.graded,state.profile.majorGpa,state.profile.designCred,report().after.total]"),[5,3,4,4,0,8]);
  assert.equal(run("KUStudy.validState(state)"),true);
});

