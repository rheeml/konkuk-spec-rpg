(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const {majors,boards,extraDepartments,extraJobPostings,extraSampleStudents}=window.KU_DATA;
  const cols=[...new Set(Object.values(majors).map(m=>m.college))];
  const codes={"사회환경공학부":"civil_abeek","기계항공공학부":"mech_abeek","화학공학부":"chem_abeek","경영학과":"ku23_biz","전기전자공학부":"ku23_ee_abeek","컴퓨터공학부":"ku23_cse"};
  const legacy={cse_abeek:"컴퓨터공학부",ee_abeek:"전기전자공학부"};
  const code=major=>codes[major]||"ku_"+major;
  const majorOf=p=>Object.hasOwn(majors,p.department)?p.department:legacy[p.deptKey]||Object.keys(majors).find(n=>code(n)===p.deptKey)||"";
  const defaults={total:130,major:60,liberal:30,msc:0,design:0,engCourses:0,isAbeek:false};
  const rules={}, limits={total:300,major:260,liberal:150,msc:100,design:80,engCourses:50};
  const text={total:"총학점",major:"전공",liberal:"교양",msc:"MSC",design:"설계",engCourses:"영어강의"};
  const stages=["새싹 쿠","탐험가 쿠","도전자 쿠","전문가 쿠","마스터 쿠"];
  const storage={
    get(key){try{return localStorage.getItem(key)}catch{return null}},
    put(key,val){try{if(val===null)localStorage.removeItem(key);else localStorage.setItem(key,val);return true}catch{return false}}
  };
  function install(base,jobs) {
    for(const r of extraDepartments)base[r.key]=r;
    for(const j of extraJobPostings)jobs[j.id]=j.content;
    for(const [major,m] of Object.entries(majors)){
      const id=code(major);
      const template=base[id];
      const basis=id.startsWith("ku23_")?"2023 단일전공 기준":template?"기존 공학인증 예시":"개인 목표 예시";
      rules[major]=base[id]={...(template||defaults),label:m.college+" "+major,college:m.college,basis};
    }
  }
  const entry=p=>String(p.entryYear||"2023");
  const catalogName=p=>p.bulletinChoice?.[entry(p)+":"+majorOf(p)] || majorOf(p);
  const goalKey=p=>entry(p)+":"+majorOf(p)+(catalogName(p)===majorOf(p)?"":"@"+catalogName(p));
  const yearly=p=>window.KU_DATA.bulletins?.[entry(p)];
  function ruleFor(p,base){
    const name=majorOf(p),r=rules[name]||base[p.deptKey]||defaults;
    const row=yearly(p)?.majors?.[catalogName(p)];
    const key=goalKey(p);
    const goal=p.goals?.[key]||(entry(p)==="2023" && catalogName(p)===name?p.goals?.[name]:null);
    const source=row?.url||yearly(p)?.url;
    if(goal)return {...r,...goal,source,personal:true,isAbeek:!!(goal.design||goal.msc),basis:"직접 설정한 목표"};
    if(row?.total && row.major!=null && row.liberal!=null){
      const res={...r,...row,label:r.label,college:r.college,source,verified:true,
        sampleDesignCourses:row.sampleDesignCourses||"",breakdown:row.breakdown||null,
        basis:entry(p)+" 요람 · "+(row.mode||yearly(p).mode||"단일전공")+(row.isAbeek?" · 공학인증":"")};
      res.englishUnknown=row.engCourses==null;
      for(const k of ["engCourses","msc","design"])res[k]=row[k]??0;
      return res;
    }
    return {...r,...defaults,source,basis:"요람 수치 미확인 · 개인 목표 예시",breakdown:null};
  }
  const stage=level=>[3,6,10,15].filter(x=>level>=x).length+1;
  function ageText(p){
    if (!p.age) return "나이 미입력";
    return (p.ageType==="year"?"연나이 ":"만 ")+p.age+"세";
  }
  function estimate(p){
    if(!p.age)return null;
    const n=Number(p.age)-18;
    return Math.min(4,Math.max(1,n));
  }
  function ageHint(p) {
    if(!p.age)return "나이를 입력하면 예상 진로 단계와 연령 조건을 확인할 수 있어요.";
    const age=Number(p.age),year=p.ageType==="year";
    const possible=year?[age-1,age]:[age];
    const matches=possible.filter(a=>a>=19&&a<=34).length;
    const youth=matches===2||matches===1&&!year?"연령 범위 안":matches?"생일에 따라 경계":"연령 범위 밖";
    const n=parseInt(p.grade,10)||estimate(p);
    const tip=age>=25&&!p.grade?"직무 경험과 채용 요건 비교":n===1?"관심 직무 탐색":n===2?"소규모 팀 프로젝트":n===3?"인턴·공모전 준비":"직무 포트폴리오 완성";
    return `${ageText(p)} · ${p.grade||n+"학년 예상"} · ${tip}\n청년기본법 만 19~34세 ${youth}. 사업마다 기준이 달라요.`;
  }
  function note(r){
    return r.basis+" · "+Object.keys(text).filter(k=>r[k]).map(k=>text[k]+" "+r[k]+(k==="engCourses"?"과목":"")).join(" / ");
  }
  function trackQuest(p){
    const name=majorOf(p), m=majors[name];
    if(!m)return null;
    return {id:"major_"+name,category:m.track,title:m.task,
      desc:m.keywords.join(" · "),exp:300,theme:"mint"};
  }
  function ageCheck(p,item){
    if (item.ageMin==null&&item.ageMax==null)return "open";
    if (!p.age||!["full","year"].includes(item.ageType))return "check";
    const today=dateKR(), target=item.ageAsOf||today;
    const y=Number(today.slice(0,4)), n=Number(p.age);
    // All birthdays consistent with the input. Avoid rounding a boundary into a false rejection.
    const back=years=>{
      const d=new Date(today+'T00:00:00Z');
      const m=d.getUTCMonth(); d.setUTCFullYear(y-years);
      if(m!==d.getUTCMonth())d.setUTCDate(0);
      return d;
    };
    const earliest=back(n+1);earliest.setUTCDate(earliest.getUTCDate()+1);
    const born=p.ageType==='full'?[earliest.toISOString().slice(0,10),back(n).toISOString().slice(0,10)]
      :[(y-n)+'-01-01',(y-n)+'-12-31'];
    const ageAt=b=>Number(target.slice(0,4))-Number(b.slice(0,4))-
      Number(item.ageType==='full'&&target.slice(5,10)<b.slice(5,10));
    const lo=ageAt(born[1]),hi=ageAt(born[0]),min=item.ageMin??0,max=item.ageMax??120;
    if(hi<min)return 'no';
    if(lo>max)return item.ageException?'check':'no';
    return lo<min||hi>max?'check':'yes';
  }
  const kinds={all:"전체",contest:"공모전",recruit:"모집",school:"학교",department:"학과",policy:"청년정책"};
  const safeLink=s=>{try{const u=new URL(s);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:""}catch{return ""}};
  const dateKR=()=>new Date(Date.now()+32400000).toISOString().slice(0,10);
  let feed=window.KU_DATA.feed,category="all",feedQuery="",feedSort="recommend",count=8,preview=0,loading=false,loadNote="";
  const forProfile=p=>JSON.stringify([majorOf(p),p.age,p.ageType]);
  let personal=null;
  function matching(p,expired=false) {
    const name=majorOf(p), info=majors[name],today=dateKR();
    const output=[];
    const overlay=personal?.key===forProfile(p)?personal.items:null;
    const rows=new Map(feed.items.map(item=>[item.id,item]));
    for(const item of overlay||[]){
      const old=rows.get(item.id);
      const merged={...item};
      // Personal crawls may read fewer detail pages. Retain verified bounds for the same listing.
      if(old?.title===item.title && (!item.deadline || old.deadline===item.deadline)){
        if(!item.ageType && old.ageType){
          for(const k of ["ageMin","ageMax","ageType","ageAsOf","ageException"])merged[k]=old[k];
        }
        merged.deadline??=old.deadline;
      }
      rows.set(item.id,merged);
    }
    for(const i of rows.values()) {
      const departments=Array.isArray(i.departments)&&i.departments.length?i.departments:i.department?[i.department]:[];
      if(!i.id||!i.title||!safeLink(i.url)||!Object.hasOwn(kinds,i.type))continue;
      if(i.type==="department"&&!departments.length)continue;
      if(departments.length&&!departments.includes(name))continue;
      if(i.college&&i.college!==info?.college)continue;
      const age=ageCheck(p,i);
      const closed=!!(i.deadline&&i.deadline.slice(0,10)<today);
      if(age==="no"||closed&&!expired)continue;
      const tags=Array.isArray(i.tags)?i.tags:[];
      const label=[i.title,...tags].join(" ").toLowerCase();
      const hits=(info?.keywords||[]).filter(k=>k==="AI" ? /(^|[^a-z])ai([^a-z]|$)|인공지능/i.test(label) : label.includes(k.toLowerCase()));
      if($("focusMajor")?.checked && ["contest","recruit"].includes(i.type) && !departments.length &&
          !hits.length && !(overlay&&i.summaryMode==="openai"&&i.score>=70) && !label.includes(name.toLowerCase()) && !label.includes("건국대") &&
          !i.source?.includes("건국대") && !/전공 무관|전공무관|누구나/.test(label))continue;
      const score=overlay && i.summaryMode==="openai"?i.score:Math.min(100,Math.round((Number(i.score)||50)*0.6)+Math.min(hits.length*12,24)+(departments.length?25:0)+(age==="yes"?10:0)+10);
      output.push({...i,tags,hits,score,age,closed});
    }
    return output.sort((a,b)=>Number(a.closed)-Number(b.closed)||b.score-a.score||(b.publishedAt||"").localeCompare(a.publishedAt||""));
  }
  function context(p,m){
    const name=majorOf(p),info=majors[name];
    const recent=matching(p).sort((a,b)=>(b.publishedAt||"").localeCompare(a.publishedAt||""));
    const leading=["department","contest","recruit","school","policy"].map(kind=>recent.find(i=>i.type===kind)).filter(Boolean);
    const notices=[...new Set([...leading,...recent])].slice(0,5);
    return JSON.stringify({
      college:info?.college,entryYear:entry(p),department:name,creditMajor:catalogName(p),age:ageText(p),stageGuide:ageHint(p),
      track:info?.track,careerKeywords:info?.keywords,suggestedProject:info?.task,
      level:m.level,kuStage:stage(m.level),avatar:stages[stage(m.level)-1],creditBasis:m.rule.basis,
      notices:notices.map(i=>({title:i.title,deadline:i.deadline,source:i.source,tags:i.tags.slice(0,4)})),
      quests:m.allQuests.filter(q=>!m.finished?.[q.id]).slice(0,6).map(q=>q.title)
    });
  }
  function sample(index,jobs,engineering) {
    let s=engineering();
    if (index!=="engineering") {
      const {experiences,nextExpNum,jobId,presetName,...profile}=extraSampleStudents[Number(index)];
      s={...s,profile,experiences:JSON.parse(JSON.stringify(experiences)),nextExpNum,jobPosting:jobs[jobId]};
    }
    const p=s.profile;
    Object.assign(p,{entryYear:"2023",department:majorOf(p),age:22,ageType:"full",college:majors[majorOf(p)].college});
    s.sample=index;
    return s;
  }
  function connect({getState,save,render,metrics,go,toast,escape:esc,loadSample,sync,base}){
    const dialog=$("profileDialog"), dep=$("majorChoice"),col=$("collegeChoice"),age=$("ageInput"),unit=$("ageType");
    const year=$("profileYear"), grade=$("profileGrade");
    const GRADE_OPTIONS = ["1학년 1학기","1학년 2학기","2학년 1학기","2학년 2학기","3학년 1학기","3학년 2학기","4학년 1학기","4학년 2학기","5학년 1학기","5학년 2학기","6학년 1학기","6학년 2학기","휴학","졸업 준비"];
    const gradeList = $("inGrade") ? [...$("inGrade").options].map(o=>new Option(o.text,o.value)) : GRADE_OPTIONS.map(v=>new Option(v,v));
    grade.replaceChildren(new Option("나이로 추정",""),...gradeList);
    const years=Object.keys(window.KU_DATA.bulletins||{}).sort().reverse();
    year.replaceChildren(...years.map(y=>new Option(y+"학년도",y)),new Option("기타 · 직접 설정","manual"));
    const options=(node,values,selected)=>{
      node.replaceChildren(...values.map(v=>new Option(v,v)));
      if(values.includes(selected))node.value=selected;
    };
    function draft(){
      return {entryYear:year.value||"2023",department:dep.value,college:col.value,age:age.validity.valid?Number(age.value):null,ageType:unit.value,bulletinChoice:getState().profile.bulletinChoice,goals:getState().profile.goals};
    }
    function updateNote(){
      const p=draft(), info=majors[p.department];
      $("setupMascot").src=KUAvatar.image(col.value||"공과대학");
      $("saveProfile").disabled=!info;
      const n=$("profilePreview");
      if(!info){n.textContent="일치하는 학과가 없어요. 검색어를 줄여 보세요.";return;}
      n.innerHTML=`<strong>${esc(info.track)}</strong> · ${esc(info.keywords.slice(0,3).join(" · "))}<div>${esc(note(ruleFor(p,base)))}</div>`;
    }
    const normalized=s=>s.toLowerCase().replace(/\s/g,"");
    const matches=()=>Object.keys(majors).filter(n=>normalized(majors[n].college+" "+n).includes(normalized($("majorSearch").value)));
    function refreshChoices(selected=dep.value,preferred=col.value){
      const filtered=matches();
      options(col,cols.filter(c=>filtered.some(n=>majors[n].college===c)),preferred);
      options(dep,filtered.filter(n=>majors[n].college===col.value),selected);
      updateNote();
    }
    function openProfile(){
      const p=getState().profile;
      const previous=majorOf(p)||({biz_social:"경영학과",ku_convergence:"스마트ICT융합공학과",eng_general:"산업공학과"})[p.deptKey]||"사회환경공학부";
      $("majorSearch").value="";
      year.value=entry(p);
      grade.value=p.department||p.totalCred?p.grade||"":"";
      age.value=p.age||"";
      unit.value=p.ageType||"full";
      const first=!p.department;
      $("setupTitle").textContent=first?"쿠준히 시작하기":getState().sample!=null?"체험용 프로필 설정":"내 프로필 설정";
      $("dismissProfile").textContent=first?"샘플 먼저 보기":"취소";
      $("saveProfile").textContent=first?"시작하기":getState().sample!=null?"샘플 설정 변경":"변경 사항 저장";
      refreshChoices(previous,majors[previous].college);
      dialog.showModal();dialog.scrollTop=0;
      $("setupTitle").tabIndex=-1;$("setupTitle").focus({preventScroll:true});
    }
    document.querySelectorAll("[data-profile]").forEach(b=>b.onclick=openProfile);
    $("majorSearch").oninput=()=>refreshChoices();
    col.onchange=()=>refreshChoices();
    year.onchange=dep.onchange=age.oninput=unit.onchange=updateNote;
    dialog.oncancel=e=>{if(!getState().profile.department)e.preventDefault()};
    $("dismissProfile").onclick=()=>{
      dialog.close();
      if(!getState().profile.department)loadSample();
    };
    $("profileForm").onsubmit=e=>{
      e.preventDefault();
      const s=getState(),p=s.profile, next=draft(), name=next.department;
      if(!majors[name]||!next.age)return;
      p.grade=grade.value||estimate(next)+"학년 1학기";
      Object.assign(p,next,{entryYear:next.entryYear||"2023",entryYearConfirmed:true,deptKey:code(name)});
      s.lastPlaybook=null;$("jsonPasteInput").value="";
      preview=0;count=8;save();sync();dialog.close();go("viewStatus");render();
      toast(name+" 쿠가 준비됐어요.");
    };
    if($("targetForm")){
      $("targetForm").onsubmit=e=>{
        e.preventDefault();
        const p=getState().profile,name=majorOf(p);
        const g=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,Number(v)]));
        if (g.major+g.liberal>g.total||g.design>g.major||g.msc>g.total){
          toast("전공·교양 합계와 설계·MSC 목표를 확인해 주세요.");return;
        }
        p.goals={...p.goals,[goalKey(p)]:g};
        if($("targetPanel"))$("targetPanel").open=false;
        getState().lastPlaybook=null;save();render();toast("이수 목표를 저장했어요.");
      };
      $("targetForm").onclick=e=>{
        if(e.target.id!=="clearTargets")return;
        const p=getState().profile;
        if(p.goals){delete p.goals[goalKey(p)];if(entry(p)==="2023"&&catalogName(p)===majorOf(p))delete p.goals[majorOf(p)];}
        getState().lastPlaybook=null;save();render();
      };
    }
    $("growthBook").onclick=e=>{
      const b=e.target.closest("[data-stage]");
      if(!b)return;
      const m=metrics();
      preview=Number(b.dataset.stage)===stage(m.level)?0:Number(b.dataset.stage);
      showKu(m);
    };
    $("backToKu").onclick=()=>{preview=0;showKu(metrics())};
    function showKu(m){
      const p=getState().profile,name=majorOf(p),college=majors[name]?.college||"공과대학";
      const now=stage(m.level),idx=preview||now;
      $("avatarCampus").textContent=college+"　/　LV."+m.level;
      const [role,gear]=KUAvatar.theme(college).split(" · ");
      $("avatarTitle").textContent=stages[idx-1].replace(/ 쿠$/,"")+" "+role;
      $("avatarTitle").title=gear;
      $("stageHeading").textContent=preview?`미리보기 · ${idx}단계`:`성장 도감 · ${now}/5`;
      if($("growthBookBadge"))$("growthBookBadge").textContent=`${now}/5`;
      $("backToKu").classList.toggle("hidden",!preview);
      $("growthBook").innerHTML=[1,3,6,10,15].map((v,j)=>{
        const st=j+1, locked=st>now;
        const visual=locked
          ? `<span class="gb-lock-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/><circle cx="12" cy="16" r="1.3" fill="currentColor" stroke="none"/></svg></span>`
          : `<img src="${KUAvatar.stageThumb?KUAvatar.stageThumb(college,st):KUAvatar.growth(st)}" alt="">`;
        const label=st===now?"현재":locked?`Lv.${v} 잠김`:"Lv."+v;
        return `<button type="button" data-stage="${st}" class="${locked?"is-locked":""}" aria-label="${stages[j]} 레벨 ${v}부터${locked?" (잠김)":""}" aria-pressed="${idx===st}">${visual}<span>${label}</span></button>`;
      }).join("");
      KUAvatar.render($("kuViewport"),college,m.level,preview);
    }
    let targetKey="";
    function draw(m,status){
      const s=getState(),p=s.profile,name=majorOf(p),info=majors[name],r=m.rule;
      $("restoreProfile").classList.toggle("hidden",s.sample==null);
      if($("inDept"))$("inDept").textContent=`${name||"소속 미설정"} · ${ageText(p)}　변경`;
      if($("englishTarget"))$("englishTarget").textContent=r.engCourses?`/ ${r.engCourses}과목`:r.englishUnknown?"요람 확인":"목표 없음";
      if(!info)return;
      const newKey=goalKey(p)+note(r);
      if(targetKey!==newKey){
        targetKey=newKey;
        if($("targetForm"))$("targetForm").innerHTML=Object.keys(text).map(k=>`<label class="field">${text[k]}<input type="number" min="${["total","major","liberal"].includes(k)?1:0}" max="${limits[k]}" required name="${k}" value="${Number(r[k])}"></label>`).join("")+
          `<button class="btn btn-ku" type="submit">목표 저장</button><button class="btn btn-ghost" id="clearTargets" type="button">기본값 복원</button>`;
      }
      if($("careerCard")){
        $("careerCard").innerHTML=`<div class="line"><strong>${esc(info.track)}</strong><span class="ku-tag">${esc(ageText(p))}</span></div>
          <p>${esc(info.keywords.join(" · "))}</p>
          <p>${esc(note(r))}</p>
          <div class="line careerLinks"><a href="${esc(safeLink(r.source)||"https://www.konkuk.ac.kr/konkuk/index.do")}" target="_blank" rel="noopener noreferrer">${r.source?entry(p)+" 요람":"학교"} ↗</a><button type="button" id="setGoals">학점·과목 수정</button></div>`;
        $("setGoals").onclick=()=>{if(typeof window.openKuCourseEditor==="function")window.openKuCourseEditor();else if($("targetPanel")){$("targetPanel").open=true;$("targetPanel").scrollIntoView({block:"center"})}};
      }
      if(status)showKu(m);
      drawFeed();
    }
    function ddayFeed(i){
      const today=dateKR();
      if(i.closed)return {text:"마감",tone:"closed"};
      if(i.deadline){
        const d=i.deadline.slice(0,10);
        const delta=Math.round((Date.parse(d)-Date.parse(today))/86400000);
        if(delta<=0)return {text:"오늘 마감",tone:"urgent"};
        if(delta<=3)return {text:"D-"+delta,tone:"urgent"};
        if(delta<=7)return {text:"D-"+delta,tone:"soon"};
        return {text:"D-"+delta,tone:"open"};
      }
      if(i.rolling)return {text:"채용 시 마감",tone:"open"};
      return {text:"원문 확인",tone:"neutral"};
    }
    function drawFeed(){
      const s=getState(),p=s.profile,name=majorOf(p), board=boards[name];
      const all=matching(p,$("includeExpired").checked);
      const q=feedQuery.trim().toLowerCase().replace(/\s+/g,"");
      const seenKeys=new Set();
      let list=all.filter(i=>{
        if(category!=="all"&&i.type!==category)return false;
        if(q){
          const hay=[i.title,i.source,...(i.tags||[]),...(i.hits||[])].join(" ").toLowerCase().replace(/\s+/g,"");
          if(!hay.includes(q))return false;
        }
        const dedupKey=i.type+"::"+i.title.trim().toLowerCase().replace(/\s+/g,"");
        if(seenKeys.has(dedupKey))return false;
        seenKeys.add(dedupKey);
        return true;
      });
      if(feedSort==="recent"){
        list=[...list].sort((a,b)=>Number(a.closed)-Number(b.closed)||(b.publishedAt||"").localeCompare(a.publishedAt||"")||b.score-a.score);
      }else if(feedSort==="deadline"){
        list=[...list].sort((a,b)=>Number(a.closed)-Number(b.closed)||(a.deadline||"9999").localeCompare(b.deadline||"9999")||b.score-a.score);
      }
      $("feedProfile").textContent=(name||"프로필 설정")+" · "+ageText(p)+"  ›";
      $("feedTime").textContent=loadNote||((feed.updatedAt||"").slice(0,10)+" 스냅샷"+(feed.errors?.length?" · 일부 지연":""));
      const origin=$("boardOrigin");
      origin.hidden=!safeLink(board?.url);
      if(!origin.hidden){origin.href=safeLink(board.url);origin.textContent=({department:"학과",college:"단과대",program:"전공",university:"학교"}[board.scope]||"학과")+" 게시판 ↗"}
      $("feedFilters").innerHTML=Object.entries(kinds).map(([id,label])=>`<button type="button" data-filter="${id}" aria-pressed="${category===id}">${label}</button>`).join("");
      $("feedCount").textContent=`${kinds[category]} ${list.length}건`;
      $("moreFeed").classList.toggle("hidden",list.length<=count);
      const seen=new Set(s.seenFeed||[]),pending=all.filter(i=>!seen.has(i.id)&&!i.closed).length;
      $("newsBadge").textContent=pending>9?"9+":pending;
      $("newsBadge").classList.toggle("hidden",!pending);
      $("feedList").innerHTML=list.slice(0,count).map(i=>{
        const added=window.KUNotices.hasQuest(s,i);
        const bounds=i.ageMin!=null&&i.ageMax!=null?`${i.ageMin}~${i.ageMax}세`:
          i.ageMin!=null?`${i.ageMin}세 이상`:i.ageMax!=null?`${i.ageMax}세 이하`:"";
        const ageRange=bounds?`${i.ageType==="year"?"연나이":i.ageType==="full"?"만":"연령"} ${bounds} · `:"";
        const tags=[...new Set([...i.hits,...i.tags])].slice(0,3);
        const lines=(Array.isArray(i.summary)?i.summary:[i.summary]).filter(l=>l&&l.trim()!==i.title.trim());
        const guideLine=lines.find(l=>!/^등록일\s/.test(l))||"";
        const genericGuide=/^(본인에게 적용되는 학년과 학적 조건을 확인하세요\.|소속 전공과 이수 학년에 해당하는 공지인지 확인하세요\.|상세 자격·일정 및 신청 방법은 원문 페이지에서 확인하세요\.)$/.test(guideLine);
        const ageLine=(ageRange||i.age==="check"||i.age==="yes")?`<span class="nc-age-chip">${esc(ageRange)}${esc(i.ageAsOf?i.ageAsOf+" 기준 · ":"")}${i.age==="check"?"나이 기준 확인 필요":i.age==="yes"?"연령 조건 부합":""}</span>`:"";
        const originUrl=safeLink(i.url);
        const badge=ddayFeed(i);
        const deadlineSub=i.deadline&&!i.closed?` · 마감 ${i.deadline.slice(5).replace("-",".")}`:"";
        return `<article class="board-card feedItem ${i.closed?"is-closed":""}">
         <div class="line">
           <div class="nc-badges">
             <span class="ku-tag feed-cat-${esc(i.type)}">${esc(kinds[i.type])}</span>
             <small>${esc(i.source)}${i.stale?" · 이전":""} · ${esc((i.publishedAt||"미상").replaceAll("-","."))}${esc(deadlineSub)}</small>
             ${i.score>=75&&!i.closed?`<span class="match-pill">맞춤 ${i.score}%</span>`:""}
           </div>
           <span class="dday-pill tone-${badge.tone}">${esc(badge.text)}</span>
         </div>
         <a class="feedTitle" href="${esc(originUrl)}" target="_blank" rel="noopener noreferrer">${esc(i.title)} ↗</a>
         ${guideLine&&!genericGuide?`<div class="nc-guide">${i.summaryMode==="openai"?"AI 요약 · ":""}${esc(guideLine)}</div>`:""}
         ${ageLine}
         ${tags.length?`<div class="tags">${tags.map(t=>`<span>#${esc(t)}</span>`).join("")}</div>`:""}
         <div class="feed-actions">
           <a class="btn btn-sm btn-ghost" href="${esc(originUrl)}" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a>
           <button class="btn btn-sm btn-ku" data-add="${esc(i.id)}" ${added||i.closed?"disabled":""}>${added?"✓ 퀘스트 추가됨":i.closed?"마감":"+ 퀘스트 추가"}</button>
         </div>
        </article>`;
      }).join("")||`<div class="board-card emptyFeed">현재 조건에 맞는 ${esc(kinds[category])} 알림이 없어요.<br>검색어나 전공 우선 필터를 조정해 보세요.</div>`;
    }
    $("feedFilters").onclick=e=>{if(e.target.dataset.filter){category=e.target.dataset.filter;count=8;drawFeed()}};
    if($("feedSearch"))$("feedSearch").oninput=e=>{feedQuery=e.target.value;count=8;drawFeed()};
    if($("feedSort"))$("feedSort").onchange=e=>{feedSort=e.target.value;count=8;drawFeed()};
    $("focusMajor").onchange=$("includeExpired").onchange=()=>{count=8;drawFeed()};
    $("moreFeed").onclick=()=>{count+=8;drawFeed()};
    $("feedList").onclick=e=>{
      const id=e.target.closest("[data-add]")?.dataset.add;
      if(!id)return;
      const s=getState(), i=matching(s.profile).find(a=>a.id===id);
      if(!i||i.closed||window.KUNotices.hasQuest(s,i))return;
      const quest={id:"custom_notice_"+id,title:i.title,category:"맞춤 알림 · "+kinds[i.type],
        exp:250,theme:"blue",desc:[i.source,i.deadline?i.deadline+" 마감":"원문에서 일정 확인"].join(" · "),url:safeLink(i.url)};
      if(!window.KUNotices.saveQuest(s,quest,save,toast))return;
      render();toast("퀘스트에 추가했어요. 완료하면 +250 EXP");
    };
    function markSeen(){
      const s=getState();
      s.seenFeed=[...new Set([...(s.seenFeed||[]),...matching(s.profile).map(i=>i.id)])].slice(-1500);
      save();drawFeed();
    }
    async function refresh(){
      if(loading)return;
      if(!/^https?:$/.test(location.protocol)){$("reloadFeed").textContent="저장본";$("reloadFeed").disabled=true;loadNote="저장된 피드 · "+feed.updatedAt?.slice(0,10);drawFeed();return}
      loading=true;$("reloadFeed").disabled=true;loadNote="새 공고 확인 중";drawFeed();
      try{
        const res=await fetch("data/feed.json",{cache:"no-store",signal:AbortSignal.timeout(12000)});
        if(!res.ok)throw Error();
        const latest=await res.json();
        if(!Array.isArray(latest.items)||latest.items.some(i=>!i||typeof i.title!=="string"||typeof i.id!=="string"))throw Error();
        feed=latest;loadNote="";
      }catch{loadNote="업데이트 지연 · "+feed.updatedAt?.slice(0,10)}
      finally{loading=false;$("reloadFeed").disabled=false;
        if($("viewFeed").classList.contains("active"))markSeen();
        render();
      }
    }
    $("reloadFeed").onclick=refresh;
    if(location.protocol==="http:"&&["127.0.0.1","localhost"].includes(location.hostname)){
      const action=document.createElement("button");
      action.type="button";action.id="personalFeed";action.className="btn btn-sm btn-ghost";
      const label="저장된 공고 스냅샷 AI 추천 · 최대 5건";
      action.textContent=label;
      $("feedTools").after(action);
      action.onclick=async()=>{
        const p=getState().profile, key=forProfile(p);
        if(!confirm("학교 서버를 크롤링하지 않고, 미리 저장된 스냅샷(data/feed.json)의 메타데이터 최대 5건만 요약합니다. 진행할까요?"))return;
        action.disabled=true;action.textContent="스냅샷 기반 AI 추천 중…";
        try {
          const res=await fetch("/api/feed",{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({department:majorOf(p),age:p.age,ageType:p.ageType}),signal:AbortSignal.timeout(180000)});
          const data=await res.json();
          if(!res.ok)throw Error(data.error||"서버 연결을 확인하세요.");
          if(key!==forProfile(getState().profile))return;
          const total=data.items.filter(i=>i.summaryMode==="openai").length;
          personal={key,items:data.items};
          toast(total?"AI 추천 "+total+"건 반영":"AI 응답이 없어 기본 추천을 사용합니다.");
          render();
        }catch(err){toast(err.message||"연결 실패. 기본 추천을 사용합니다.")}
        finally{action.disabled=false;action.textContent=label}
      };
    }
    if(location.protocol!=="file:")setInterval(()=>{if(!document.hidden)refresh()},15*60*1000);
    return {openProfile,draw,markSeen,refresh,resetPreview(){preview=0}};
  }
  function setupAI(update){
    const who=$("aiProvider"),model=$("aiModel"),route=$("aiRoute"),key=$("apiKeyInput"),keep=$("rememberApi");
    const models={openai:["gpt-4.1-mini","gpt-4o-mini","gpt-4o"],gemini:["gemini-2.5-flash","gemini-2.5-pro"]};
    const keyName=()=>"ku_spec_rpg_"+who.value+"_key";
    const modelName=()=>"ku_model_"+who.value;
    const session={};
    who.value=storage.get("ku_provider")==="gemini"||!storage.get("ku_provider")&&storage.get("ku_spec_rpg_gemini_key")?"gemini":"openai";
    const local=location.protocol==="http:"&&["127.0.0.1","localhost"].includes(location.hostname);
    route.value=local&&storage.get("ku_route")==="proxy"?"proxy":"direct";
    function sync(){
      const values=models[who.value],last=storage.get(modelName());
      model.replaceChildren(...values.map(m=>new Option(m,m)));
      if(values.includes(last))model.value=last;
      key.type="password";$("btnToggleKeyVis").textContent="보기";
      keep.checked=!!storage.get(keyName());
      key.value=route.value==="proxy"?"":session[who.value]??storage.get(keyName())??"";
      $("directKey").classList.toggle("hidden",route.value==="proxy");
      $("proxyNote").classList.toggle("hidden",route.value==="direct");
      update();
    }
    model.onchange=()=>{storage.put(modelName(),model.value);update()};
    who.onchange=()=>{storage.put("ku_provider",who.value);sync()};
    route.onchange=()=>{storage.put("ku_route",route.value);sync()};
    function saveKey(){
      session[who.value]=key.value.trim();
      if(!storage.put(keyName(),keep.checked&&key.value.trim()?key.value.trim():null))keep.checked=false;
      update();
    }
    key.oninput=keep.onchange=saveKey;
    $("btnClearKey").onclick=()=>{key.value="";keep.checked=false;saveKey();sync()};
    $("btnToggleKeyVis").onclick=()=>{
      key.type=key.type==="password"?"text":"password";
      $("btnToggleKeyVis").textContent=key.type==="password"?"보기":"숨김";
    };
    $("closeAi").onclick=()=>$("apiDrawer").classList.add("hidden");
    sync();
    return () => {
      for(const name of Object.keys(models))session[name]="";
      key.value="";
      keep.checked=false;
      key.type="password";
      $("btnToggleKeyVis").textContent="보기";
      $("apiDrawer").classList.add("hidden");
      update();
    };
  }
  function aiConfig(){
    const provider=$("aiProvider").value,model=$("aiModel").value;
    return {provider,model,label:provider==="openai"?"ChatGPT":"Gemini",proxy:$("aiRoute").value==="proxy"};
  }
  async function callAI(prompt,key,{provider,model,proxy}){
    const headers={"Content-Type":"application/json"};
    let url,body;
    if(proxy){
      if(location.protocol!=="http:"||!["localhost","127.0.0.1"].includes(location.hostname))
        throw Error("로컬 서버에서 앱을 열고 다시 시도하세요.");
      url="/api/chat";body={prompt,provider,model};
    }else if(provider==="openai"){
      url="https://api.openai.com/v1/chat/completions";
      headers.Authorization="Bearer "+key;
      body={model,messages:[{role:"user",content:prompt}],response_format:{type:"json_object"},store:false};
    }else{
      url=`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      headers["x-goog-api-key"]=key;
      body={contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json"}};
    }
    const res=await fetch(url,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(60000),redirect:"error"});
    if(!res.ok){
      if(proxy){const obj=await res.json().catch(()=>({}));if(typeof obj.error==="string")throw Error(obj.error)}
      throw Error(`연결 실패 (HTTP ${res.status}). 키와 모델 접근 권한, 이용 한도를 확인하세요.`);
    }
    const data=await res.json();
    const result=proxy?data.text:provider==="openai"?data.choices?.[0]?.message?.content:data.candidates?.[0]?.content?.parts?.map(i=>i.text).join("");
    if(!result||typeof result!=="string")throw Error("AI가 텍스트를 반환하지 않았습니다.");
    return result;
  }

  window.Campus={entry,yearly,goalKey,catalogName,feed:()=>feed,install,ruleFor,trackQuest,ageText,context,sample,storage,ageCheck,matching,stage,connect,setupAI,aiConfig,callAI,safeLink};
})();
