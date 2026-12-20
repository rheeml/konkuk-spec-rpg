/* Deterministic estimates. No model, admissions oracle or external scoring API. */
(function (root) {
  "use strict";
  const marks = {"A+":4.5,A:4,"B+":3.5,B:3,"C+":2.5,C:2,"D+":1.5,D:1,F:0,P:null,N:null};
  const names = {total:"총 취득",major:"전공",liberal:"교양",design:"설계",msc:"MSC",engCourses:"영어강의"};
  const limit = (x,low,high)=>Math.min(high,Math.max(low,Number(x)||0));
  const kinds = {major:"전공",liberal:"교양",other:"일반선택",design:"전공 · 설계",msc:"교양 · MSC",mscOther:"기타 · MSC"};
  const today = ()=>new Date(Date.now()+9*3600*1000).toISOString().slice(0,10);
  const earned = new Set(["수료","수상","취득","참여 완료","근무 완료"]);
  const labels={wein:"비교과",contest:"공모전",certificate:"자격증",intern:"인턴",activity:"대외활동",job:"채용"};
  const statusList={
    wein:["관심","신청 완료","선발","참여 중","수료","미선발","취소"],
    contest:["관심","준비 중","지원 완료","본선 진출","참여 완료","수상","탈락","취소"],
    certificate:["관심","준비 중","접수 완료","필기 합격","취득","불합격","취소"],
    intern:["관심","준비 중","지원 완료","서류 합격","면접","최종 합격","근무 중","근무 완료","불합격","취소"],
    activity:["관심","준비 중","지원 완료","선발","참여 중","수료","미선발","취소"],
    job:["관심","준비 중","지원 완료","서류 합격","면접","최종 합격","불합격","취소"]
  };
  function semester(p,rule,plan={}) {
    const base={total:+p.totalCred||0,major:+p.majorCred||0,liberal:+p.liberalCred||0,
      design:+p.designCred||0,msc:+p.mscCred||0,engCourses:+p.engCourses||0};
    const graded=Object.hasOwn(p,"graded")?p.graded:plan.graded;
    const after={...base}, prior=graded==null?base.total:limit(graded,0,400);
    let attempted=0, counted=0, points=0;
    for (const row of (plan.courses||[])) {
      const h=limit(row.credits,0,30);
      if(!h || !Object.hasOwn(marks,row.mark) || !Object.hasOwn(kinds,row.kind))continue;
      attempted+=h;
      if(marks[row.mark]!==null){points+=marks[row.mark]*h;counted+=h}
      if(row.repeat||row.mark==="F"||row.mark==="N")continue;
      after.total+=h;
      if(row.kind==="major"||row.kind==="design")after.major+=h;
      if(row.kind==="liberal"||row.kind==="msc")after.liberal+=h;
      if(row.kind==="design")after.design+=h;
      if(row.kind==="msc"||row.kind==="mscOther")after.msc+=h;
      if(row.english && ["major","design"].includes(row.kind))after.engCourses++;
    }
    const nextGpa=prior+counted?(prior*Number(p.gpa||0)+points)/(prior+counted):null;
    const currentGpa=prior?Number(p.gpa||0):null;
    const deficits={};
    for(const k of Object.keys(names)){
      if(rule && rule[k]>0)deficits[k]=Math.max(0,rule[k]-after[k]);
    }
    const remain=rule?Math.max(deficits.total||0,Math.max(deficits.major||0,deficits.design||0)+Math.max(deficits.liberal||0,deficits.msc||0)):null;
    const target=plan.goal??3.7;
    const required=remain ? (target*(prior+counted+remain)-prior*Number(p.gpa||0)-points)/remain:null;
    return {base,after,attempted,counted,currentGpa,nextGpa,termGpa:counted?points/counted:null,
      gained:after.total-base.total,prior,deficits,remain,required,target,terms:remain?Math.ceil(remain/(plan.load||18)):0};
  }
  function norm(s){return String(s||"").toLowerCase().replace(/\s+/g,"")}
  function has(text,word){
    const w=String(word).trim().toLowerCase();
    if(!w)return false;
    if(/^[a-z0-9]+$/.test(w))return new RegExp("(^|[^a-z0-9])"+w+"(?![a-z0-9])","i").test(text);
    return norm(text).includes(norm(w));
  }
  const groups=[
    ["토목","공사","상하수도","지반","하천","토질","측량","배수","교량","수자원","도로","구조","건설","시공","환경","안전","토목기사","GIS","CAD","BIM"],
    ["건축","건설","구조","공간","CAD","BIM","현장","설계","시공","안전"],
    ["마케팅","기획","브랜드","광고","홍보","SNS","콘텐츠","전환","유입","분석","SQL","리서치","프로모션"],
    ["데이터","통계","SQL","분석","시각화","모델링","AI","Python","머신러닝","실험"],
    ["백엔드","서버","개발","소프트웨어","API","DB","SQL","Java","Spring","Python","테스트","로그","배포","자동화"],
    ["전기","전자","회로","반도체","전력","설비","제어","자동화","설계","전기기사"],
    ["디자인","브랜딩","시각","그래픽","영상","편집","Figma","UX","UI","포트폴리오"],
    ["경영","영업","회계","재무","사무","금융","기획","관리","영어","엑셀","분석"],
    ["화학","바이오","제약","생명","연구","품질","분석","실험","공정"],
    ["기계","생산","공정","설비","기술","품질","CAD","설계","분석"],
    ["교육","강사","교사","수업","학교","지도","멘토링","학습"],
    ["유통","무역","물류","해외","수출","재고","영어","관세"]
  ];
  const stop=new Set("지원 공고 직원 학력 채용 근무 채용공고 경력 모집 전형 인재 신입 신입사원 인턴 정규직 계약직 부문 수시 각종 지역 서울 담당 채용연계형 자격요건 직무 기타 경기 대졸 주식회사 학사 무관 각분야 우대사항 우대 개발자 채용시 공채 공개채용 모집공고 모집부문 담당업무 연계형".split(" "));
  function keywords(job) {
    const jobName=String(job.title||"").replace(/^\s*\[[^\]]+\]\s*/,"");
    const title=job.organization?jobName.replace(job.organization,""):jobName;
    const text=[title,...(job.tags||[]),job.description||""].join(" ");
    const explicit=groups.flat().filter(w=>has(text,w));
    const tags=(job.tags||[]).flatMap(s=>s.split(/[\s·,/|&]+/)).filter(w=>w.length>1&&!stop.has(w)&&!/^[0-9]+/.test(w));
    const direct=[...new Set([...explicit,...tags])].slice(0,10);
    const related=[...new Set(groups.filter(g=>g.slice(0,5).some(w=>has(text,w))).flat())].filter(w=>!direct.includes(w));
    return {direct,related};
  }
  // All points come from recorded experience and profile, never from planned courses, age or applications.
  function readiness(job,state){
    const p=state.profile, rows=state.experiences||[], {direct,related}=keywords(job);
    const evidence=rows.map(e=>[e.title,e.role,e.result].join(" "));
    const hits=words=>words.map(w=>({word:w,ids:rows.filter((e,k)=>has(evidence[k],w)).map(e=>e.id)})).filter(r=>r.ids.length);
    const exact=hits(direct),near=hits(related);
    const linked=new Set([...exact,...near].flatMap(e=>e.ids));
    const fit=Math.min(40,exact.length*10+Math.min(12,near.length*4)+Math.min(8,linked.size*4));
    const completed=rows.filter(e=>e.category!=="자격증" && (e.result||"").trim() && e.result!=="핵심 성과 기록");
    const quantified=completed.filter(e=>/\d+(?:[.,]\d+)?\s*(?:%|명|건|회|팀|개|일|원|초|분|시간|점|위|개월|종|ms|배|편|행|km)/i.test(e.result));
    const work=Math.min(25,Math.min(15,completed.length*5)+Math.min(6,quantified.length*3)+(p.internshipDone||p.capstoneDone||rows.some(e=>e.category==="연구/인턴")?4:0));
    const certs=rows.filter(e=>e.category==="자격증");
    const cert=Math.min(10,certs.length*5)+(p.toeic>0||(p.speaking&&p.speaking!=="NONE")?5:0);
    const study=Math.round(limit(p.gpa,0,4.5)/4.5*12+Math.min(8,Math.max(0,p.majorCred||0)/6));
    const missing=direct.filter(w=>!exact.some(x=>x.word===w));
    return {total:fit+work+cert+study,exact,near,missing,direct,completed:completed.length,quantified:quantified.length,certs:certs.length,
      parts:[["직무 연결",fit,40],["활동 성과",work,25],["학업",study,20],["자격·어학",cert,15]]};
  }
  function saveRecord(s,record){
    const previous=s.tracked?.[record.id], exp=s.experiences.find(e=>e.sourceRecord===record.id);
    if (!statusList[record.kind]?.includes(record.status))throw Error("상태를 확인하세요.");
    s.tracked||={};
    if(!previous||previous.status!==record.status)record.history=[...(previous?.history||[]),{date:today(),status:record.status}];
    else record.history=previous.history||[];
    s.tracked[record.id]=record;
    if(!earned.has(record.status)){
      if(exp)s.experiences=s.experiences.filter(e=>e!==exp);
      return;
    }
    const category=record.kind==="certificate"?"자격증":record.kind==="intern"?"연구/인턴":record.kind==="contest"?(record.status==="수상"?"수상":"공모전"):"대외활동";
    const content={title:record.title,sourceRecord:record.id,category,role:record.role||"",result:[record.status,record.result].filter(Boolean).join(" · ")};
    if(exp)Object.assign(exp,content);
    else{
      let id;
      do{id="EXP-"+String(s.nextExpNum++).padStart(2,"0")}while(s.experiences.some(e=>e.id===id));
      s.experiences.push({...content,id});
    }
  }
  root.KULife={semester,readiness,names,marks,kinds,labels,statusList,earned,saveRecord,today,norm,has,keywords};
})(typeof window!=="undefined"?window:globalThis);
