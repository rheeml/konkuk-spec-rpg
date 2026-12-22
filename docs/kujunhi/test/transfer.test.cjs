// No live user measurement. Simulate the controls with a minimal DOM double.
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const html=require("node:fs").readFileSync(process.argv[2]||require("node:path").join(__dirname,"../Kujunhi-Final.html"),"utf8");
const code=[...html.matchAll(/<script>([\s\S]+?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes("root.KUTransfer="));
assert(code,"missing bundled KUTransfer");
function fixture(){
 const w={};
 vm.runInNewContext(code,{window:w});
 let html='',selection='',buttons=[],fields={};
 const host={
   set innerHTML(v){
     html=v;
     fields={};buttons=[];
     for(const [tag,k] of v.matchAll(/<[^>]*\bdata-([a-z]+)[^>]*>/g))
       fields[k]={value:"",hidden:tag.includes('hidden'),focus(){selection=k},select(){selection='all'}};
     for(const [,name,value] of v.matchAll(/name="(transfer-\d+-[01])" value="(\d+)"/g))
       buttons.push({name,value,checked:false,focus(){selection=name}});
   },
   get innerHTML(){return html},
   querySelector(s){
     if(s.startsWith('input'))return buttons.find(x=>s.includes('"'+x.name+'"')&&(!s.endsWith(":checked")||x.checked));
     const node=fields[s.slice(6,-1)];assert(node,s);return node;
   },querySelectorAll(){return buttons}
 };
 function pick(i,j){buttons[i*3+j].checked=true}
 function fill(i,j){
   pick(0,i);pick(1,j);
   fields.words.value="<script> 문자로 기록";
   fields.why.value="주문 자료 없음";
   fields.done.onclick();
 }
 const reset=()=>w.KUTransfer.mount(host);
 reset();
 return {get f(){return fields},get focus(){return selection},host,pick,fill,reset};
}
test("첫 화면은 접힘, 선택·수정·사유 누락시 해당 항목으로 이동",()=>{
 const v=fixture(),f=v.f;
 assert.match(v.host.innerHTML,/^<details class="kCard kuTransfer">/);
 assert(f.report.hidden);
 f.done.onclick();assert(v.focus.endsWith('-0'));
 v.pick(0,1);f.done.onclick();assert(v.focus.endsWith('-1'));
 v.pick(1,2);f.words.value=" ";f.done.onclick();assert.equal(v.focus,"words");
 f.words.value="다시 쓰기";f.done.onclick();assert.equal(v.focus,"why");assert(f.report.hidden);
});
test("선택 9조합의 점수와 해설, 기록지 본문은 텍스트 전용",()=>{
 for(let a=0;a<3;a++)for(let b=0;b<3;b++){
   const v=fixture(),f=v.f;v.fill(a,b);
   assert.equal(f.total.textContent,"첫 시도 · 선택 문항 "+((a===1)+(b===2))+" / 2");
   assert(f.a.textContent.includes(a===1?'정답':'다시 확인'));
   assert(f.b.textContent.includes(b===2?'정답':'다시 확인'));
   assert(f.sheet.value.includes("<script> 문자로 기록"));
   assert(!v.host.innerHTML.includes('<script>'));
   f.select.onclick();assert.equal(v.focus,"all");
 }
});
test("다시 풀기와 실습 종료를 구분. 첫 시도와 최근 재시도만 남김",()=>{
 const v=fixture(),f=v.f;
 v.fill(0,0);f.retry.onclick();assert(!f.task.hidden&&f.report.hidden);
 assert(!f.words.value&&!f.why.value);f.done.onclick();assert(v.focus.endsWith('-0'));
 v.fill(1,0);assert(f.sheet.value.includes('첫 시도 · 선택 문항 0 / 2'));assert(f.sheet.value.includes('다시 풀기 1회차 · 선택 문항 1 / 2'));
 f.retry.onclick();v.fill(1,2);
 assert(!f.sheet.value.includes('다시 풀기 1회차'));assert(f.sheet.value.includes('다시 풀기 2회차 · 선택 문항 2 / 2'));
 assert(f.sheet.value.includes('첫 시도 · 선택 문항 0 / 2'));
 v.host.innerHTML='';v.reset();assert(v.f.report.hidden);assert.equal(v.f.sheet.value,'');
 v.fill(1,2);assert(!v.f.sheet.value.includes('다시 풀기'));assert(v.f.sheet.value.includes('첫 시도 · 선택 문항 2 / 2'));
});
