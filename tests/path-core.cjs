// Run from the repository root with node --test tests/path-core.cjs.
const test = require("node:test");
const assert = require("node:assert/strict");
require("../js/path-core.js");
const { semester, readiness, saveRecord, has } = globalThis.KULife;

const course = (kind, credits, mark, extra = {}) => ({ kind, credits, mark, ...extra });
const fresh = () => ({ profile: {}, experiences: [], tracked: {}, nextExpNum: 1 });
const close = (actual, expected) => assert.ok(Number.isFinite(actual) &&
  Math.abs(actual - expected) < 1e-10, `expected ${expected}, got ${actual}`);

test("An empty transcript has no GPA, estimate or invented graduation target", () => {
  const empty = semester({}, null);
  assert.deepEqual([empty.currentGpa, empty.termGpa, empty.nextGpa, empty.remain, empty.required],
    [null, null, null, null, null]);
  assert.equal(empty.gained, 0);
  const complete = semester({ totalCred: 130 }, { total: 130 }, { graded: 0 });
  assert.equal(complete.remain, 0);
  assert.equal(complete.terms, 0);
  assert.equal(complete.required, null);
  assert.equal(complete.nextGpa, null);
});

test("F enters GPA with zero points, P earns credit only, N earns neither", () => {
  const failed = semester({}, null, { courses: [course("major", 3, "F", { english: true })] });
  assert.deepEqual([failed.attempted, failed.counted, failed.gained, failed.termGpa, failed.nextGpa],
    [3, 3, 0, 0, 0]);
  assert.equal(failed.after.engCourses, 0);
  const pn = semester({ totalCred: 12, gpa: 3.5 }, null, {
    courses: [course("liberal", 2, "P"), course("design", 3, "N")],
  });
  assert.deepEqual([pn.attempted, pn.counted, pn.gained, pn.termGpa, pn.nextGpa], [5, 0, 2, null, 3.5]);
  assert.equal(pn.after.liberal, 2);
  assert.equal(pn.after.design, 0);
});

test("Mixed grades use graded hours for GPA and do not award retake credits twice", () => {
  // The previously earned course is already in both the GPA and the earned credits.
  const p = { totalCred: 90, majorCred: 36, liberalCred: 28, gpa: 3.25 };
  const result = semester(p, { total: 132 }, {
    graded: 80, goal: 3.7, load: 17, courses: [
      course("major", 3, "A+"), course("msc", 2, "C+"), course("other", 3, "F"),
      course("liberal", 2, "P"), course("other", 1, "N"),
      course("major", 3, "B", { repeat: true, english: true }),
    ],
  });
  assert.deepEqual([result.attempted, result.counted, result.gained], [14, 11, 7]);
  assert.deepEqual(result.after, { total: 97, major: 39, liberal: 32, design: 0, msc: 2, engCourses: 0 });
  close(result.termGpa, 27.5 / 11);
  close(result.nextGpa, (260 + 27.5) / 91);
  assert.equal(result.remain, 35);
  assert.equal(result.terms, 3);
  close(result.required, (3.7 * 126 - 287.5) / 35);
  assert.equal(p.totalCred, 90);
});

test("Design and MSC can count toward nested categories but each course adds credits once", () => {
  const p = { totalCred: 116, majorCred: 54, liberalCred: 38, designCred: 5, mscCred: 19, engCourses: 1 };
  const rule = { total: 124, major: 60, liberal: 43, design: 12, msc: 24, engCourses: 2 };
  const out = semester(p, rule, { courses: [
    course("design", 3, "A", { english: true }),
    course("msc", 2, "B+", { english: true }),
    course("mscOther", 3, "P"),
  ] });
  assert.deepEqual(out.after, { total: 124, major: 57, liberal: 40, design: 8, msc: 24, engCourses: 2 });
  assert.deepEqual(out.deficits, { total: 0, major: 3, liberal: 3, design: 4, msc: 0, engCourses: 0 });
  // Four design credits also cover the three missing major credits.
  assert.equal(out.remain, 7);
  assert.equal(semester({ totalCred: 130, mscCred: 18 }, { total: 130, msc: 24 }).remain, 6);
});

test("Only completed outcomes create evidence, edits reuse the ID and revocation removes it", () => {
  const s = fresh();
  s.experiences.push({ id: "EXP-01", title: "개인 기록", result: "" });
  const change = (status, result = "") => saveRecord(s, { id: "c1", kind: "contest", title: "교량 공모전", status, result });
  change("지원 완료");
  assert.equal(s.experiences.length, 1);
  change("참여 완료");
  assert.equal(s.experiences[1].category, "공모전");
  change("수상", "2위");
  change("수상", "1위");
  assert.equal(s.experiences.length, 2);
  assert.equal(s.experiences[1].id, "EXP-02");
  assert.equal(s.experiences[1].category, "수상");
  assert.match(s.experiences[1].result, /1위/);
  change("취소");
  assert.deepEqual(s.experiences.map(e => e.id), ["EXP-01"]);
  assert.deepEqual(s.tracked.c1.history.map(h => h.status), ["지원 완료", "참여 완료", "수상", "취소"]);
  assert.throws(() => change("취득"), /상태/);
  assert.equal(s.tracked.c1.status, "취소");
});

