'use strict';
// Static notice feed in a DOM stub. No network requests are sent.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');
const script = fs.readFileSync(__dirname + '/../js/notices.js','utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const fixture = (stamp='2026-12-21T02:00:00+09:00', title='공지', count=1) => ({
  updatedAt: stamp, total: count, items: Array.from({length:count}, (_,i)=>({
    title:title+i, source:'k2web:board',source_id:'art'+i,category:i?'장학':'일반',
    published_at:stamp,summary_lines:['접수'],url:'https://www.konkuk.ac.kr/bbs/konkuk/234/'+i+'/artclView.do'
  }))
});
const launch = async (protocol='https:') => {
  function el() {
    return {scrollIntoView(){},handlers:{},addEventListener(n,f){this.handlers[n]=f},
      classList:{toggle(){}},dispatch(n,props={}){
        const target={closest:()=>target,...props};return this.handlers[n]({target})}};
  }
  const elems = Object.create(null);
  const $ = id => elems[id] ||= el();
  const state = {customQuests:[]};
  const env = {data:fixture(undefined,'새 공지',12),ok:true,saved:true,requests:[],toasts:[]};
  const embedded=fixture('2026-12-20T02:00:00+09:00','구 공지',3);
  const ctx={...el(),document:{...el(),getElementById:$},location:{protocol,hostname:'example.test'},
    URL,AbortController,Date:{parse:Date.parse,now:()=>env.clock},setInterval(f,ms){env.timer=f;env.interval=ms},
    setTimeout,clearTimeout,KU_DATA:{notices:embedded},
    async fetch(url,options){env.requests.push({url,options});
      if (env.fail) throw Error('down');
      return {ok:env.ok,json:async()=>env.data}},
  };
  ctx.window=ctx;
  env.clock=0;
  vm.runInNewContext(script,ctx);
  const app=ctx.KUNotices.mount({getState:()=>state,save:()=>{if(env.saveThrows) throw Error('quota');return env.saved},
    render(){},toast:t=>env.toasts.push(t),escape:s=>String(s).replaceAll('<','&lt;')});
  await tick();
  return {app,state,$,env,ctx};
};
test('HTTPS loads a fresh static snapshot and supports filter + pagination',async()=>{
  const {ctx,$,env}=await launch();
  assert.deepEqual(env.requests.map(r=>r.url),['data/notices.json']);
  assert.equal(env.requests[0].options.credentials,'omit');
  assert.equal(env.requests[0].options.redirect,'error');
  assert.equal(env.requests[0].options.mode,'same-origin');
  assert.equal(ctx.KU_DATA.notices,env.data);
  assert.equal($('uniNoticeBadge').textContent,'12');
  assert.match($('homeNoticeWidget').innerHTML,/새 공지0/);
  assert.match($('uniNoticeCount').textContent,/12건/);
  assert.doesNotMatch($('uniNoticeTime').textContent,/저장본/);
  $('uniNoticePager').dispatch('click',{dataset:{uniPage:'2'}});
  await tick();
  assert.match($('uniNoticeList').innerHTML,/새 공지11/);
  $('uniNoticeCats').dispatch('click',{dataset:{uniCat:'일반'}});
  await tick();
  assert.match($('uniNoticeCount').textContent,/일반 1건/);
  assert.equal(env.requests.length,1);
});
test('file launch and manual refresh stay offline',async()=>{
  const {$,env}=await launch('file:');
  await $('reloadUniNotices').dispatch('click');
  assert.equal(env.requests.length,0);
  assert.equal($('uniNoticeBadge').textContent,'3');
  assert.match($('uniNoticeTime').textContent,/저장본/);
  assert.equal(env.timer,undefined);
});
test('network, HTTP, empty, stale, malformed or unsafe snapshots preserve previous view',async()=>{
  const {app,$,env}=await launch();
  for(const o of [{fail:true},{fail:false,ok:false},{ok:true,data:{items:[]}},
    {data:fixture('2026-12-21T01:00:00+09:00')},{data:{...fixture(),items:[null]}},
    {data:{...fixture(),items:[{...fixture().items[0],url:'javascript:unsafe()'}]}},
    {data:{...fixture(),items:[{...fixture().items[0],summary_lines:[false]}]}},
    {data:{...fixture(),total:2}},{data:fixture('bad date')}]){
    Object.assign(env,o);await app.refresh(true);
    assert.equal($('uniNoticeBadge').textContent,'12');
    assert.match($('uniNoticeList').innerHTML,/새 공지0/);
    assert.equal($('reloadUniNotices').disabled,false);
    assert.match($('uniNoticeTime').textContent,/저장본/);
  }
});
test('quest deduplication covers legacy IDs and failed saves roll back',async()=>{
  const {app,$,env,state}=await launch();
  const add=()=> $('uniNoticeList').dispatch('click',{dataset:{uniQuest:'k2web:board:art0'}});
  env.saved=false;add();assert.equal(state.customQuests.length,0);
  env.saved=true;env.saveThrows=true;add();assert.equal(state.customQuests.length,0);
  env.saveThrows=false;add();add();
  assert.deepEqual(state.customQuests.map(q=>q.id),['custom_uni_k2web:board:art0']);
  state.customQuests[0]={id:'custom_notice_k2web_0'};
  await app.drawPage();add();assert.equal(state.customQuests.length,1);
});
test('refresh on stale resume and online connection without background loops',async()=>{
  const {ctx,$,env}=await launch();
  env.data=fixture('2026-12-23T04:00:00+09:00','배경 공지',4);
  assert.equal(env.interval,2*60*60*1000);
  env.clock+=env.interval;
  ctx.document.hidden=true;env.timer();assert.equal(env.requests.length,1);
  ctx.document.hidden=false;ctx.document.dispatch('visibilitychange');await tick();
  assert.equal($('uniNoticeBadge').textContent,'4');
  env.timer();assert.equal(env.requests.length,2);
  ctx.dispatch('online');await tick();assert.equal(env.requests.length,3);
});
test('bundled snapshot is accepted, with all categories and counts intact',async()=>{
  const {app,$,ctx,env}=await launch();
  const data=JSON.parse(fs.readFileSync(__dirname+'/../data/notices.json','utf8'));
  // Isolate the bundled data fixture from the artificial refresh timestamps.
  ctx.KU_DATA.notices.updatedAt='2000-01-01T00:00:00Z';
  env.data=data;
  await app.refresh(true);
  assert.equal(ctx.KU_DATA.notices,data);
  assert.equal($('uniNoticeBadge').textContent,data.items.length>99?'99+':String(data.items.length));
  assert.equal($('uniNoticeCount').textContent,'전체 '+data.items.length+'건');
  for(const c of new Set(data.items.map(x=>x.category)))assert.ok($('uniNoticeCats').innerHTML.includes(c));
});
test('one article cannot be added separately from two feeds, but shared placement links can',async()=>{
  const {app,ctx,state,$,env}=await launch();
  const article=fixture(undefined,'건국대학교 2026 동계 방학 교내 특별 프로그램 모집 안내').items[0];
  const mirror={id:'m1',title:article.title,url:'https://ecampus.konkuk.ac.kr/ilos/community/notice_view_form.acl?ARTL_NUM=42'};
  const field=i=>({...article,source:'field:notice',source_id:i,url:'https://field.konkuk.ac.kr/'});
  ctx.KU_DATA.feed={items:[mirror]};
  env.data={...fixture(),total:3,items:[article,field('1'),field('2')]};
  await app.refresh();
  const add=id=>$('uniNoticeList').dispatch('click',{dataset:{uniQuest:id}});
  state.customQuests.push({id:'custom_notice_m1',url:mirror.url});
  add('k2web:board:art0');
  assert.equal(state.customQuests.length,1);
  state.customQuests.pop();
  add('k2web:board:art0');
  assert.ok(ctx.KUNotices.hasQuest(state,mirror));
  assert.ok(ctx.KUNotices.hasQuest(state,{id:'m2',url:article.url+'?ref=feed'}));
  ctx.KU_DATA.feed={items:[mirror,{...mirror,url:mirror.url+'1'}]};
  assert.ok(!ctx.KUNotices.hasQuest(state,mirror),'ambiguous mirrors must stay separate');
  add('field:notice:1');add('field:notice:2');add('field:notice:1');
  assert.equal(state.customQuests.length,3);
});
test('handbook and certificate entries retain independent IDs; job detail links share an article ID',async()=>{
  const {ctx,state,env}=await launch();
  const {hasQuest,saveQuest}=ctx.KUNotices;
  const url='https://job.konkuk.ac.kr/bbs/job/4083/1167181/artclView.do?layout=unknown';
  const one={id:'custom_notice_first',url};
  const toast=t=>env.toasts.push(t);
  assert.equal(saveQuest(state,one,()=>false,toast),false);
  assert.equal(state.customQuests.length,0);
  assert.equal(saveQuest(state,one,()=>true,toast),true);
  assert.ok(hasQuest(state,{id:'first',format:'catalog',url}));
  assert.ok(!hasQuest(state,{id:'other',format:'catalog',url}));
  assert.ok(!hasQuest(state,{id:'other',kind:'certificate',url}));
  const detail='https://linkareer.com/activity/123';
  assert.ok(saveQuest(state,{id:'custom_notice_job',url:detail},()=>true,toast));
  assert.ok(hasQuest(state,{id:'feed',url:detail+'?utm_source=feed'}));
  assert.ok(!hasQuest(state,{id:'different',url:detail+'4'}));
});
