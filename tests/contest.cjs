// Run with node --test tests/contest.cjs. No credentials or network needed.
const {test} = require("node:test");
const assert = require("node:assert/strict");
require("../js/path-core.js");
require("../js/proof.js");
require("../js/contest.js");
const {create, matches, answer} = globalThis.KUContest;
const {semester, readiness} = globalThis.KULife;
const proof = globalThis.KUProof;
const original = require("../docs/kujunhi/test/case.json");
const story = mode => answer(mode).storylines[0];

test("Course editing keeps the sample's general elective and design credits distinct", () => {
  const s=create();
  const rows=Object.values(s.semesterCourses).flat();
  const stats=globalThis.KULife.courseStats(rows);
  assert.deepEqual([stats.acquiredCred,stats.majorCred,stats.liberalCred,stats.otherCred,stats.designCred],[77,17,50,10,2]);
  assert.equal(stats.gradedCred,70);
  assert.equal(stats.gpa,s.profile.gpa);
  assert.equal(stats.majorGpa,s.profile.majorGpa);
});

test("Course editor respects legacy checkboxes, nested MSC, planned, repeated and failed credits", () => {
  const rows=[
    {grade:"A0",credits:3,isMajor:true}, {grade:"P",credits:1,isMajor:false},
    {grade:"B+",credits:3,kind:"design",english:true}, {grade:"A+",credits:2,kind:"mscOther"},
    {grade:"P",credits:2,kind:"msc"}, {grade:"NP",credits:2,kind:"other"},
    {grade:"F",credits:3,kind:"major"}, {grade:"예정",credits:2,kind:"other"},
    {grade:"B0",credits:3,kind:"other",repeat:true}
  ];
  const st=globalThis.KULife.courseStats(rows);
  assert.deepEqual([st.acquiredCred,st.majorCred,st.liberalCred,st.otherCred],[11,6,3,2]);
  assert.deepEqual([st.designCred,st.mscCred,st.engCourses,st.gradedCred,st.plannedCred],[3,4,1,14,2]);
  assert.equal(st.majorGpa,2.5);
});

test("Trial uses a fresh transcript, experience list and activity log", () => {
  const fresh = create();
  const p = fresh.profile;
  assert.equal(p.name, "다온 · 가상 학생");
  assert.deepEqual([p.totalCred,p.graded,p.majorCred,p.liberalCred,p.gpa],[77,70,17,50,3.75]);
  const estimate = semester(p, null, fresh.semesters["2023:사회환경공학부"]);
  assert.equal(estimate.after.total,80);
  assert.equal(estimate.nextGpa.toFixed(2),"3.78");
  assert.equal(fresh.experiences.length,5);
  assert.equal(fresh.experiences[4].id,"EXP-05");
  assert.equal(fresh.tracked["own-demo-kuai"].status,"준비 중");
  assert.equal(fresh.customQuests[0].exp,300);
  fresh.reviews.push({draft:"test"});
  fresh.experiences[0].role = "팀장";
  fresh.semesterCourses["1학년 1학기"][0].grade = "F";
  const next = create(fresh);
  assert.deepEqual(next.reviews,[]);
  assert.notEqual(next.experiences[0].role,"팀장");
  assert.equal(next.semesterCourses["1학년 1학기"][0].grade,"A0");
});

test("The reference score is calculated from exact and related terms in EXP-05", () => {
  const s = create();
  const result = readiness(s.jobTarget,s);
  assert.equal(result.total,59);
  assert.deepEqual(result.parts.map(p=>p[1]),[18,13,13,15]);
  assert.deepEqual(result.exact,[{word:"SWMM",ids:["EXP-05"]}]);
  assert.deepEqual(result.near,[{word:"침수",ids:["EXP-05"]}]);
  s.experiences.pop();
  assert.ok(readiness(s.jobTarget,s).total < result.total);
});

test("Replay reproduces the recorded response and rejects a changed input", () => {
  const s = create();
  assert.equal(matches(s),true);
  assert.deepEqual(answer(),original);
  assert.equal(proof.prepare(s,answer(),"demo").linked,true);
  assert.equal(matches({...s,sample:null}),false);
  assert.equal(matches({...s,jobPosting:"다른 공고"}),false);
  s.completedQuests.custom_demo_contest = true;
  assert.equal(matches(s),false);
  assert.throws(()=>proof.prepare(s,answer(),"demo"),/이전 요청/);
});

test("Replay and manual tampering trials do not mutate the saved response", () => {
  const {experiences} = create();
  const verify = mode => proof.assess(story(mode),experiences);
  assert.deepEqual(verify("restore").flags,[]);
  assert.equal(verify("restore").blocked,false);
  assert.equal(verify("tamper").blocked,false);
  assert.deepEqual(verify("tamper").flags,["42%","팀장","총괄","실제 피해와 모의 결과"]);
  assert.equal(verify("missing").blocked,true);
  assert.deepEqual(story("missing").citedIds,["EXP-05","EXP-99"]);
  assert.equal(verify("empty").blocked,true);
  assert.deepEqual(story("empty").citedIds,[]);
  assert.equal(verify("mismatch").blocked,false);
  assert.deepEqual(verify("mismatch").flags,["24%"]);
  assert.deepEqual(story("mismatch").citedIds,["EXP-03"]);
  assert.deepEqual(answer("restore"),original);
});

test("An edit needs a cited source, a reason, a valid claim and explicit review", () => {
  const s = create(), t = story("claim");
  const revised = "저는 일감호 유역의 두 배치안을 SWMM으로 해석하고 비교표를 작성했습니다. 같은 강우 조건에서 저영향개발 배치안의 모의 첨두유량은 기존안보다 24% 낮았습니다. 실제 침수 피해는 조사하지 않았습니다.";
  const why = "기록에 없는 팀장 역할과 피해 감소를 삭제했습니다.";
  const edit = (...args) => proof.edit(t,s.experiences,...args);
  assert.throws(()=>proof.edit(story("missing"),s.experiences,revised,why,true),/근거/);
  assert.throws(()=>edit(revised,"",true),/수정 이유/);
  assert.throws(()=>edit(revised,why,false),/대조/);
  assert.throws(()=>edit(t.draft,why,true),/42%/);
  assert.deepEqual(edit(revised,why,true),{draft:revised,reason:why,before:t.draft,ids:["EXP-05"],checked:true});
});

test("Checking a number does not automatically verify the geographic scope", () => {
  const st = {...story("restore"),draft:"우리 시 전체 모의 첨두유량은 기존안보다 24% 낮았습니다."};
  const check = proof.assess(st,create().experiences);
  assert.equal(check.verified,false);
  assert.deepEqual(check.flags,[]);
});
