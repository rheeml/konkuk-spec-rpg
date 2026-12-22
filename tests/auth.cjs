// Offline auth controller test. No project access, real session, or account required.
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const assert = require("node:assert/strict");
const code = ["safe", "auth"].map(n => readFileSync(join(__dirname, "../js", n+".js"), "utf8")).join("\n");
const tick = () => new Promise(resolve => setImmediate(resolve));
const record = name => ({profile:{name, department:"사회환경공학부"}, experiences:[]});
const trial = () => ({...record("다온"), sample:"engineering"});
const deferred = () => {let release; const wait = new Promise(resolve => {release=resolve;}); return {wait,release};};

async function setup(opts = {}) {
  const user = {id:"A"}, writes = [], applied = [], elements = {}, log = [];
  let session = opts.resume ? {user} : null, state = opts.guest || trial();
  let timer, watch, ready = 0, loggedOut = 0, refreshed = 0;
  function el(id) {
    return elements[id] ||= {
      classList: {toggle(){}, remove(){}, add(){}},
      addEventListener(event, cb) { this[event] = cb; },
      setAttribute(k,v){ this[k]=v; }, focus(){}, querySelectorAll(){ return []; },
      showModal(){ this.open=true; }, close(){ this.open=false; }, reset(){}
    };
  }
  const login = async () => {
    if (opts.loginError) return {error:new Error("Invalid login credentials")};
    session={user};
    watch("SIGNED_IN", session);
    return {data:{user,session}};
  };
  const sdk = {createClient(){
    return {
      auth:{
        getSession:async () => ({data:{session}}),
        async refreshSession(){ refreshed++; return {data:{session}}; },
        onAuthStateChange(cb){watch=cb;},
        signUp: login, signInWithPassword: login,
        async signOut(){
          if (opts.logoutError) return {error: new Error("Network")};
          session=null;
          watch("SIGNED_OUT");
          return {};
        }
      },
      rpc:async () => ({data:true}),
      from(table){
        return {
          select(){return this;}, eq(){return this;},
          async maybeSingle(){
            if (table === "profiles") return {data:{nickname:"<b>닉</b>"}};
            if (opts.loadGate) await opts.loadGate.wait;
            if (opts.unreadable) return {error:new Error("offline")};
            return {data:opts.saved ? {state_json:opts.saved} : null};
          },
          async upsert(item) {
            writes.push(item);
            if (opts.saveGate) await opts.saveGate.wait;
            if (opts.expired && writes.length === 1) return {error:{code:"PGRST301"}};
            return opts.offline ? {error:new Error("network")} : {};
          }
        };
      }
    };
  }};
  const window = opts.lateSdk ? {} : {supabase:sdk};
  const document = Object.assign(el("document"), {getElementById:el});
  vm.runInNewContext(code, {
    window, document,
    confirm:() => !!opts.confirm, requestAnimationFrame:cb=>cb(),
    setTimeout(cb){timer=cb;}, clearTimeout(){timer=null;}
  });
  const ctrl=window.KuAuth.mount({
    getState:()=>state,
    applyState:next=>{ applied.push(next); state=next||record(""); },
    onLogout(){ loggedOut++; state=trial(); },
    onReadyAfterAuth(){ ready++; },
    toast:m=>log.push(m)
  });
  await tick();
  return {
    ctrl, el, writes, applied, log,
    get ready(){return ready;}, get loggedOut(){return loggedOut;}, get refreshed(){return refreshed;},
    get banner(){return el("authBanner").innerHTML;},
    async auth(signup=false){
      if (signup) ctrl.openModal("signup");
      else el("btnOpenAuth").click();
      assert.equal(el("authDialog").open,true);
      el("authUsername").value="mock";
      el("authPassword").value="fixture";
      if (signup){
        el("authPasswordConfirm").value="fixture";
        el("authNickname").value="테스트";
        await el("authDupBtn").click();
      }
      await el("authForm").submit({preventDefault(){}});
    },
    press:act=>el("authBanner").click({target:{closest:()=>({dataset:{authAct:act}})}}),
    flush:()=>timer?.(),
    async loadSdk(){window.supabase=sdk;await el("kuSupabaseSdk").load();},
    changeSession(notify=true){session={user:{id:"B"}};if(notify)watch("SIGNED_IN",session);}
  };
}

test("first visit is interactive without SDK or auth modal; delayed session restores only once",async()=>{
  const f=await setup({resume:true,lateSdk:true,saved:record("본인")});
  assert.equal(f.ready,1);
  assert.ok(!f.el("authDialog").open && f.el("authBanner").hidden);
  await f.loadSdk();
  assert.equal(f.ready,1);
  assert.equal(f.applied[0].profile.name,"본인");
  assert.match(f.banner,/&lt;b&gt;/);
});

test("signup and login from trial discard the sample even if the old account only contained a trial",async()=>{
  for (const signup of [true,false]){
    const f=await setup({saved:signup ? null : trial(), confirm:true});
    await f.auth(signup);
    assert.deepEqual(f.applied,[null]);
    assert.ok(f.ctrl.isReady());
    assert.equal(f.ctrl.onStateSaved(trial()),false);
    await f.flush();
    assert.equal(f.writes.length,0);
  }
});

