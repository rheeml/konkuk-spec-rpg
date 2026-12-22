/* Student-side AI cover-letter evidence checks (merged from Kujunhi-Final).
 * No network and no model-derived points. */
(function(root) {
  "use strict";
  const obj=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
  const str=x=>typeof x==="string"&&x.length<=12000;
  const fail=message=>{throw Error(message)};
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function validate(d){
    if(!obj(d)||!obj(d.fitAnalysis)||!Array.isArray(d.storylines)||d.storylines.length>3)fail("fitAnalysis 객체와 storylines 배열(최대 3개)이 필요해요.");
    const keep=(o,keys)=>{for(const k of Object.keys(o))if(!keys.includes(k))delete o[k]};
    keep(d,["requestId","fitAnalysis","storylines","gapStrategies"]);
    const f=d.fitAnalysis;
    keep(f,["targetRole","summary","fitScore","fitGrade","strengths","gaps","linkareerKeywords"]);
    const optional=(o,names)=>{for(const k of names)if(has(o,k)&&!str(o[k]))fail(k+" 항목은 텍스트로 입력하세요.")};
    optional(d,["requestId"]);optional(f,["targetRole","summary","fitGrade"]);
    if(has(f,"fitScore")&&f.fitScore!==null&&(!Number.isFinite(f.fitScore)||f.fitScore<0||f.fitScore>100))fail("적합도는 0~100 사이 숫자로 입력하거나 생략해 주세요.");
    for(const k of ["strengths","gaps","linkareerKeywords"])
      if(has(f,k)&&(!Array.isArray(f[k])||f[k].length>12||!f[k].every(str)))fail(k+" 목록은 텍스트 배열이어야 해요.");
    for(const st of d.storylines){
      if(!obj(st)||has(st,"citedIds")&&(!Array.isArray(st.citedIds)||st.citedIds.length>20||!st.citedIds.every(str)))fail("citedIds를 경험 번호의 배열로 입력하세요.");
      keep(st,["headline","draft","itemType","citedIds","star","winningTip"]);
      optional(st,["headline","draft","itemType","winningTip"]);
      if(has(st,"star")){if(!obj(st.star))fail("STAR는 S, T, A, R을 가진 객체여야 해요.");keep(st.star,["S","T","A","R"]);optional(st.star,["S","T","A","R"])}
    }
    if(has(d,"gapStrategies")){
      if(!Array.isArray(d.gapStrategies)||d.gapStrategies.length>6)fail("gapStrategies는 6개 이내 배열이어야 해요.");
      for(const g of d.gapStrategies){
        if(!obj(g))fail("권장 활동의 형식을 확인하세요.");
        keep(g,["targetStat","actionTitle","detail","bonusExp"]);optional(g,["targetStat","actionTitle","detail"]);
        if(has(g,"bonusExp")&&!Number.isFinite(g.bonusExp))fail("보상 제안은 숫자만 허용해요. 지급은 앱의 고정값을 사용해요.");
      }
    }
    return d;
  }
  function request(s){
    // The stored contest response was collected under the engineering sample name.
    const sample = s.sample === "contest" ? "engineering" : s.sample ?? null;
    const x=JSON.stringify([s.profile,s.experiences,s.jobPosting,sample,s.jobTarget||null,s.completedQuests||{},s.customQuests||[],s.aiQuests||[],s.semesterFocus||"balanced"]);
    let a=0,b=0;
    for(let i=0;i<x.length;i++){a=(a*31+x.charCodeAt(i))>>>0;b=(b*137+x.charCodeAt(i))>>>0}
    return "KU-"+a.toString(36)+"-"+b.toString(36);
  }
  const isCurrent=s=>s.proof?.request===request(s);
  function prepare(s,d,source){
    validate(d);
    const key=request(s);
    if(has(d,"requestId")&&d.requestId!==key)fail("이전 요청의 답변이에요. 현재 경험과 공고로 프롬프트를 다시 복사해 주세요.");
    return {request:key,linked:d.requestId===key,source,edits:{}};
  }
  const ids=t=>(String(t||"").match(/EXP-\d+/gi)||[]).map(x=>x.toUpperCase());
  function amounts(t){
    return (String(t||"").normalize("NFKC").replace(/EXP-\d+/gi,"").replace(/(\d),(?=\d{3}\b)/g,"$1")
      .match(/(?:\d+(?:\.\d+)?)\s*(?:%p|%|퍼센트포인트|퍼센트|개월|시간|분|일|주|초|ms|명|건|회|편|위|개|점|학점|개팀|팀|억원|만원|원|배|가지|등급|등|km|㎥|m3|톤)/gi)||[])
      .map(q=>q.toLowerCase().replace(/\s/g,"").replace("퍼센트포인트","%p").replace("퍼센트","%"));
  }
  const riskWords=t=>String(t||"").match(/최우수상|우수상|금상|은상|동상|대상(?=을?\s*(?:받|수상|입상|획득|차지|선정)|$|[.,!])|우승|입상|수상|팀장|총괄|책임자|대표(?!적)|단독\s*수행|단독\s*개발|팀\s*리더|실제\s*피해(?:액|율)?\s*(?:를|가)?\s*\d+/g)||[];
  const unique=a=>[...new Set(a)];
  const plainText=e=>[e.title,e.role,e.result].filter(Boolean).join(" ");
  const claimText=st=>[st.headline,st.draft,...Object.values(st.star||{}),st.winningTip].filter(Boolean).join("\n");
  function flags(t,records){
    const src=records.map(plainText).join("\n"), nums=amounts(src);
    const roles=riskWords(src);
    const cues=[...amounts(t).filter(x=>!nums.includes(x)), ...riskWords(t).filter(x=>!roles.includes(x))];
    if(t.split(/[.!?\n]/).some(fragment=>/(?:실제\s*(?:침수|수해|피해)|피해(?:액|율|\s*규모)?).{0,22}(감소|감축|저감|줄였|줄었|줄인|낮아졌|낮췄|낮추|낮았|축소|줄어|절감|감소시)/.test(fragment)&&!/(알 수 없|미확인|확인할 수 없|뜻하지 않|의미하지 않|볼 수 없|조사하지 않)/.test(fragment))&&/피해.{0,12}(조사하지|미측정|미확인)/.test(src))cues.push("실제 피해와 모의 결과");
    for(const term of ["유지비","공사비","유지관리비","매출","매출액","이익","피해액","고객","수익","수상","총괄","단독","전액","예산","취업률","합격률","판매량"]){
      if(t.includes(term)&&!src.includes(term)&&/\d|수상|총괄|단독|전액/.test(t))cues.push(term);
    }
    if(/첨두유량/.test(src)&&/낮|줄|감소|저감/.test(src)&&/첨두유량[^.!?\n]{0,35}(높았|높아|늘었|증가|커졌|상승)/.test(t))cues.push("첨두유량 변화 방향");
    if(/첨두유량/.test(src)&&/높았|늘었|증가/.test(src)&&/첨두유량[^.!?\n]{0,35}(낮았|낮아|줄었|감소|저감)/.test(t))cues.push("첨두유량 변화 방향");
    const metrics=["첨두유량","응답시간","조회시간","재구매율","이탈률","클릭률","전환율","정확도","처리량","도달률"];
    const anchored=new Map();
    for(const r of records){
      for(const part of plainText(r).split(/[!?。\n]|\.(?!\d)/)){
        const list=metrics.filter(m=>part.replace(/\s+/g,"").includes(m));
        for(const num of amounts(part).filter(q=>q.includes("%"))){
          if(!anchored.has(num))anchored.set(num,new Set());
          anchored.get(num).add(list.length===1?list[0]:null);
        }
      }
    }
    for(const field of t.split(/\n/)){
      let previous="";
      for(const clause of field.split(/[!?。]|\.(?!\d)|[,，]|(?:했고|했지만|했으며)\s/)){
        const compact=clause.replace(/\s+/g,"");
        if(!compact)continue;
        for(const num of amounts(clause).filter(q=>q.includes("%"))){
          const a=anchored.get(num);
          if(!a||a.size!==1||a.has(null))continue;
          const term=[...a][0];
          const continued=previous.includes(term)&&/^(?:(?:그결과|이값은|그값은|해당값은|수치는|이는|기존안(?:과|에)?(?:보다|비해|대비|비교해)|약|평균|최대))*\d/.test(compact);
          if(!compact.includes(term)&&!continued)cues.push(num+"의 측정 대상 · "+term+" 확인");
          if(term==="첨두유량"&&/기존안보다.{0,16}낮/.test(src)&&/저영향개발/.test(src)){
            if(/저영향개발(?:배치)?안(?:의(?:모의)?첨두유량)?(?:보다|대비|에비해)|기존안(?:의(?:모의)?첨두유량)?(?:은|이|을|에서는)(?:약|평균)?[0-9.%]*(?:낮|줄|감소)/.test(compact))
              cues.push("기존안과 배치안의 비교 순서");
          }
        }
        previous=compact;
      }
    }
    return unique(cues);
  }
  function assess(st,rows){
    const cited=unique(st.citedIds||[]), text=claimText(st);
    const bad=unique([...cited.filter(id=>rows.filter(e=>e.id===id).length!==1),...ids(text).filter(id=>!cited.includes(id))]);
    const list=rows.filter(e=>cited.includes(e.id));
    const blocked=!cited.length||!!bad.length;
    return {blocked,bad,rows:list,flags:blocked?[]:flags(text,list),verified:false};
  }
  function supplemental(t,rows){
    return ids(t).some(id=>!rows.some(e=>e.id===id))||/(\d+(?:\.\d+)?\s*(?:학점|평점|GPA)|(?:GPA|학점|평점)\s*(?:은|이|는|:)?\s*\d)/i.test(String(t||""));
  }
  function edit(st,rows,content,why,agreed){
    const check=assess(st,rows);
    if(check.blocked)fail("근거가 없는 항목은 수정본으로 보관할 수 없어요.");
    const draft=content.trim(),reason=why.trim();
    if(!draft||!reason||!agreed)fail("문장과 수정 이유를 적고 원기록 대조 여부를 확인해 주세요.");
    const missing=flags(draft,check.rows);
    if(missing.length||supplemental(draft,check.rows))fail("원기록과 대조가 더 필요해요. "+missing.join(" · "));
    return {draft,reason,before:st.draft||"",ids:st.citedIds,checked:true};
  }
  root.KUProof={validate,request,prepare,assess,flags,edit,isCurrent,supplemental};
})(typeof window!=="undefined"?window:globalThis);