test("An accepted job or internship is not completed work; credentials count only once acquired", () => {
  const s = fresh();
  const target = { title: "GIS" };
  const update = (kind, status) => saveRecord(s, { id: kind, kind, status, title: "테스트" });
  update("job", "최종 합격");
  update("intern", "최종 합격");
  update("certificate", "필기 합격");
  assert.equal(readiness(target, s).total, 0);
  update("certificate", "취득");
  assert.equal(readiness(target, s).certs, 1);
  assert.equal(readiness(target, s).total, 5);
  update("intern", "근무 완료");
  update("wein", "수료");
  assert.equal(readiness(target, s).completed, 2);
  update("intern", "취소");
  update("wein", "취소");
  update("certificate", "취소");
  assert.equal(readiness(target, s).total, 0);
});

test("Job keywords match whole Latin terms and explain exact, related and missing skills", () => {
  assert.equal(has("Spring Boot, gis", "GIS"), true);
  assert.equal(has("LOGISTICS", "GIS"), false);
  assert.equal(has("JavaScript", "Java"), false);
  const s = fresh();
  const target = { title: "토목 GIS", tags: ["GIS", "모집"] };
  const save = status => saveRecord(s, {
    id: "survey", kind: "activity", status, title: "gis 측량", result: "배수 자료 18건",
  });
  save("지원 완료");
  assert.equal(readiness(target, s).total, 0);
  save("수료");
  const score = readiness(target, s);
  assert.deepEqual(score.exact, [{ word: "GIS", ids: ["EXP-01"] }]);
  assert.deepEqual(score.near.map(hit => hit.word).sort(), ["측량", "배수"].sort());
  assert.deepEqual(score.missing, ["토목"]);
  assert.equal(score.quantified, 1);
  assert.equal(score.total, 30); // 10 exact + 8 related + 4 linked + 5 completed + 3 quantified
  assert.equal(score.total, score.parts.reduce((sum, [, value]) => sum + value, 0));
  save("미선발");
  assert.equal(readiness(target, s).total, 0);
});

test("Unmet major and MSC cannot both be earned by a single course", () => {
  const p = {totalCred:132, majorCred:57, designCred:9, liberalCred:59, mscCred:21};
  const rule = {total:132, major:60, design:12, liberal:59, msc:24};
  assert.equal(semester(p,rule).remain,6);
  assert.equal(semester(p,rule,{courses:[course("design",3,"A")]}).remain,3);
});

test("Transcript graded hours stay in the profile when a different bulletin is viewed", () => {
  const p = {totalCred:66, gpa:3.5, graded:60};
  const plan = {courses:[course("major",3,"A+")]};
  close(semester(p,null,plan).nextGpa,223.5/63);
  close(semester(p,null,{...plan,graded:90}).nextGpa,223.5/63);
});

test("A hospital name containing university does not indicate a teaching position", () => {
  const s=fresh();
  s.experiences.push({id:"EXP-01",title:"학교 교육 멘토링",result:"교사 보조"});
  const job={organization:"중앙대학교병원",title:"[중앙대학교병원] 약제팀 정규약사 모집",tags:["약사/제약","의료/바이오"]};
  assert.equal(readiness(job,s).parts[0][1],0);
  assert.ok(readiness(job,s).penalties.some(p=>p.code==="license_약사"));
});

test("Graduate degree requirement caps undergraduate readiness score and reports penalty", () => {
  const s = {
    profile: { grade: "3학년 2학기", gpa: 4.1, majorCred: 54, toeic: 880, speaking: "IH", internshipDone: true },
    experiences: [
      { id: "EXP-01", category: "연구/인턴", title: "에너지 데이터 분석 및 연구 설계", result: "효율 22% 개선" },
      { id: "EXP-02", category: "프로젝트", title: "공정 관리 및 SQL 분석", result: "처리 속도 35% 개선" },
      { id: "EXP-03", category: "자격증", title: "ADsP 데이터분석 준전문가", result: "취득" }
    ]
  };
  const job = {
    title: "[한국에너지기술연구원] 신규직원 채용(연구직)",
    summary: "신입 · 화학/에너지/환경 · 대전 · 석사 이상",
    tags: ["연구", "분석", "설계", "관리"]
  };
  const r = readiness(job, s);
  assert.equal(r.capApplied, 55);
  assert.ok(r.total <= 55, `Expected capped score <= 55, got ${r.total}`);
  assert.ok(r.penalties.some(p => p.code === "degree"));
});
