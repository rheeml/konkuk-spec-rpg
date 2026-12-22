// Dashboard events reuse the same profile, quest ledger and career calculation as the regular tabs.
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const artSet={'trophy': '<img alt="" src="styles/home/trophy.svg">', 'cap': '<img alt="" src="styles/home/cap.svg">', 'books': '<img alt="" src="styles/home/books.svg">', 'medal': '<img alt="" src="styles/home/medal.svg">', 'folder': '<img alt="" src="styles/home/folder.svg">', 'map': '<img alt="" src="styles/home/map.svg">'};
  function mount({getState,getPersonal,metrics,getJob,classify,escape:esc,showQuest,complete,campus,open,chart}) {
    let pane = 'home';
    const titles = {ku:'쿠 성장 도감', study:'졸업 시뮬레이션', add:'활동 기록'};
    function show(next,tab='viewStatus') {
      pane = Object.hasOwn(titles,next) ? next : 'home';
      $('dashboard').hidden = pane !== 'home';
      $('subHead').hidden = pane === 'home';
      $('subTitle').textContent = titles[pane] || '';
      for (const id of Object.keys(titles)) $(id+'Page').hidden = id !== pane;
      $('appMenu').close();
      $('restoreProfile').hidden = tab === 'viewStatus' && pane === 'home';
      if (pane !== 'ku') {
        campus.resetPreview();
        window.KUAvatar?.destroy($('kuViewport'));
      } else {
        requestAnimationFrame(() => {
          if (pane !== 'ku') return;
          const m=metrics();
          campus.draw(m,true);
          chart(m);
        });
      }
    }
    document.addEventListener('click', event => {
      const button=event.target.closest('button[data-pane]');
      if(!button)return;
      open('viewStatus');
      show(button.dataset.pane);
      window.scrollTo(0,0);
    });
    $('todayList').addEventListener('click',event=>{
      const b=event.target.closest('button');
      if(b?.dataset.more)showQuest(b.dataset.more);
      if(b?.dataset.finish){
        const q=metrics().allQuests.find(item=>item.id===b.dataset.finish);
        if(q && !getState().completedQuests[q.id])complete(q.id,q.exp);
      }
    });
    function draw(m){
      const s=getState(),p=s.profile,trial=s.sample!=null;
      const name=p.name && p.name!=='건국대 모험가' ? p.name.split(/ · | \(/)[0].slice(0,10) : '';
      $('heroText').classList.toggle('longName',name.length>=5||p.department?.length>=10);
      $('heroLevel').textContent='Lv.'+m.level;
      $('trialHint').hidden=!trial;
      $('greeting').textContent=(name?name+'님의':'나의')+' 대학생활';
      $('affiliation').textContent=[p.department,p.grade].filter(Boolean).join(' · ');
      $('startPersonal').textContent=trial?(getPersonal()?.profile.department?'내 기록으로':'내 정보로 시작'):'프로필 수정';
      $('restoreProfile').textContent='체험 중 · 변경 사항은 저장되지 않아요';
      $('restoreProfile').title=$('startPersonal').textContent;
      $('restoreProfile').setAttribute('aria-label','체험 종료 · '+$('startPersonal').textContent);
      $('btnReset').textContent=trial?'체험 종료':'초기화';
      $('backupHint').textContent=trial?'내 기록으로 돌아가면 백업할 수 있어요.':'기록 백업 · 복원 (JSON 파일)';
      $('btnImportBackup').disabled=trial&&!!getPersonal();
      $('btnExportBackup').disabled=trial;
      $('tryLabel').textContent=KUContest.matches(s)?'근거 확인하기':s.lastPlaybook?'초안 확인하기':'초안 만들기';
      const left=Math.max(0,m.expNeededForNext-m.expInLevel);
      $('xpLeft').textContent=m.level>=20?'최고 레벨 달성':'다음 레벨까지 '+left.toLocaleString()+' EXP';
      $('xpPct').textContent=m.levelProgressPct+'%';
      $('xpNow').style.width=m.levelProgressPct+'%';
      $('dbGpa').textContent=(p.graded??p.totalCred)>0?Number(p.gpa||0).toFixed(2):'—';
      $('dbCredits').textContent=(p.totalCred||0)+'학점';
      $('dbCount').textContent=s.experiences.length+'개';
      $('dbJob').textContent=window.KULife.readiness(getJob(),s).total+'점';
      const items=m.allQuests.filter(q=>!s.completedQuests[q.id]);
      $('openCount').textContent=items.length;
      const rank=q=>q.id.startsWith('custom_')?0:q.id.startsWith('ai_')?1:q.id.startsWith('major_')?2:3;
      const type=q=>q.id.startsWith('major_')?'map':({study:'books',career:'medal',contest:'trophy',ai:'folder',project:'folder'})[classify(q).group]||'cap';
      const sorted=items.sort((a,b)=>rank(a)-rank(b));
      const list=[],seen=new Set();
      for(const q of sorted)if(!seen.has(type(q))){list.push(q);seen.add(type(q))}
      $('todayList').innerHTML=list.concat(sorted.filter(q=>!list.includes(q))).slice(0,3).map(q=>{
        const key=esc(q.id), title=esc(q.id==='custom_demo_contest'?'생성형 AI 공모전 제출':q.title==='공공 강우 자료로 침수 취약 구간 지도 만들기'?'침수 취약 지도 만들기':q.title);
        return '<div class="goal"><button class="runGoal" data-more="'+key+'">'+artSet[type(q)]+'<span class="goalText"><b>'+title+'</b><small>+'+esc(String(q.exp||0))+' EXP</small></span></button><button class="tock" aria-label="'+title+' 완료" data-finish="'+key+'"><i></i></button></div>';
      }).join('')||'<button class="noToday" data-open="viewQuests">모두 완료했어요. 퀘스트 추가하기 ›</button>';
    }
    return {draw,show,inCharacter:()=>pane==='ku'};
  }
  window.KUHome={mount};
})();
