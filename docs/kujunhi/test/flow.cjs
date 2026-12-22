// Offline integration harness for the scripts as embedded. A minimal DOM fixture, not a browser.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(process.argv[2]||path.join(__dirname,'../Kujunhi-Final.html'),'utf8');
const blocks=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
for(const [i,b] of blocks.entries())new vm.Script(b,{filename:'bundle-'+i});
const clean=html.split('<body>')[1].split('<script>')[0],key='kujunhi_lab_1222_v3';
const baseline=require('node:crypto').createHash('sha256').update(html).digest('hex')==='4c9b2cb0e917651ca3e903d284a25b5045659be0a1dd7a886745e3a5b3547641';
function simulate(mem=new Map(),width=390,{rawLaunch=false}={}){
const firstLaunch=!mem.has(key);
const elements={},extra=[],ticks=[],requests=[];
class El{
 constructor(id='',cl='',tag='DIV'){
   this.validity={valid:true};this.id=id;this.className=cl;this.tagName=tag;this.children=[];this.options=[];this.textContent='';this.style={setProperty(){}};this.dataset={};this.ev={};this.value='';this.checked=false;this.open=false;this.hidden=false;this.attrs={};
   const classes=new Set(cl.split(' '));
   this.classList={add:(...s)=>s.forEach(x=>classes.add(x)),remove:(...s)=>s.forEach(x=>classes.delete(x)),contains:v=>classes.has(v),toggle:(v,b=!classes.has(v))=>{if(b)classes.add(v);else classes.delete(v);return b}}
 }
 set innerHTML(s){this.html=s;for(const m of s.matchAll(/ id="([\w-]+)"/g))if(!elements[m[1]])elements[m[1]]=new El(m[1])}
 get innerHTML(){return this.html||''}
 append(...args){this.children.push(...args)}
 appendChild(a){this.append(a)}
 addEventListener(n,f){(this.ev[n]??=[]).push(f)}
 dispatch(n='click',target=this){const e={target,currentTarget:this,preventDefault(){},stopPropagation(){}};for(const f of this.ev[n]||[])f(e);this['on'+n]?.(e)}
 click(){this.dispatch()}
 replaceChildren(...children){this.children=children;this.options=children;this.html="";if(this.tagName==="SELECT")this.value=children[0]?.value||""}
 querySelector(s){return this.child??=new El()}
 querySelectorAll(){return []}
 closest(){return null}
 setAttribute(k,v){this.attrs[k]=v}
 removeAttribute(k){delete this.attrs[k]}
 getAttribute(k){return this.attrs[k]||null}
 remove(){}scrollIntoView(){}focus(){}showModal(){this.open=true}close(){this.open=false}select(){}getContext(){return null}
}
for(const m of clean.matchAll(/<([\w-]+)\b([^>]+)>/g)){
 const pick=k=>m[2].match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"'))?.[1]||'';
 const id=pick('id'),x=new El(id,pick('class'),m[1].toUpperCase());
 if(id)elements[id]=x;else extra.push(x);
 x.dataset={tab:pick('data-tab'),job:pick('data-job')};x.value=pick('value');x.checked=/\bchecked\b/.test(m[2]);
}
const $=id=>elements[id]||null;
$('sampleChoice').value='engineering';
const doc={documentElement:new El(),body:new El(),getElementById:$,createElement:t=>new El('','',t.toUpperCase()),addEventListener(){},querySelector:s=>new El(),querySelectorAll:s=>[...Object.values(elements),...extra].filter(e=>e.classList.contains(s.slice(1)))};
const ctx=vm.createContext({console,URL,Blob,AbortSignal,document:doc,location:{protocol:'file:',hostname:''},navigator:{},Option:class{constructor(text,value){this.text=text;this.value=value}},TextEncoder,
 innerWidth:width,innerHeight:820,localStorage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)},sessionStorage:{getItem:()=>null,setItem(){}},scrollTo(){},requestAnimationFrame:f=>ticks.push(f),cancelAnimationFrame(){},setTimeout(){},clearTimeout(){},setInterval(){},addEventListener(){},confirm:()=>true,alert(){},fetch:(...a)=>{requests.push(a[0]);return Promise.reject(Error('Offline'))}});
