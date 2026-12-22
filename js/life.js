/* Four main views share the existing profile, EXP and AI playbook. */
(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const D=window.KU_DATA, L=window.KULife, C=window.Campus;
  const guide="https://www.konkuk.ac.kr/sites/konkuk/down/konkuk_guide_students_2026.pdf";
  const pages=["viewQuests","viewNotices","viewStatus","viewSpec","viewCareer"];
  const ratio=(x,n)=>n?Math.min(100,Math.round(x/n*1000)/10):0;
  const fmt=n=>n==null?"—":n.toFixed(2);
  const regKey=p=>C.goalKey(p);
  const loadPlan=s=>s.semesters?.[regKey(s.profile)]||{courses:[],goal:3.7,load:18};
  const tracked=s=>Object.values(s.tracked||{}).sort((a,b)=>(b.updated||0)-(a.updated||0));
  const date=t=>t?.slice(0,10)?.replaceAll("-",".")||"";
  const short=t=>date(t).slice(5);
  const linkText=o=>[o.title,o.organizer,o.organization,o.summary,...(o.tags||[])].join(" ");
  function connect({getState:S, save, metrics, render, go, toast, escape:e, campus, sync, clearJob}){
    const sheet=$("lifeSheet"),menu=$("appMenu");
    const link=(url,text,css="plain")=>C.safeLink(url)?`<a class="${css}" target="_blank" rel="noopener noreferrer" href="${e(C.safeLink(url))}">${e(text)} ↗</a>`:"";
    const btn=(action,text,css="plain",id="")=>`<button type="button" class="${css}" data-act="${action}" data-id="${e(id)}">${e(text)}</button>`;
    const open=(target,text,css="plain")=>`<button type="button" class="${css}" data-open="${target}">${e(text)}</button>`;
    const opt=(vals,selected)=>Object.entries(vals).map(([v,t])=>`<option value="${e(v)}" ${String(selected)===v?"selected":""}>${e(t)}</option>`).join("");
    const select=(title,key,items,sel)=>`<label class="field">${e(title)}<select name="${key}">${opt(items,sel)}</select></label>`;
    const num=(title,key,value,max=250,min=0,step=1,required=true)=>`<label class="field">${e(title)}<input type="number" name="${key}" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${e(value)}" ${required?"required":""}></label>`;
    const field=(label,key,value,ph="",req=false,max=160)=>`<label class="field">${e(label)}<input name="${key}" value="${e(value)}" placeholder="${e(ph)}" maxlength="${max}" ${req?"required":""}></label>`;
    const memo=(label,key,v,ph="",max=1200)=>`<label class="field">${label}<textarea name="${key}" maxlength="${max}" rows="3" placeholder="${e(ph)}">${e(v)}</textarea></label>`;
    const warn=msg=>{const node=$("formNotice");if(node){node.textContent=msg;node.scrollIntoView({block:"nearest"})}};
    const finish=(msg,previous)=>{if(!save()){warn("저장 공간을 확인해 주세요.");return}sheet.close();sync();render(previous);toast(msg)};
    let active="viewStatus",home=active,identity=null, specSection="wein", filters={}, jobFilter="", jobStatus="all", jobSort="recommend", maxJobs=5;
    const fresh=(sec="wein")=>({q:"",kind:sec==="cert"?"certificate":"all",saved:false,status:"all",include:false,matchStudent:false,sort:"recommend",limit:8});
    const filter=()=>filters[specSection]??=fresh(specSection);
    const searchIcon=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>`;
    const refreshIcon=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
    function form(title,body,onSave,action="저장하기"){
      sheet.innerHTML=`<form id="lifeForm"><div class="lifeHeading"><h2 id="sheetLabel">${e(title)}</h2><button type="button" data-close aria-label="닫기" class="x-btn">×</button></div>
        ${body}<div role="alert" id="formNotice"></div><button type="submit" class="primary">${e(action)}</button></form>`;
      const f=$("lifeForm");
      f.onsubmit=ev=>{
        ev.preventDefault(); const values=Object.fromEntries(new FormData(f));
        for(const key of Object.keys(values))values[key]=values[key].trim();
        onSave(values);
      };
      if(!sheet.open)sheet.showModal();
      sheet.scrollTop=0;
      return f;
    }
    function show(page){
      active=page;
      if(pages.includes(page))home=page;
      $("toolBack").hidden=pages.includes(page);
      document.querySelectorAll(".nav-tab").forEach(node=>{
        const main=pages.includes(page)&&node.dataset.tab===page;
        node.classList.toggle("active",main);
        if(main)node.setAttribute("aria-current","page");else node.removeAttribute("aria-current");
      });
      if(menu.open)menu.close();if(sheet.open)sheet.close();
      draw(metrics());
    }
    function draw(m){
      const s=S(),p=s.profile;
      if(identity!==s){filters={};jobFilter="";jobStatus="all";jobSort="recommend";maxJobs=5;identity=s}
      if(active==="viewStatus")graduation(p,m);
      if(active==="viewSpec")catalog();
      if(active==="viewCareer")career();
    }
    const years=Object.keys(D.bulletins).sort().reverse();
    if($("studyYear")){
      $("studyYear").replaceChildren(...years.map(y=>new Option(y+" 입학",y)),new Option("기타 연도","manual"));
      $("studyYear").onchange=ev=>{
        const s=S();s.profile.entryYear=ev.target.value;s.profile.entryYearConfirmed=true;clearJob();save();render();
      };
    }
    const keys=["total","major","liberal","design","msc","engCourses"];
    function graduation(p,m){
      if(!$("studyMain")||!$("studyBar"))return;
      const plan=loadPlan(S()), rule=m.rule, verified=rule.verified||rule.personal;
      const report=L.semester(p,verified?rule:null,plan);
      const {base,after,terms,required,deficits}=report;
      const manualPlan=!plan.courses?.length?Math.max(0,Number(p.planCred)||0):0;
      const gained=report.gained+manualPlan;
      const displayTotal=Math.round((after.total+manualPlan)*10)/10;
      const remain=report.remain!=null?Math.max(0,Math.round((report.remain-manualPlan)*10)/10):null;
      const code=C.entry(p);
      if($("studyYear"))$("studyYear").value=code;
      const row=C.yearly(p)?.majors?.[C.catalogName(p)];
      const cv=keys.filter(k=>k!=="total"&&rule[k]>0);
      const track=(k)=>{
        const a=ratio(base[k],rule[k]),b=ratio(k==="total"?displayTotal:after[k],rule[k]);
        return `<div class="lifeTrack"><i style="width:${a}%"></i><b style="width:${Math.max(0,b-a)}%"></b></div>`;
      };
      const compare=verified?`<strong>${displayTotal}</strong> / ${rule.total} 학점`:`<strong>${displayTotal}</strong> 학점`;
      const bulletinUrl=C.safeLink(rule.source)||"https://www.konkuk.ac.kr/konkuk/index.do";
      const bulletinLabel=rule.source?`${code} 요람`:"요람";
      $("studyMain").innerHTML=`<div class="studyMainTop">${btn("profile",(p.department||"소속 선택")+"  ›","myMajor")}<a class="study-bulletin-link" href="${e(bulletinUrl)}" target="_blank" rel="noopener noreferrer">${e(bulletinLabel)} ↗</a></div>
        <h3>${gained?"계획 반영 후":"현재까지 이수"}</h3>
        <div class="heroValue">${compare}</div>
        <p>${!verified?"이수 목표를 확인해 주세요":remain?"최소 "+remain+"학점 더 필요":"학점 외 요건도 확인하세요"}</p>`;
      $("studyBar").innerHTML=`${verified?track("total"):""}
        <div class="flexLine"><span>취득 ${base.total} · 계획 +${gained}</span>
          <button type="button" id="btnOpenCourseEditor" class="heroBtn">학점 · 과목 수기 수정 ›</button></div>`;
      if($("btnOpenCourseEditor"))$("btnOpenCourseEditor").onclick=()=>{
        if(typeof window.openKuCourseEditor==="function")window.openKuCourseEditor();
      };
      if($("homeKu"))KUAvatar.render($("homeKu"),p.college||"공과대학",m.level);
      const dr=rule.verified&&row?.breakdown;
      const breakdown=dr?[["common","기초·심화교양"],["basic","기초교양"],["advanced","심화교양"],["designatedRequired","지정교양필수"],["designated","지정교양"],["majorRequired","전공필수"],["majorElective","전공선택"],["foundation","반교"],["majorFoundation","전공기초"],["majorCombined","전필·전선"]]
        .filter(([k])=>dr[k]!=null).map(([k,t])=>t+" "+dr[k]).join(" · "):"";
      const hint=remain==null?"학번별 기준 또는 개인 목표를 설정해 주세요.":remain===0?"계산에 포함한 학점 기준을 충족했어요. 다른 졸업요건도 확인하세요.":`계획 이후 학기당 ${plan.load}학점 기준으로 최소 ${terms}학기가 더 필요해요.`;
      const goalCopy=required==null?remain===0&&report.nextGpa!=null?(report.nextGpa>=report.target?"목표 평점에 도달했어요.":"목표 평점에 도달하려면 추가 수강을 고려하세요."):"":required>4.5?"남은 학점만으로는 목표 평점에 닿기 어려워요.":required<=0?"나머지 과목을 모두 이수하면 목표 평점을 넘어요.":`남은 ${remain}학점 평균 <b>${(Math.ceil(required*100-1e-7)/100).toFixed(2)}</b> 이상이면 목표 ${Number(report.target).toFixed(2)}에 도달해요.`;
      const notice=rule.personal?"직접 설정한 목표":rule.verified?rule.basis:"학과별 수치 미확인";
      const entries=plan.courses.map((item,i)=>`<button class="planRow" type="button" data-act="course" data-id="${i}">
        <span><b>${e(item.title)}</b><small>${e(L.kinds[item.kind])}${item.english?" · 영어":""}${item.repeat?" · 기취득":""} · ${item.credits}학점</small></span><b>${e(item.mark)}　›</b></button>`).join("");
      const fallbackYear=(!p.entryYear&&!p.entryYearConfirmed)?`<p class="alertBox">입학 연도 미설정으로 2023년을 미리 보고 있어요. ${btn("profile","학번 확인")}</p>`:"";
      if($("statusCurrGpa"))$("statusCurrGpa").textContent=report.currentGpa!=null?report.currentGpa.toFixed(2):Number(p.gpa||0).toFixed(2);
      if($("statusTermGpa"))$("statusTermGpa").textContent=report.termGpa!=null?report.termGpa.toFixed(2):(p.expectedTermGpa!=null&&p.expectedTermGpa!==""?Number(p.expectedTermGpa).toFixed(2):"-");
      if($("statusCumGpa"))$("statusCumGpa").textContent=report.nextGpa!=null?report.nextGpa.toFixed(2):Number(p.gpa||0).toFixed(2);
      if(!$("studyContent"))return;
      $("studyContent").innerHTML=`
        ${fallbackYear}
        <div class="metricsRow">
          <div><small>현재 평점</small><b>${fmt(report.currentGpa)}</b></div>
          <div><small>학기 예상 평점</small><b id="predictedTerm">${fmt(report.termGpa)}</b></div>
          <div><small>누적 예상 평점</small><b id="predictedGpa">${fmt(report.nextGpa)}</b></div>
        </div>
        <section class="lifeCard">
          <div class="flexLine"><h3>수강 계획</h3>${btn("base",base.total?"기이수 성적 수정":"기이수 성적 입력")}</div>
          <p class="miniCopy">${plan.courses.length?`수강 ${report.attempted}학점 · 취득 예상 ${gained}학점`:"예상 등급을 넣어 학기와 누적 평점을 계산해 보세요."}</p>
          ${entries}
          <div class="planBtnRow">
            ${btn("course","＋ 과목 추가","primary")}
            ${btn("ocrTranscript","📷 성적표 사진","secondary")}
          </div>
          <div class="flexLine forecastFoot"><span>${p.graded==null?"평점 계산에 취득학점 사용":"기존 평점 반영 "+p.graded+"학점"}</span>${btn("plan","목표 "+Number(report.target).toFixed(2)+" 수정")}</div>
          ${verified?`<p class="softNote">${hint} ${goalCopy}</p>`:""}
        </section>
        <section class="lifeCard">
          <div class="flexLine"><h3>이수 현황</h3>${link(rule.source,"요람 원문")}</div>
          <p class="miniCopy">${e(notice)}${verified?" · 계획 포함":""}</p>
          ${C.yearly(p)?btn("annualMajor","요람 전공 · "+C.catalogName(p)+" 변경 ›"):""}
          ${rule.verified&&row.mode==="심화전공"?'<p class="miniCopy">심화전공 선택을 가정합니다. 선발 연도와 이수 과정별 기준은 별도로 확인하세요.</p>':""}
          ${verified?cv.map(k=>`<div class="progressBlock"><div class="flexLine"><span>${L.names[k]} <b>${after[k]}</b> / ${rule[k]}</span><small>${deficits[k]?deficits[k]+(k==="engCourses"?"과목":"학점")+" 부족":"목표 충족"}</small></div>${track(k)}</div>`).join(""):`<p class="softNote">이 연도의 해당 전공은 확인된 최저학점이 없어요. 요람을 확인한 뒤 직접 기준을 설정하세요.</p>`}
          ${deficits.engCourses?`<p class="miniCopy">전공 영어강의 ${deficits.engCourses}과목을 추가로 이수해야 해요.</p>`:""}
          ${breakdown?`<p class="miniCopy">${e(breakdown)}</p>`:""}
          ${rule.verified&&row.isAbeek?`<p class="miniCopy">설계 및 MSC는 총학점에 한 번만 합산해요.</p>`:""}
          ${row?.note?`<p class="softNote">${e(row.note)}</p>`:""}
          ${row?`<div class="flexLine">${link(row.abeekUrl,"인증 요건")}${link(row.revisionUrl,"학부 개정 안내")}${link(C.yearly(p)?.englishUrl,"영어강의 기준")}</div>`:""}
          ${rule.verified&&row.engCourses==null?'<p class="miniCopy">영어강의 기준은 요람에서 확인하세요.</p>':""}
          <div class="flexLine spaceTop">${btn("goals","이수 목표 직접 설정 ›")}${link(guide,"학사 가이드")}</div>
        </section>
        <details class="lifeCard fine"><summary>계산 기준과 확인할 항목</summary>
          <p>평점은 4.5 만점의 학점 가중평균입니다. 기존 평점이 반올림된 경우 학교 값과 차이가 있어요. P는 취득학점에만, F는 평점에만 포함하고 N은 모두 제외합니다. 중복 수강은 기취득으로 표시하세요.</p>
          <p>전공과 설계 중 큰 부족분에 교양과 MSC 중 큰 부족분을 더하고, 총학점 부족분과 비교해 더 큰 값으로 최소 학기를 계산합니다. 남은 학점이 모두 평점 산정 과목이라고 가정합니다. 과목 개설, 선수 과목, 인정 구분과 전공필수·졸업시험·논문·졸업인증 등은 학교에서 별도 확인하세요. 졸업 판정용이 아닙니다.</p>
          <p>수강 계획은 학과와 입학 연도별로 보관합니다. 예상 성적은 실제 상태창과 취업 점수에 합산하지 않습니다.</p>
        </details>
        <div id="homeNoticeWidget"></div>`;
      if(window.KUNotices && $("homeNoticeWidget")){
        const snap=window.KU_DATA?.notices;
        if(snap?.items?.length && !$("homeNoticeWidget").children.length){
          const items=snap.items.slice(0,3);
          const catCls={"학사":"cat-haksa","장학":"cat-janghak","취창업":"cat-career","국제":"cat-global","학생":"cat-student","일반":"cat-general","도서관":"cat-library","현장실습":"cat-field","eCampus":"cat-ecampus"};
          $("homeNoticeWidget").innerHTML=`<section class="lifeCard notice-widget">
            <div class="list-header">
              <div class="list-header-title"><h3>건국대 최근 공지</h3><span class="count-pill">${snap.items.length}건</span></div>
              ${open("viewNotices","전체 보기 ›","plain")}
            </div>
            <div class="notice-widget-list">${items.map(it=>`<a class="notice-widget-row" href="${e(C.safeLink(it.url))}" target="_blank" rel="noopener noreferrer">
              <div class="nc-head"><span class="uni-cat-badge ${catCls[it.category]||"cat-general"}">${e(it.category)}</span><span class="uni-date">${e(date(it.published_at)||"날짜 확인")}</span></div>
              <strong class="notice-widget-title">${e(it.title)}</strong>
              ${it.summary_lines?.[0]?`<span class="notice-widget-sub">${e(it.summary_lines[0])}</span>`:""}
            </a>`).join("")}</div>
          </section>`;
        }
      }
    }
    function updatePlan(change,msg){
      const s=S(); s.semesters||={};
      s.semesters[regKey(s.profile)]={...loadPlan(s),...change};
      finish(msg);
    }
    function baseline(){
      const s=S(),p=s.profile,r=metrics().rule;
      form("기이수 성적",`<p class="miniCopy">성적증명서에 있는 누적 값만 입력하세요. 상태창과 함께 저장돼요.</p>
        ${btn("ocrTranscript","📷 성적조회 사진으로 자동 입력","secondary")}
        <div class="pair">
          ${num("총 취득학점","totalCred",p.totalCred,300,0,0.5)}
          ${num("현재 평점 / 4.5","gpa",p.gpa,4.5,0,0.01)}
          ${num("전공","majorCred",p.majorCred,260,0,0.5)}
          ${num("교양","liberalCred",p.liberalCred,150,0,0.5)}
          ${r.isAbeek?num("전공 중 설계","designCred",p.designCred,80,0,0.5)+num("MSC","mscCred",p.mscCred,100,0,0.5):""}
          ${num("전공 영어강의 수","engCourses",p.engCourses,50)}
          ${num("평점 반영학점","graded",p.graded??"",400,0,0.5,false)}
        </div>
        <p class="miniCopy">평점 반영학점은 P·N을 빼고 F를 포함한 학점이에요. 비우면 총 취득학점으로 계산해요.</p>`,v=>{
        const {graded,...rest}=v;
        const a=Object.fromEntries(Object.entries(rest).map(([k,t])=>[k,+t]));
        if(a.majorCred+a.liberalCred>a.totalCred||a.designCred>a.majorCred||a.mscCred>a.totalCred)return warn("전공과 교양 합계, 설계와 MSC 학점을 확인하세요.");
        if((graded===""?!a.totalCred:!+graded)&&a.gpa)return warn("평점 계산에 반영된 학점을 입력해 주세요.");
        Object.assign(p,a,{graded:graded===""?null:+graded,otherCred:a.totalCred-a.majorCred-a.liberalCred,studySource:"totals"}); clearJob();finish("현재 성적을 저장했어요.");
      });
    }
    function goal(){
      const a=loadPlan(S());
      form("목표 설정",`<div class="pair">${num("졸업 목표 평점","goal",a.goal,4.5,0.01,0.01)}${num("이후 학기당 학점","load",a.load,30,1)}</div><p class="miniCopy">이번 계획에 없는 남은 학점을 기준으로 계산해요. 본인의 수강 가능 학점을 확인하세요.</p>`,v=>updatePlan({goal:+v.goal,load:+v.load},"예상 학기를 다시 계산했어요."));
    }
    function course(id){
      const courses=[...loadPlan(S()).courses], item=courses[id]||{};
      const f=form(id===""?"예상 과목 추가":"예상 과목 수정",`
        ${field("과목명","title",item.title,"예시 · 토질역학",true,64)}
        ${select("이수 구분","kind",L.kinds,item.kind||"major")}
        <div class="pair">${num("학점","credits",item.credits??3,30,0.5,0.5)}${select("예상 등급","mark",Object.fromEntries(Object.keys(L.marks).map(m=>[m,m])),item.mark||"A")}</div>
        <label class="tick"><input type="checkbox" name="english" ${item.english?"checked":""}> 전공 영어강의</label>
        <label class="tick"><input type="checkbox" name="repeat" ${item.repeat?"checked":""}> 이미 취득한 과목을 중복 수강해요</label>
        <p class="miniCopy">기취득 과목은 취득학점을 더하지 않아요. 평점에는 기존 과목과 새 과목을 함께 반영해요.</p>
        ${id!==""?btn("dropCourse","계획에서 삭제","danger",id):""}`,v=>{
          if(!v.title)return warn("과목명을 입력하세요.");
          const data={title:v.title,kind:v.kind,credits:+v.credits,mark:v.mark,english:!!v.english,repeat:!!v.repeat};
          if(id==="")courses.push(data);else courses[+id]=data;
          updatePlan({courses},"수강 계획을 반영했어요.");
        },"계획에 반영");
      const set=()=>{const box=f.elements.english;box.disabled=!["major","design"].includes(f.elements.kind.value);if(box.disabled)box.checked=false};
      f.elements.kind.onchange=set;set();
    }
    function school(){
      return D.wein.items.map(item=>({...item,format:item.kind,kind:"wein"}));
    }
    const jobs=()=>D.careers.jobs.map(i=>({...i,kind:"job"}));
    const certs=()=>D.careers.certificates.map(i=>({...i,kind:"certificate"}));
    function outside(){
      return C.feed().items.filter(i=>["contest","recruit"].includes(i.type)).map(i=>({...i,
        kind:i.type==="contest"?"contest":(i.source?.includes("대외활동")?"activity":/인턴|실습|intern/i.test(i.title+i.source)?"intern":"activity"),
        summary:Array.isArray(i.summary)?i.summary.join(" · "):i.summary
      }));
    }
    const allSources=()=>[...outside(),...certs(),...school(),...jobs()];
    const resolve=id=>S().tracked?.[id]||allSources().find(i=>i.id===id)||(S().jobTarget?.id===id?S().jobTarget:null);
    const expired=r=>r.deadline&&r.deadline<L.today() || !r.deadline&&r.endsOn&&r.endsOn<L.today();
    function ddayInfo(row){
      if(row.kind==="certificate")return {text:row.source==="Q-Net"?"국가자격":"공인·민간",tone:"cert"};
      if(row.format==="catalog")return {text:"연간 안내",tone:"neutral"};
      if(expired(row))return {text:"마감"+(row.deadline||row.endsOn?" "+short(row.deadline||row.endsOn):""),tone:"closed"};
      if(row.opensOn>L.today())return {text:short(row.opensOn)+" 예정",tone:"soon"};
      if(!row.deadline)return {text:row.rolling?"채용 시 마감":"상시·원문확인",tone:row.rolling?"open":"neutral"};
      const delta=Math.round((Date.parse(row.deadline)-Date.parse(L.today()))/86400000);
      if(delta<=0)return {text:"오늘 마감",tone:"urgent"};
      if(delta<=3)return {text:"D-"+delta,tone:"urgent"};
      if(delta<=7)return {text:"D-"+delta,tone:"soon"};
      return {text:"D-"+delta,tone:"open"};
    }
    function timing(row){
      if(row.format==="catalog")return "연간 안내";
      if(row.kind==="certificate")return "시험 일정 ↗";
      if(expired(row))return "마감 "+short(row.deadline||row.endsOn);
      if(row.opensOn>L.today())return short(row.opensOn)+" 접수 시작";
      if(!row.deadline)return row.rolling?"채용 시 마감":"일정 확인";
      const delta=Math.round((Date.parse(row.deadline)-Date.parse(L.today()))/86400000);
      return (delta?"D-"+delta:"오늘 마감")+" · "+short(row.deadline);
    }
    const MAJOR_DOMAIN_CLUSTERS=[
      ["토목","건설","수자원","상하수도","지반","하천","토질","측량","배수","교량","도로","구조","시공","인프라","플랜트","수처리","GIS","BIM","CAD","설계","조경","건축","환경","안전","토목기사","수질"],
      ["컴퓨터","소프트웨어","백엔드","프론트엔드","서버","개발","API","DB","SQL","Java","Spring","Python","AI","ML","데이터","알고리즘","클라우드","보안","네트워크","인프라","임베디드"],
      ["전기","전자","반도체","회로","전력","제어","설비","통신","배터리","자동화","PLC","하드웨어","펌웨어"],
      ["기계","항공","자동차","조선","열유체","공정","제조","생산","품질","CAD","설계","로봇","메카트로닉스"],
      ["화학","화공","소재","바이오","제약","고분자","배터리","에너지","촉매","공정","품질","분석","실험","연구"],
      ["경영","마케팅","영업","기획","브랜드","광고","홍보","재무","회계","금융","인사","HR","전략","물류","유통","MD","무역","이커머스","사무","CRM","SNS"],
      ["디자인","시각","그래픽","영상","편집","콘텐츠","UX","UI","Figma","브랜딩","일러스트","공간","패션","미디어"],
      ["동물","수의","축산","바이오","생명","식품","농업","스마트팜","작물","생태","환경","미생물"],
      ["교육","교사","강사","학습","멘토링","상담","심리","아동","복지"]
    ];
    function majorMatchMeta(){
      const p=S().profile, dept=p.department||"", info=D.majors[dept]||{};
      const coreTerms=[...new Set([
        ...(info.keywords||[]),
        ...String(info.track||"").split(/[\s·,/|&]+/).filter(w=>w.length>1),
        ...dept.replace(/(학부|학과|전공|대학)$/,"").split(/[\s·,/|&]+/).filter(w=>w.length>1)
      ])];
      const relatedTerms=[...new Set(
        MAJOR_DOMAIN_CLUSTERS
          .filter(cluster=>coreTerms.some(k=>cluster.some(c=>L.has(k,c)||L.has(c,k))))
          .flat()
      )].filter(w=>!coreTerms.some(k=>L.has(k,w)));
      return {coreTerms,relatedTerms};
    }
    function affinity(item){
      const {coreTerms,relatedTerms}=majorMatchMeta();
      const title=String(item.title||"");
      const tags=(item.tags||[]).join(" ");
      const body=[item.summary||"",item.description||""].join(" ");
      let score=0;
      for(const k of coreTerms){
        if(L.has(title,k))score+=8;
        else if(L.has(tags,k))score+=4;
        else if(L.has(body,k))score+=2;
      }
      for(const r of relatedTerms){
        if(L.has(title,r))score+=3;
        else if(L.has(tags,r))score+=1;
      }
      if(/석사\s*이상|박사\s*이상|석·?박사/.test(title+" "+body) && !/석사|박사|대학원/.test(S().profile.grade||"")){
        score-=3;
      }
      return score;
    }
    function resultBadge(obj){
      const exp=S().experiences.find(r=>r.sourceRecord===obj.id);
      return exp?`<span class="token cat-exp">${e(exp.id)}</span>`:"";
    }
    function itemCard(o,careerItem=false){
      const rec=S().tracked?.[o.id], isClosed=expired(o), kind=o.kind, info=kind==="wein";
      const tag=info?(o.category||"비교과"):L.labels[kind], isCert=kind==="certificate";
      const badge=ddayInfo(o);
      const org=o.organizer||o.organization||o.source||"직접 등록";
      const orgRedundant=org && o.title?.startsWith("["+org+"]");
      const metaParts=[
        !orgRedundant?org:"",
        info?o.season:"",
        info&&o.grades?.length&&o.grades.length<4?o.grades.join("·")+"학년":"",
        info&&o.mileage?"KUM "+o.mileage:"",
        info?o.certification:"",
        o.department?"대상 "+o.department:"",
        o.startsOn?date(o.startsOn)+(o.endsOn&&o.endsOn!==o.startsOn?"~"+short(o.endsOn):""):"",
        o.deadline&&!isClosed?(o.opensOn?short(o.opensOn)+"~"+short(o.deadline):short(o.deadline)+" 마감"):""
      ].filter(Boolean);
      const age=kind==="contest"||kind==="intern"||kind==="activity"?C.ageCheck(S().profile,o):null;
      const tags=(o.tags||[]).filter(t=>t!==tag).slice(0,3);
      const srcLink=link(o.url,isCert?"종목·시험 정보":info?"학교 공지":"공고 원문");
      const canOpen=!isClosed&&!o.practice&&age!=="no";
      const dest=o.applyUrl||(isCert||!info?o.url:D.wein.portal);
      const label=info?(o.applyLabel||"위인전 이동"):isCert?"시험·접수 안내":o.applyUrl?"지원 페이지":"원문 보기";
      const fmtText=info&&o.format==="catalog"?"핸드북 보기":info?"학교 공지":"공고 원문";
      const isPicked=careerItem&&S().jobTarget?.id===o.id;
      const footer=careerItem
        ?`<div class="nc-footer">
            <div class="itemActions career-actions">
              ${btn("pickJob",isPicked?"✓ 선택한 목표":"내 기록으로 분석",isPicked?"primary wide is-picked":"primary wide",o.id)}
              ${btn("record",rec?"결과 수정":"지원 기록","secondary",o.id)}
            </div>
            <div class="flexLine footLinks">
              ${canOpen&&dest?link(dest,label):srcLink}
              ${canOpen&&o.url&&dest!==o.url?link(o.url,"모집공고"):""}
            </div>
          </div>`
        :`<div class="nc-footer">
            <div class="itemActions">
              ${btn("record",rec?"결과 수정":"관심·지원 기록","secondary",o.id)}
              ${canOpen&&dest?link(dest,label,"primary"):link(o.url,isCert?"종목·시험 정보":info?"학교 공지":"공고 원문","secondary")}
            </div>
            <div class="flexLine footLinks">
              ${canOpen&&o.url&&dest!==o.url?link(o.url,fmtText):""}
              ${o.url&&!isClosed?btn("quest",window.KUNotices.hasQuest(S(),o)?"퀘스트 보기":"＋ 퀘스트","plain",o.id):""}
              ${kind==="job"?btn("pickJob","준비도 분석","plain",o.id):""}
            </div>
          </div>`;
      const aff=careerItem?affinity(o):0;
      const majorFitBadge=careerItem&&aff>=6?`<span class="token major-fit-badge">전공 연관</span>`:"";
      return `<article class="lifeCard listing notice-card ${isClosed?"is-closed":""}" data-entry="${e(o.id)}">
        <div class="nc-head">
          <div class="nc-badges">
            <span class="token cat-${e(kind)}">${e(tag)}</span>
            ${majorFitBadge}
            ${rec?`<b class="savedState">${e(rec.status)}</b>${resultBadge(o)}`:""}
          </div>
          <span class="dday-pill tone-${badge.tone}">${e(badge.text)}</span>
        </div>
        <h3 class="nc-title">${e(o.title)}</h3>
        ${metaParts.length?`<div class="nc-meta">${metaParts.map(p=>`<span>${e(p)}</span>`).join('<span class="meta-dot">·</span>')}</div>`:""}
        ${o.summary?`<p class="itemBody nc-summary">${e(o.summary)}</p>`:""}
        ${age==="no"||age==="check"||age==="yes"?`<span class="nc-age-chip">${age==="no"?"연령 범위 밖":age==="check"?"나이 기준일 확인 필요":"연령 조건 부합"} · 세부 자격 원문 확인</span>`:""}
        ${tags.length?`<div class="wordTags">${tags.map(t=>`<span>#${e(t)}</span>`).join("")}</div>`:""}
        ${rec&&(rec.result||rec.appliedOn)?`<p class="softNote">${rec.appliedOn?"지원일 "+date(rec.appliedOn)+" · ":""}${e(rec.result)}</p>`:""}
        ${footer}
      </article>`;
    }
    function catalog(){
      const wein=specSection==="wein",f=filter(),target=$("viewSpec");
      const student=S().profile, year=parseInt(student.grade,10);
      const showStudent=wein&&!f.saved;
      const directory={contest:["https://linkareer.com/list/contest","공모전"],intern:["https://linkareer.com/list/intern","인턴"],activity:["https://linkareer.com/list/activity","대외활동"]}[f.kind];
      if($("viewWein"))$("viewWein").replaceChildren();
      const my=tracked(S()).filter(i=>(i.kind==="wein")===wein);
      const done=my.filter(i=>L.earned.has(i.status)||i.status==="최종 합격").length;
      const kinds=wein
        ?{all:"전체",notice:"회차별 공지",catalog:"연간 안내"}
        :(f.saved
          ?{all:"전체",certificate:"자격증",contest:"공모전",intern:"인턴",activity:"대외활동",job:"채용"}
          :{all:"전체",certificate:"자격증",contest:"공모전",intern:"인턴",activity:"대외활동"});
      const statuses=Object.fromEntries([...new Set(my.map(i=>i.status))].map(v=>[v,v]));
      if(!Object.hasOwn(statuses,f.status))f.status="all";
      const actions=Object.entries(kinds).map(([k,v])=>`<button type="button" data-act="category" data-id="${k}" aria-pressed="${k===f.kind}">${v}</button>`).join("");
      const art=wein?KUAvatar.growth(2):(KUAvatar.image(student.college||"공과대학")||KUAvatar.growth(4));
      target.innerHTML=`
        <div class="lifeHeading"><h2>스펙 관리</h2>${btn("manual","＋ 직접 등록","miniBtn")}</div>
        <div class="specSubTabs" role="tablist" aria-label="스펙 분류">
          <button type="button" role="tab" data-act="specTab" data-id="wein" aria-pressed="${wein}">비교과</button>
          <button type="button" role="tab" data-act="specTab" data-id="cert" aria-pressed="${!wein}">자격증</button>
        </div>
        <div class="hubBanner ${wein?"campusBlue":"specMint"}">
          <div><small>${wein?"건국대학교 · WE人傳":"자격증 · 대외활동"}</small>
          <h3>${wein?"위인전 비교과":`저장 ${my.length}건 · 성과 ${done}건`}</h3>
          ${wein?link(D.wein.portal,"위인전 바로가기","heroBtn"):open("viewExp",`경험로그 ${S().experiences.length}건 보기 ›`,"heroBtn")}</div>
          <img alt="" src="${art}"></div>
        <div class="segments">
          ${["찾아보기",(wein?"내 비교과 ":"지원·결과 ")+my.length].map((t,i)=>`<button type="button" data-act="mine" data-id="${i}" aria-pressed="${f.saved===!!i}">${t}</button>`).join("")}
        </div>
        <div class="list-toolbar">
          <div class="search-box">${searchIcon}<input id="listingSearch" type="search" class="lifeSearch" aria-label="프로그램 또는 공고 검색" value="${e(f.q)}" placeholder="${wein?"비교과 프로그램·운영 부서 검색":"자격증·공모전·인턴 검색"}"></div>
          <div class="chipStrip">${actions}</div>
          <div class="list-meta-bar">
            <strong id="listedCount" class="list-count-text"></strong>
            ${f.saved
              ?`<select id="trackStatus" class="sort-select" aria-label="결과별 보기">${opt({all:"모든 상태",...statuses},f.status)}</select>`
              :`<select id="listingSort" class="sort-select" aria-label="정렬 기준">${opt({recommend:"추천순",deadline:"마감임박순",title:"가나다순"},f.sort||"recommend")}</select>`}
          </div>
          ${showStudent||!f.saved?`<div class="list-meta-left">
            ${showStudent?`<label class="filter-pill"><input type="checkbox" id="matchStudent" ${f.matchStudent?"checked":""}> ${e(student.department)}${year?" · "+year+"학년":""}</label>`:""}
            ${!f.saved?`<label class="filter-pill"><input type="checkbox" id="closedCheck" ${f.include?"checked":""}> 마감 포함</label>`:""}
          </div>`:""}
          <div class="flexLine">
            <p class="list-caption">${f.saved?"완료 성과만 경험로그에 자동 반영돼요.":wein?`${date(D.wein.updatedAt)} 스냅샷 · 모집·이수는 위인전에서 확인`:`자격 ${date(D.careers.updatedAt)} · 대외공고 ${date(C.feed().updatedAt)} 기준`}</p>
            ${!wein&&!f.saved&&directory?`<a class="icon-pill-btn" target="_blank" rel="noopener noreferrer" href="${e(C.safeLink(directory[0]))}">${e(directory[1])} 전체 ↗</a>`:""}
          </div>
        </div>
        <div id="listingBody" class="lifeStack"></div>
        ${wein?open("viewNotices","건국대 공지사항 보기 ›","secondary"):""}`;
      $("listingSearch").oninput=ev=>{f.q=ev.target.value;f.limit=8;drawList()};
      if($("matchStudent"))$("matchStudent").onchange=ev=>{f.matchStudent=ev.target.checked;f.limit=8;drawList()};
      if($("closedCheck"))$("closedCheck").onchange=ev=>{f.include=ev.target.checked;f.limit=8;drawList()};
      if($("trackStatus"))$("trackStatus").onchange=ev=>{f.status=ev.target.value;f.limit=8;drawList()};
      if($("listingSort"))$("listingSort").onchange=ev=>{f.sort=ev.target.value;f.limit=8;drawList()};
      drawList();
    }
    function drawList(){
      const f=filter(),wein=specSection==="wein";
      let source=f.saved?tracked(S()).filter(i=>(i.kind==="wein")===wein):wein?school():[...outside(),...certs()];
      source=source.filter(i=>(f.kind==="all"||(wein?i.format:i.kind)===f.kind)
        &&(!f.q||L.norm(linkText(i)+" "+(i.result||"")+" "+(i.category||"")).includes(L.norm(f.q)))
        &&(!f.saved||f.status==="all"||i.status===f.status));
      if(!f.saved){
        if(wein&&f.matchStudent){
          const p=S().profile, year=parseInt(p.grade,10);
          source=source.filter(i=>(!i.department||i.department===p.department)&&(!year||!i.grades?.length||i.grades.map(Number).includes(year)));
        }
        source=source.filter(i=>(f.include||!expired(i))&&C.ageCheck(S().profile,i)!=="no");
        if(f.sort==="deadline"){
          source.sort((a,b)=>Number(!!expired(a))-Number(!!expired(b))||(a.deadline||"9999").localeCompare(b.deadline||"9999")||affinity(b)-affinity(a));
        }else if(f.sort==="title"){
          source.sort((a,b)=>Number(!!expired(a))-Number(!!expired(b))||(a.title||"").localeCompare(b.title||"","ko"));
        }else{
          source.sort((a,b)=>Number(!!expired(a))-Number(!!expired(b))||Number(a.format==="catalog")-Number(b.format==="catalog")||affinity(b)-affinity(a)||(a.deadline||"9999").localeCompare(b.deadline||"9999"));
        }
      }
      $("listedCount").textContent=source.length+"건";
      $("listingBody").innerHTML=source.length?source.slice(0,f.limit).map(i=>itemCard(i)).join("")+(source.length>f.limit?btn("more","더 보기 · "+(source.length-f.limit)+"건","secondary"):""):
        `<div class="lifeCard blank">${f.saved?"조건에 맞는 기록이 없어요. 관심 있는 활동을 저장해 보세요.":"검색어나 마감 포함 설정을 바꿔 보세요."}${btn("resetFilter","필터 초기화","plain")}</div>`;
    }
    function editRecord(id="",initialKind){
      const old=id?resolve(id):null;
      if(id&&!old)return toast("공고를 다시 선택해 주세요.");
      const s=S(),existing=s.tracked?.[id];
      const kind=old?.kind||initialKind||"contest",userAdded=!old||old.own;
      const choose=!old;
      const statusOpts=k=>Object.fromEntries(L.statusList[k].map(v=>[v,v]));
      const defaultStatusByKind={
        wein:"관심",certificate:"보유",activity:"활동 완료",council:"활동 완료",
        contest:"수상",intern:"근무 완료",job:"관심",club:"활동 완료",experience:"완료"
      };
      const phByKind={
        wein:["예시 · KU 커리어 로드맵 특강","예시 · 건국대 진로취업센터"],
        certificate:["예시 · 정보처리기사 / 토목기사 / SQLD","예시 · 한국산업인력공단 / 대한상공회의소"],
        activity:["예시 · 대학생 서포터즈·봉사·학회","예시 · 운영 단체·기관명"],
        council:["예시 · 공과대학 학생회 기획국장","예시 · 건국대학교 학생회"],
        contest:["예시 · K-water 빅데이터 공모전 우승","예시 · 주최 기관명"],
        intern:["예시 · 하계 IPP 현장실습 / 직무 인턴","예시 · 기업·기관명"],
        job:["예시 · 2027 신입 백엔드 개발자","예시 · 채용 기업명"],
        club:["예시 · 중앙 코딩 동아리 운영진","예시 · 동아리·학회명"],
        experience:["예시 · 캡스톤 프로젝트 / 교환학생 / 연구실","예시 · 소속·기관명 (선택)"]
      };
      const [titlePh,orgPh]=phByKind[kind]||["예시 · 활동 또는 자격증명","운영 기관"];
      const f=form(existing?"지원·활동 결과 수정":old?"관심·지원 기록":"스펙 · 경험 직접 등록",`
        ${choose?select("종류","kind",L.labels,kind):`<div><span class="token">${L.labels[kind]}</span> ${old?resultBadge(old):""}</div>`}
        ${userAdded?field("제목 (자격증·활동·대회명)","title",old?.title,titlePh,true)+field("직접 분류 (선택)","customLabel",old?.customLabel,"예: 해커톤, 봉사, 교환학생, 수상, 연구실")+field("기관 · 주최 · 소속 (선택)","organization",old?.organization,orgPh)+field("원문 주소 (선택)","url",old?.url,"https://",false,1300)+`<label class="field">접수·취득·마감일 (선택)<input type="date" name="deadline" value="${e(old?.deadline)}"></label>`:`<div><b>${e(old.title)}</b><p class="miniCopy">${link(old.url,"원문 보기")}</p></div>`}
        <div class="pair">${select("진행 상태","status",statusOpts(kind),existing?.status||(userAdded&&!old?defaultStatusByKind[kind]:"관심"))}
          <label class="field">취득·활동·지원일 (선택)<input type="date" name="appliedOn" max="${L.today()}" value="${e(existing?.appliedOn)}"></label></div>
        ${field("역할 · 기간 (선택)","role",existing?.role,"예: 팀장 · 2025.03~12 / 부회장")}
        ${memo("수상·성과·배운 점","result",existing?.result,"예: 대상 수상, 정확도 18% 개선, 행사 300명 운영 등 자유롭게 적어 두세요.")}
        <p class="softNote" id="statusHint"></p>
        ${existing?`<details class="fine"><summary>변경 이력 ${existing.history?.length||0}건</summary>${(existing.history||[]).map(h=>`<p>${date(h.date)} · ${e(h.status)}</p>`).join("")}</details>${btn("dropRecord","기록 삭제","danger",id)}`:""}`,v=>{
          if(userAdded&&!v.title)return warn("제목을 입력하세요.");
          if(v.url&&!C.safeLink(v.url))return warn("http 또는 https 원문 주소를 입력하세요.");
          const rec={...old,...v,id:id||"own-"+Date.now(),kind:v.kind||kind,own:userAdded,updated:Date.now()};
          if(rec.kind==="wein")rec.format||="notice";
          const prev=metrics().level;
          L.saveRecord(s,rec);
          if(s.jobTarget?.id===rec.id&&rec.own){
            const shared=s.jobPosting===formatJob(s.jobTarget);
            s.jobTarget={...s.jobTarget,title:rec.title,url:rec.url,organization:rec.organization,deadline:rec.deadline};
            if(shared)s.jobPosting=formatJob(s.jobTarget);
          }
          clearJob();
          if(active==="viewSpec"){
            const f=filter();
            if(f.saved&&f.status!=="all")f.status="all";
            if(userAdded&&!old)Object.assign(f,fresh(specSection),{saved:true,kind:"all"});
          }
          finish(L.earned.has(rec.status)?"저장하고 상태창·경험로그에 반영했어요.":"기록을 저장했어요.",prev);
        },"내 기록 저장");
      const status=f.elements.status;
      function hint(){
        $("statusHint").textContent=L.earned.has(status.value)?"완료·보유·수상 상태는 경험로그와 5대 스탯·레벨·AI 공략집에 바로 반영돼요.":
          existing&&L.earned.has(existing.status)?"완료 전 상태로 바꾸면 연결된 경험과 점수를 회수해요.":"이 기기에만 기록돼요. 자유롭게 메모하고 나중에 완료·수상 상태로 바꿀 수 있어요.";
      }
      if(choose)f.elements.kind.onchange=()=>{
        const k=f.elements.kind.value;
        status.innerHTML=opt(statusOpts(k),defaultStatusByKind[k]||"관심");
        const pair=phByKind[k]||["예시 · 활동 또는 자격증명","운영 기관"];
        if(f.elements.title)f.elements.title.placeholder=pair[0];
        if(f.elements.organization)f.elements.organization.placeholder=pair[1];
        hint();
      };
      status.onchange=hint;hint();
    }
    function addQuest(id){
      const item=resolve(id),s=S();if(!item)return;
      const key="custom_notice_"+id;
      if(window.KUNotices.hasQuest(s,item))return go("viewQuests");
      const quest={id:key,title:item.title,exp:250,category:L.labels[item.kind],theme:"mint",url:C.safeLink(item.url),desc:[item.organization||item.source,item.deadline?date(item.deadline)+" 마감":"세부 일정 원문 확인"].filter(Boolean).join(" · ")};
      if(!window.KUNotices.saveQuest(s,quest,save,toast))return;
      render();toast("퀘스트로 추가했어요.");
    }
    function orderedJobs(){
      return jobs().sort((a,b)=>Number(!!expired(a))-Number(!!expired(b))||affinity(b)-affinity(a)||(a.deadline||"9999").localeCompare(b.deadline||"9999"));
    }
    const formatJob=j=>[j.title,j.description||j.summary,(j.tags||[]).join(" · "),j.deadline?j.deadline+" 마감":"",j.url].filter(Boolean).join("\n");
    function targetJob(){
      const s=S();
      if(s.jobTarget)return s.jobTarget;
      return orderedJobs().find(j=>!expired(j)&&!j.practice&&!/석사|박사/.test(j.summary)&&affinity(j)>0)||{
        id:"major-role",kind:"job",title:(D.majors[s.profile.department]?.track||"관심 분야")+" 직무 탐색",
        tags:D.majors[s.profile.department]?.keywords||[],summary:"학과 키워드로 보는 연습용 직무",practice:true};
    }
    function pickJob(item){
      if(!item)return;
      const s=S();
      if(s.jobPosting.trim()&&s.jobPosting!==formatJob(item)&&s.jobPosting!==formatJob(s.jobTarget||{})&&
         s.sample==null && !confirm("AI 공략집에 입력한 공고를 선택한 직무로 변경할까요?"))return;
      s.jobTarget={...item};
      s.jobPosting=formatJob(item);
      clearJob();save();sync();render();go("viewCareer");
    }
    function directJob(){
      const last=S().jobTarget;
      form("공고 직접 입력",`<p class="miniCopy">원하는 모집공고를 열고 직무와 자격요건을 붙여 넣으세요. 저장된 공고는 주소만 입력해도 찾아요.</p>
        ${link(D.careers.portal,"모집공고")}
        ${field("공고 주소 (선택)","url",last?.own?last.url:"","https://linkareer.com/activity/…",false,1300)}
        ${field("기업 · 직무명","title",last?.own?last.title:"","예시 · 건설사 토목 설계")}
        ${field("핵심 역량 (쉼표로 구분)","tags",last?.own?last.tags?.join(", "):"","예시 · 구조, CAD, 시공")}
        ${memo("공고 내용","description",last?.own?last.description:"","주요 업무, 자격요건, 우대사항",8500)}`,v=>{
          if(v.url&&!C.safeLink(v.url))return warn("올바른 공고 주소를 입력하세요.");
          const known=v.url&&jobs().find(j=>j.url.split("?")[0]===v.url.split(/[?#]/)[0].replace(/\/$/,""));
          if(!known && !v.title)return warn("내장된 채용 공고에 없는 주소예요. 직무명과 관련 키워드도 입력하세요.");
          const j={...(known||{}),id:known?.id||"manual-job-"+Date.now(),own:!known,kind:"job",title:v.title||known.title,source:known?.source||"직접 입력",
            url:known?.url||v.url,description:v.description,tags:v.tags?v.tags.split(/[,，]/).map(x=>x.trim()).filter(Boolean).slice(0,12):known?.tags||[]};
          if(!L.keywords(j).direct.length)return warn("핵심 직무 키워드를 1개 이상 적어 주세요.");
          sheet.close();pickJob(j);
        },"이 공고로 계산");
    }
    function jobContext(){
      const s=S(),j=s.jobTarget;
      if(!j||formatJob(j)!==s.jobPosting)return "별도 목표 직무 점수 없음";
      const r=L.readiness(j,s);
      return JSON.stringify({role:j.title,score:r.total,parts:r.parts,match:r.exact,related:r.near,notFound:r.missing});
    }
    function career(){
      const s=S(),job=targetJob(),r=L.readiness(job,s);
      const exps=s.experiences;
      const hitText=[...r.exact,...r.near];
      const proof=hitText.map(t=>`<li><b>${e(t.word)}</b> · ${e(t.ids.join(", "))} <span>${r.exact.includes(t)?"공고 일치":"연관어"}</span></li>`).join("");
      const next=r.missing.length?"‘"+r.missing[0]+"’ 관련 활동 중 직접 맡은 일과 결과가 있다면 경험로그에 추가해 보세요.":!exps.length?"수료한 프로그램이나 프로젝트를 경험로그에 남겨 보세요.":r.quantified<2?"성과에 실제 기간·건수·개선율을 더해 보세요.":"직무와 연결된 경험을 AI 공략집에서 자기소개서 초안으로 바꿔 보세요.";
      $("viewCareer").innerHTML=`<div class="lifeHeading"><h2>취업 준비도</h2>${btn("directJob","공고 직접 입력","miniBtn")}</div>
        <section class="lifeCard">
          <div class="flexLine"><h3>내 기록으로 계산한 점수</h3>${open("viewExp","경험 "+exps.length+"건 ›")}</div>
          <p class="miniCopy">기준 공고: ${e(job.title)} · <b>${r.total}점</b> / 100</p>
          <p class="miniCopy">쿠준히 자체 기준이에요. 실제 채용 합격률이나 외부 공식 점수와는 달라요.</p>
          ${r.penalties?.length?`<div class="alertBox"><b>필수 요건 감점·상한 적용 (${r.rawTotal}점 → ${r.total}점)</b><br>${r.penalties.map(x=>`• ${e(x.reason)}`).join("<br>")}</div>`:""}
          ${r.parts.map(([title,n,max])=>`<div class="scoreLine"><span>${title}</span><div class="lifeTrack"><i style="width:${ratio(n,max)}%"></i></div><span><b>${n}</b> / ${max}</span></div>`).join("")}
          <div class="softNote">${e(next)}</div>
          <details class="fine" ${r.penalties?.length?"open":""}><summary>점수 근거와 계산식</summary>
            ${r.penalties?.length?`<ul class="proof">${r.penalties.map(x=>`<li><b>${e(x.label)}</b> · ${e(x.reason)}</li>`).join("")}</ul>`:""}
            ${proof?`<ul class="proof">${proof}</ul>`:"<p>공고와 연결되는 경험을 아직 찾지 못했어요.</p>"}
            ${r.missing.length?`<p>경험에서 찾지 못한 키워드 · ${e(r.missing.join(", "))}</p>`:""}
            <p>직무 연결 · 직무 특화 일치어당 10점, 범용 키워드(관리·분석·기획·연구·설계·기술·개발)당 6점(범용 최대 18점), 직무 연관어당 4점(최대 12), 연결된 경험당 4점(최대 8), 총 40점 한도.</p>
            <p>필수 요건 보정 · 석사/박사 학위(상한 55점·직무연결 -15점), 경력 필수(상한 60점·-12점), 전문면허 미보유(상한 58점·-12점), 명시적 어학 기준 미달(-6점)을 반영해요.</p>
            <p>활동 성과 · 자격증을 뺀 성과 기록 ${r.completed}건(건당 5, 최대 15), 숫자와 단위가 있는 기록 ${r.quantified}건(건당 3, 최대 6), 인턴·연구·종합설계 여부 4점.</p>
            <p>학업 · 평점 4.5에 12점, 전공 48학점에 8점을 비례 배정해 반올림해요. 자격·어학 · 자격증 ${r.certs}건(건당 5, 최대 10), 어학 성적 입력 시 5점.</p>
            <p>나이, 단순 지원 횟수, 예상 성적은 제외해요. 키워드가 일치해도 실력이나 자격이 검증된 것은 아니에요. 공고의 필수조건은 원문에서 확인하세요.</p>
          </details>
          <div class="itemActions">${btn("profileStats","내 스펙 수정","secondary")}${btn("playJob","AI 공략집 열기","primary")}</div>
          ${job.id!=="major-role"?`<div class="flexLine spaceTop">${btn("record",s.tracked?.[job.id]?"지원 결과 수정":"지원 기록 저장","plain",job.id)}${expired(job)?link(job.url,"마감 공고"):link(job.applyUrl||job.url,job.applyUrl?"지원하러 가기":"원문에서 지원")}</div>`:""}
        </section>
        <div class="lifeStack dense" id="careerJobs">
          <div class="list-header">
            <div class="list-header-title">
              <h3>모집공고</h3>
              <span class="count-pill" id="careerCount"></span>
            </div>
            <div class="list-header-actions">
              ${location.protocol==="file:"?"":`<button type="button" class="icon-pill-btn" data-act="reloadJobs">${refreshIcon}<span>새로고침</span></button>`}
              <a class="icon-pill-btn" target="_blank" rel="noopener noreferrer" href="${e(C.safeLink(D.careers.portal))}">전체 보기 ↗</a>
            </div>
          </div>
          <div class="list-toolbar">
            <div class="search-box">${searchIcon}<input class="lifeSearch" type="search" id="jobFilter" aria-label="모집공고 검색" placeholder="기업명, 직무 또는 공고 주소" value="${e(jobFilter)}"></div>
            <div class="chipStrip" role="group" aria-label="채용 상태 필터">
              ${Object.entries({all:"전체",open:"모집중",closed:"마감·실습"}).map(([k,v])=>`<button type="button" data-act="jobStatus" data-id="${k}" aria-pressed="${jobStatus===k}">${v}</button>`).join("")}
            </div>
            <div class="list-meta-bar">
              <p class="list-caption">${date(D.careers.updatedAt)} 스냅샷 · 마감 공고는 분석 실습용</p>
              <select id="jobSort" class="sort-select" aria-label="채용 공고 정렬">${opt({recommend:"추천순",deadline:"마감임박순"},jobSort)}</select>
            </div>
          </div>
        </div>
        <div id="careerItems" class="lifeStack"></div>`;
      $("jobFilter").oninput=ev=>{jobFilter=ev.target.value;maxJobs=5;drawJobs()};
      $("jobSort").onchange=ev=>{jobSort=ev.target.value;maxJobs=5;drawJobs()};
      drawJobs();
    }
    async function reloadJobs(button){
      button.disabled=true;button.innerHTML=`${refreshIcon}<span>확인 중…</span>`;
      try{
        const res=await fetch("data/careers.json",{cache:"no-store",signal:AbortSignal.timeout(12000)});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!Array.isArray(data.jobs)||!data.jobs.length||!Array.isArray(data.certificates)||
          ![...data.jobs,...data.certificates].every(j=>typeof j.id==="string"&&typeof j.title==="string"&&C.safeLink(j.url)&&Array.isArray(j.tags)))throw Error();
        D.careers=data;
        if(active==="viewCareer")career();
        toast("서버의 채용 목록을 불러왔어요.");
      }catch{toast("새 목록을 받지 못해 저장된 목록을 유지해요.")}
      finally{button.disabled=false;button.innerHTML=`${refreshIcon}<span>새로고침</span>`}
    }
    function drawJobs(){
      let items=orderedJobs().filter(j=>L.norm(linkText(j)+" "+j.url).includes(L.norm(jobFilter).split("?")[0]));
      if(jobStatus==="open")items=items.filter(j=>!expired(j));
      else if(jobStatus==="closed")items=items.filter(j=>expired(j));
      if(jobSort==="deadline"){
        items=[...items].sort((a,b)=>Number(!!expired(a))-Number(!!expired(b))||(a.deadline||"9999").localeCompare(b.deadline||"9999")||affinity(b)-affinity(a));
      }
      if($("careerCount"))$("careerCount").textContent=items.length+"건";
      $("careerItems").innerHTML=items.length?items.slice(0,maxJobs).map(j=>itemCard(j,true)).join("")+(items.length>maxJobs?btn("nextJobs","더 보기 · "+(items.length-maxJobs)+"건","secondary"):""):`<div class="lifeCard blank">일치하는 공고가 없어요. ${btn("directJob","공고 직접 입력")}</div>`;
    }
    function profileStats(goals){
      go("viewStatus");
      if(typeof window.openKuCourseEditor==="function")window.openKuCourseEditor();
      else if($("targetPanel")){$("targetPanel").open=goals;$("targetPanel").scrollIntoView({block:"start"});}
    }
    function annualMajor(){
      const p=S().profile,year=C.yearly(p);
      if(!year)return profileStats(true);
      const list=Object.keys(year.majors);
      const f=form("요람의 학과 선택",`<p class="miniCopy">${e(C.entry(p))}년 요람에 표기된 전공을 직접 선택하세요. 프로필 소속과 학과 공지는 바뀌지 않아요.</p>
        ${select("졸업 기준 전공","major",{"":"현재 소속과 동일",...Object.fromEntries(list.map(k=>[k,k]))},C.catalogName(p)===p.department?"":C.catalogName(p))}
        <p id="yearNote" class="softNote"></p>`,v=>{
          p.bulletinChoice={...p.bulletinChoice,[C.entry(p)+":"+p.department]:v.major};
          clearJob();finish("시뮬레이션 기준을 저장했어요.");
        });
      const note=()=>{const row=year.majors[f.elements.major.value||p.department];$("yearNote").textContent=row?`${row.mode||year.mode||"단일전공"} · 총 ${row.total} · 전공 ${row.major} · 교양 ${row.liberal}${row.isAbeek?" · 공학인증":""}`:"졸업요건은 직접 입력할 수 있어요."};
      f.elements.major.onchange=note;note();
    }
    $("openTools").onclick=()=>menu.showModal();
    document.addEventListener("click",evt=>{
      const b=evt.target.closest("button[data-act], button[data-open], button[data-close]");
      if(!b)return;
      const {act,id,open:dest}=b.dataset;
      if(b.hasAttribute("data-close")){b.closest("dialog")?.close();return}
      if(dest){go(dest);return}
      const s=S();
      switch(act){
        case "back":go(home);break;
        case "menu":menu.showModal();break;
        case "profile":menu.close();campus.openProfile();break;
        case "profileStats":profileStats(false);break;
        case "goals":profileStats(true);break;
        case "annualMajor":annualMajor();break;
        case "base":baseline();break;
        case "ocrTranscript":{
          const p=s.profile, r=metrics().rule;
          window.KUOcr?.openDialog({
            mode:"transcript",
            isAbeek:!!r.isAbeek,
            escape:e,
            toast,
            onApplyTranscript:(sum)=>{
              p.totalCred=sum.totalCred;
              p.majorCred=sum.majorCred;
              p.liberalCred=sum.liberalCred;
              p.otherCred=sum.otherCred;
              p.studySource="totals";
              p.majorGpa=null;
              p.gpa=sum.gpa;
              p.graded=sum.graded;
              if(r.isAbeek){p.designCred=sum.designCred;p.mscCred=sum.mscCred;}
              if(sum.engCourses>0)p.engCourses=sum.engCourses;
              clearJob();
              if(sheet.open)sheet.close();
              save();sync();render();
            }
          });
          break;
        }
        case "ocrPlan":{
          const r=metrics().rule;
          window.KUOcr?.openDialog({
            mode:"plan",
            isAbeek:!!r.isAbeek,
            escape:e,
            toast,
            onApplyPlan:(added)=>{
              const courses=[...loadPlan(s).courses,...added];
              s.semesters||={};
              s.semesters[regKey(s.profile)]={...loadPlan(s),courses};
              save();sync();render();
            }
          });
          break;
        }
        case "plan":goal();break;
        case "course":course(id);break;
        case "dropCourse":updatePlan({courses:loadPlan(s).courses.filter((_,i)=>i!==Number(id))},"과목을 제외했어요.");break;
        case "manual":editRecord("",specSection==="wein"?"wein":"certificate");break;
        case "specTab":specSection=id==="cert"?"cert":"wein";catalog();break;
        case "category":Object.assign(filter(),{kind:id,limit:8});catalog();break;
        case "mine":Object.assign(filter(),fresh(specSection),{saved:id==="1",...(id==="1"?{kind:"all"}:{})});catalog();break;
        case "resetFilter":Object.assign(filter(),fresh(specSection),{kind:"all"});catalog();break;
        case "record":editRecord(id);break;
        case "dropRecord":
          if(confirm("이 지원 기록과 연결된 경험을 지울까요?")){
            if(s.jobTarget?.id===id&&s.jobTarget.own){
              if(s.jobPosting===formatJob(s.jobTarget))s.jobPosting="";
              delete s.jobTarget;
            }
            delete s.tracked[id];s.experiences=s.experiences.filter(t=>t.sourceRecord!==id);
            clearJob();finish("기록을 삭제했어요.");
          }
          break;
        case "more":filter().limit+=8;drawList();break;
        case "quest":addQuest(id);break;
        case "reloadJobs":reloadJobs(b);break;
        case "jobStatus":jobStatus=id;maxJobs=5;career();break;
        case "nextJobs":maxJobs+=5;drawJobs();break;
        case "chooseJob":$("careerJobs").scrollIntoView({block:"start"});break;
        case "pickJob":pickJob(jobs().find(j=>j.id===id)||resolve(id));break;
        case "directJob":directJob();break;
        case "playJob":{
          const job=targetJob();
          if(s.jobPosting.trim()&&s.jobPosting!==formatJob(job)&&!confirm("AI 공략집의 기존 공고를 이 직무로 바꿀까요?"))return;
          if(s.jobPosting!==formatJob(job)){s.jobTarget=job;s.jobPosting=formatJob(job);clearJob();save();sync();render()}
          go("viewPlaybook");break;
        }
      }
    });
    return {show,draw,editRecord,jobContext,targetJob,setSpecTab(sec){specSection=sec==="cert"?"cert":"wein"}};
  }
  window.KUHub={connect};
})();