test("failed credentials keep the guest workspace",async()=>{
  const f=await setup({loginError:true});
  await f.auth();
  assert.equal(f.el("authDialog").open,true);
  assert.equal(f.ctrl.isLoggedIn(),false);
  assert.equal(f.applied.length,0);
});

test("empty account imports personal guest work only after consent",async()=>{
  for (const confirm of [true,false]){
    const f=await setup({guest:record("게스트"),confirm});
    await f.auth();
    await f.flush();
    assert.equal(f.writes.length,Number(confirm));
    assert.equal(f.applied[0]?.profile.name,confirm?"게스트":undefined);
  }
});

test("account takes priority; signing out saves the personal snapshot even after switching to trial",async()=>{
  const f=await setup({saved:record("계정"),guest:record("게스트"),confirm:true});
  await f.auth();
  assert.equal(f.applied[0].profile.name,"계정");
  assert.equal(f.writes.length,0);
  const personal=record("편집");
  assert.ok(f.ctrl.onStateSaved(personal));
  personal.profile.name="나중";
  assert.equal(f.ctrl.onStateSaved(trial()),false);
  await f.press("logout");
  assert.equal(f.writes[0].state_json.profile.name,"편집");
  assert.equal(f.loggedOut,1);
  assert.equal(f.ctrl.isLoggedIn(),false);
});

test("failed or malformed reads block writes until the original data is recovered",async()=>{
  const opts={resume:true,unreadable:true,saved:{profile:"invalid"}};
  const f=await setup(opts);
  assert.ok(f.ctrl.isLoggedIn() && !f.ctrl.isReady());
  assert.equal(f.ctrl.onStateSaved(record("잘못")),false);
  await f.press("retry-save");
  assert.equal(f.writes.length,0);
  opts.unreadable=false;
  await f.press("retry-load");
  assert.equal(f.ctrl.isReady(),false);
  opts.saved=record("원본");
  await f.press("retry-load");
  assert.equal(f.applied[0].profile.name,"원본");
  assert.ok(f.ctrl.isReady());
});

test("sign-out invalidates a late profile response",async()=>{
  const loadGate=deferred();
  const f=await setup({resume:true,loadGate,saved:record("기존 계정")});
  await f.press("logout");
  loadGate.release();
  await tick();
  assert.equal(f.applied.length,0);
  assert.equal(f.loggedOut,1);
});

test("failed saves can be retried and unsaved edits prevent accidental logout",async()=>{
  const opts={resume:true,offline:true};
  const f=await setup(opts);
  f.ctrl.onStateSaved(record("다시"));
  await f.flush();
  assert.match(f.banner,/저장 실패/);
  await f.press("logout");
  assert.ok(f.ctrl.isLoggedIn());
  opts.offline=false;
  await f.press("retry-save");
  assert.equal(f.writes.at(-1).state_json.profile.name,"다시");
  assert.match(f.banner,/저장됨/);
});

test("a switched user cannot receive a pending snapshot, with or without an auth event",async()=>{
  for(const notify of [true,false]){
    const f=await setup({resume:true});
    f.ctrl.onStateSaved(record("이전 계정"));
    f.changeSession(notify);
    await f.flush();
    assert.equal(f.writes.length,0);
    assert.equal(f.loggedOut,Number(notify));
  }
});

test("two edits in flight are serialized",async()=>{
  const saveGate=deferred();
  const f=await setup({resume:true,saveGate});
  f.ctrl.onStateSaved(record("처음"));
  const work=f.flush();
  await tick();
  f.ctrl.onStateSaved(record("다음"));
  assert.equal(f.writes.length,1);
  saveGate.release();
  await work;
  assert.deepEqual(f.writes.map(i=>i.state_json.profile.name),["처음","다음"]);
});

test("expired session triggers a single refresh then saves the same personal record",async()=>{
  const f=await setup({resume:true,expired:true});
  f.ctrl.onStateSaved(record("보존"));
  await f.flush();
  assert.equal(f.refreshed,1);
  assert.deepEqual(f.writes.map(i=>i.user_id),["A","A"]);
  assert.match(f.banner,/저장됨/);
});

test("invalid backup fields cannot enter the pending queue",async()=>{
  const f=await setup({resume:true});
  assert.equal(f.ctrl.onStateSaved({...record("본인"),token:"forbidden"}),false);
  await f.flush();
  assert.equal(f.writes.length,0);
});

test("a previously synced sample is protected until the first explicit replacement",async()=>{
  const opts={resume:true,saved:trial(),confirm:false};
  const f=await setup(opts);
  assert.match(f.banner,/체험 기록 보존/);
  assert.equal(f.ctrl.onStateSaved(record("개인")),false);
  await f.flush();
  assert.equal(f.writes.length,0);
  opts.confirm=true;
  assert.ok(f.ctrl.onStateSaved(record("개인")));
  await f.flush();
  assert.equal(f.writes[0].state_json.profile.name,"개인");
});