vm.runInContext('let window=globalThis;',ctx);
for(const [i,b] of blocks.entries()){
 if(b.length>100000&&!b.includes("window.KU_DATA=")&&!b.includes("window.KUArt =")&&!b.includes("function makeTrial()"))continue;
 if(b.includes('window.KUAvatar=Object.freeze')){ctx.KUAvatar={stage:v=>1,destroy(){},stageThumb:()=>'',image:()=>'',growth:()=>'',render(){},theme:()=>"공학 쿠 · 안전모"};continue}
 const code=b.replace('// Initial render','window.__test={get s(){return state},makeTrial,openTrial,computeMetrics,saveState,applyProof,extractAndParseJson,buildPlaybookPrompt,renderAll,switchTab,createInitialState};\n      // Initial render');
 vm.runInContext(code,ctx,{filename:'app-'+i});
}
while(ticks.length)ticks.shift()();
// Existing scenarios start in a personal workspace. Enter via the actual UI
// only on an unsaved first run. Never redirect a returning user's session.
if(!rawLaunch && !baseline && firstLaunch){
  assert(ctx.__test.s.sample!=null,'first run should enter a sample');
  $('restoreProfile').click();
  while(ticks.length)ticks.shift()();
  assert(ctx.__test.s.sample==null,'restoreProfile should enter personal mode');
}
return {ctx,app:ctx.__test,$,requests,mem};
}
simulate.baseline=baseline;
module.exports=simulate;
if(require.main===module){
const store=new Map([["ku_spec_rpg_state_v2","PRIVATE_OLD"]]);
const {app,ctx,$,requests}=simulate(store);
assert(app);assert($('profileDialog').open);
app.s.customQuests=[{id:'custom_mine',category:'프로젝트',title:'내 개인 과제',exp:340}];app.s.tracked={mine:{id:'mine',title:'내 지원',kind:'job',status:'지원 완료'}};app.saveState();
const before=store.get(key);
$('quickProof').click();
assert.equal(app.s.profile.totalCred,77);assert.equal(app.s.profile.liberalCred,50);assert.equal(app.s.profile.graded,70);assert.equal(app.s.experiences.length,5);
assert.equal(store.get(key),before);
const wrap=$('playbookResultWrap'),copy=()=>JSON.parse($('jsonPasteInput').value),paste=x=>{$('jsonPasteInput').value=typeof x==='string'?x:JSON.stringify(x);$('btnApplyJson').click()};
assert(wrap.innerHTML.includes('24%'));
assert(!wrap.innerHTML.includes('원기록에서 찾지 못한 표현')&&!wrap.innerHTML.includes('요약에 대조가 필요한'));
assert.equal(app.s.proof.request,ctx.KU_CASE.requestId);
app.switchTab("viewCareer");
assert($('viewCareer').innerHTML.includes('K-water'));
app.switchTab("viewPlaybook");const good=copy();
$('btnTogglePromptPreview').click();
const prompt=$('promptPreviewCode').textContent;
assert(prompt.includes('일감호 유역 침수 모의')&&prompt.includes('K-water')&&prompt.includes(good.requestId));
if(process.env.PROMPT_OUT)fs.writeFileSync(process.env.PROMPT_OUT,prompt);
const t=app.s.proof; t.edits[0]={draft:'모의 첨두유량이 24% 낮았습니다.',reason:'실제 피해와 구분',checked:true};
for(const kind of ['claim','normal' ,'missing','empty','mismatch','claim']){
 const target={dataset:{example:kind}};target.closest=()=>target;
 $('proofTrial').dispatch('click',target);
 if(kind==="normal")assert.equal(app.s.proof.edits[0].reason,'실제 피해와 구분');
 const ui=wrap.innerHTML;assert(ui.includes(kind==='normal'?'24%':kind==='claim'?'42%':kind==='mismatch'?'운전면허':'숨겼어요'));
}
const bad=ids=>({headline:'HIDDEN-HEADER',star:{A:'HIDDEN-ACTION'},draft:'HIDDEN-DRAFT',winningTip:'HIDDEN-TIP',citedIds:ids});
for(const cites of [[],['EXP-99'],['EXP-05','EXP-99']]){
 paste({...good,storylines:[bad(cites),good.storylines[0]]});
 assert(!wrap.innerHTML.includes("HIDDEN-")&&wrap.innerHTML.includes('24%'));
}
paste({...good,storylines:[]});assert(wrap.innerHTML.includes('인용된 경험이 없어요'));
paste({...good,fitAnalysis:{summary:'SECRET-SUMMARY EXP-99'},gapStrategies:[{actionTitle:'SECRET-TASK EXP-99'}]});
assert(!wrap.innerHTML.includes("SECRET-"));
for(const d of ['', '{',[],{}, {...good,storylines:[{star:[]}]},{...good,storylines:[{citedIds:'EXP-01'}]},...[-1,999,'81',''].map(fitScore=>({...good,fitAnalysis:{fitScore}}))]){
 paste(d);assert(!$('playbookError').classList.contains("hidden"));paste(good);assert($('playbookError').classList.contains("hidden"));
}
const anonymous=copy();delete anonymous.requestId;paste(anonymous);
assert(!wrap.innerHTML.includes("btn-add-ai-quest"));paste(good);
const p=ctx.KUProof;
for(const title of ['매출 300% 증가','40명','8시간','3회','24명','대상','최우수상','우승','입상','수상','팀장','총괄','책임자','대표','단독 수행']){
 const check=p.assess({draft:title,citedIds:['EXP-05']},app.s.experiences);assert(check.flags.length>0&&!check.verified,title);
}
for(const r of app.s.experiences)assert.equal(p.assess({draft:r.result,citedIds:[r.id]},app.s.experiences).flags.length,0);
const first=good.storylines[0];
assert.throws(()=>p.edit(first,app.s.experiences,"과제 42%","사유",true));
assert(p.edit(first,app.s.experiences,"첨두유량 24%","실제 피해와 구분",true).checked);
$('jobPostingInput').value='다른 공고';$('jobPostingInput').dispatch('input');assert($('proofTrial').hidden);assert(!$('linkareerDynamicBtn').href.includes('K-water'));paste(good);
assert(!$('playbookError').classList.contains('hidden')&&!app.s.lastPlaybook);
assert.equal(simulate(store).app.s.customQuests[0]?.title,"내 개인 과제");
$('restoreProfile').click();assert.equal(JSON.stringify(app.s),before);assert.equal(store.get(key),before);
$('btnFillDemoAccount').click();assert.equal(app.s.profile.totalCred,77);
$('restoreProfile').click();assert.equal(store.get(key),before);assert.equal(store.get("ku_spec_rpg_state_v2"),"PRIVATE_OLD");assert.equal(requests.length,0);
const v={version:3,state:app.s},safe=ctx.KUSafe;
assert.equal(safe.exchange(v,app.s,()=>false,()=>true),null);assert.throws(()=>safe.exchange(v,app.s,()=>true,()=>false));assert.equal(safe.exchange(v,app.s,()=>true,()=>true),app.s);
assert.throws(()=>safe.backup({version:3,state:{profile:{},experiences:[]}}));
assert.throws(()=>safe.backup({version:3,state:{...app.s,experiences:[{id:'EXP-01'},{id:'EXP-01'}]}}));
assert.throws(()=>safe.backup({version:3,state:{...app.s,profile:{...app.s.profile,totalCred:-2}}}));
for(const id of ['viewQuests','viewNotices','viewSpec','viewCareer','viewStatus','viewPlaybook'])app.switchTab(id);
console.log("PASS · bundle DOM fixture / trial isolation / mode B / citation checks / 15 edits + 5 controls / rollback / 5 tabs");
}

