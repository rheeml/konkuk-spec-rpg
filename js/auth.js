(() => {
  "use strict";

  // Only use the published project's public browser key, never a local credential destination.
  const DEFAULT_SUPABASE_URL = "https://cgvfjyvlwmeixhsfguvr.supabase.co";
  const DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_hDqR6PE9i2VE2j8kpxGFmQ_9DvR_M4b";

  const USERNAME_REGEX = /^[a-z0-9]{3,20}$/;

  function toInternalEmail(username) {
    return `${username.trim().toLowerCase()}@ku-rpg.local`;
  }

  function createController(opts) {
    const { getState, applyState, toast, onReadyAfterAuth, onLogout } = opts;

    let sb = null;
    let currentUser = null;
    let currentProfile = null; // { username, nickname }
    let saveTimer, pending = null, saving = null;
    let canSave = false;
    let legacyTrial = false;
    let submitting = false;
    let signingOut = false;
    let syncStatus = "idle";
    let lastSyncError = "";
    let sessionVersion = 0;
    let tab = "login"; // login | signup
    let checkedUsername = null;
    let isUsernameOk = null;
    let readyTriggered = false;

    function triggerReadyOnce() {
      if (readyTriggered) return;
      readyTriggered = true;
      if (typeof onReadyAfterAuth === "function") onReadyAfterAuth();
    }

    const banner = document.getElementById("authBanner");
    const dialog = document.getElementById("authDialog");
    const openBtn = document.getElementById("btnOpenAuth");

    function initSupabaseClient() {
      if (sb) return sb;
      if (!window.supabase?.createClient) return null;
      try {
        sb = window.supabase.createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_ANON_KEY, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
        });
        sb.auth.onAuthStateChange?.((event, session) => {
          if (event === "SIGNED_OUT" || event === "SIGNED_IN") sessionVersion++;
          if (currentUser && (event === "SIGNED_OUT" ||
              (event === "SIGNED_IN" && session?.user?.id !== currentUser.id))) detachAccount();
        });
      } catch (_) { sb = null; }
      return sb;
    }

    function escapeHtml(s) {
      return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function diagnoseSyncError(err) {
      const msg = String(err?.message || err?.error_description || err || "").trim();
      const code = String(err?.code || err?.status || "").trim();
      const low = (msg + " " + code).toLowerCase();
      if (low.includes("42p01") || low.includes("pgrst205") || low.includes("does not exist") || low.includes("schema cache")) {
        return "DB 테이블(user_app_states)이 없습니다. supabase/schema.sql을 실행해 주세요.";
      }
      if (low.includes("42501") || low.includes("row-level security") || low.includes("permission denied")) {
        return "DB 저장 권한(RLS) 오류입니다. schema.sql 정책을 확인하거나 다시 로그인해 주세요.";
      }
      if (low.includes("jwt") || low.includes("pgrst301") || low.includes("401") || low.includes("refresh") || low.includes("session")) {
        return "로그인 세션이 만료되었습니다. 로그아웃 후 다시 로그인해 주세요.";
      }
      if (low.includes("failed to fetch") || low.includes("networkerror") || low.includes("load failed") || low.includes("aborterror") || low.includes("network")) {
        return "인터넷 연결을 확인하고 다시 시도해 주세요.";
      }
      return "저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.";
    }

    function renderBanner() {
      if (!banner) return;

      // A sample is isolated in memory. Never label it as saved to the account.
      banner.hidden = !currentUser && !!openBtn;
      if (openBtn) {
        const label = currentUser ? "내 계정" : "로그인";
        openBtn.classList.toggle("has-key", !!currentUser);
        openBtn.setAttribute("aria-label", label);
        openBtn.title = currentUser ? "내 계정" : "로그인 / 회원가입";
        const caption = openBtn.querySelector?.("[data-auth-label]");
        if (caption) caption.textContent = label;
      }
      if (currentUser) {
        const nick = currentProfile?.nickname || currentUser.user_metadata?.nickname || "회원";
        const uname = currentProfile?.username || currentUser.user_metadata?.username || "";
        const failed = syncStatus === "error" || syncStatus === "load-error";
        const status = {
          loading: "불러오는 중", saving: "저장 중", saved: "저장됨", empty: "기록 시작",
          legacy: "예전 체험 기록 보존 중",
          error: "저장 실패", "load-error": "불러오기 실패"
        }[syncStatus];
        const label = !failed && canSave && getState()?.sample != null ? "체험 기록은 저장되지 않아요" : status;
        const statusPill = `<span role="status" class="auth-sync-pill${failed ? " is-error" : ""}">${label}</span>`;
        const errLine = failed ? `<div class="auth-banner-err" role="alert">${escapeHtml(lastSyncError)}</div>` : "";
        const retryBtn = failed
          ? `<button type="button" class="auth-banner-btn" data-auth-act="${canSave ? "retry-save" : "retry-load"}">다시 시도</button>`
          : "";
        banner.className = `auth-banner logged-in${failed ? " has-error" : ""}`;
        banner.innerHTML = `
          <div class="auth-banner-text">
            <strong>${escapeHtml(nick)}</strong>${uname ? ` <span class="font-mono-num" style="opacity:0.75;">@${escapeHtml(uname)}</span>` : ""}
            ${statusPill}
            ${errLine}
          </div>
          <div class="auth-banner-actions">
            ${retryBtn}
            <button type="button" class="auth-banner-btn ghost" data-auth-act="logout">로그아웃</button>
          </div>
        `;
        return;
      }

      banner.className = "auth-banner";
      banner.innerHTML = openBtn ? "" : `
        <div class="auth-banner-text">게스트 모드</div>
        <div class="auth-banner-actions">
          <button type="button" class="auth-banner-btn" data-auth-act="open-login">로그인</button>
        </div>
      `;
    }

    function renderModal(errorText = "") {
      if (!dialog) return;
      const isSignup = tab === "signup";

      dialog.innerHTML = `
        <div class="auth-modal-body">
          <div class="auth-modal-head">
            <div>
              <h2 class="auth-modal-title">${isSignup ? "회원가입" : "로그인"}</h2>
              <p class="auth-modal-sub">개인 기록은 계정에 저장돼요. 체험 기록은 제외돼요.</p>
            </div>
            <button type="button" class="auth-close-btn" data-auth-close aria-label="닫기">×</button>
          </div>

          <div class="auth-seg" role="group" aria-label="계정 메뉴">
            <button type="button" class="auth-seg-btn ${!isSignup ? "active" : ""}" data-auth-tab="login" aria-pressed="${!isSignup}">로그인</button>
            <button type="button" class="auth-seg-btn ${isSignup ? "active" : ""}" data-auth-tab="signup" aria-pressed="${isSignup}">회원가입</button>
          </div>

          <form id="authForm" class="auth-form" novalidate>
            <div class="auth-field">
              <label class="auth-label" for="authUsername">아이디 (영문 소문자·숫자 3~20자)</label>
              <div class="auth-row">
                <input id="authUsername" class="auth-input" type="text" maxlength="20" placeholder="예: minsu99" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" required />
                ${isSignup ? `<button type="button" id="authDupBtn" class="auth-dup-btn">중복 확인</button>` : ""}
              </div>
              <p role="status" id="authDupHint" class="auth-feedback ok hidden"></p>
            </div>

            <div class="auth-pw-grid ${isSignup ? "" : "single"}">
              <div class="auth-field">
                <label class="auth-label" for="authPassword">비밀번호 (6자 이상)</label>
                <input id="authPassword" class="auth-input" type="password" placeholder="비밀번호" autocomplete="${isSignup ? "new-password" : "current-password"}" required />
              </div>
              ${isSignup ? `
                <div class="auth-field">
                  <label class="auth-label" for="authPasswordConfirm">비밀번호 확인</label>
                  <input id="authPasswordConfirm" class="auth-input" type="password" placeholder="비밀번호 재입력" autocomplete="new-password" required />
                </div>
              ` : ""}
            </div>

            ${isSignup ? `
              <div class="auth-field">
                <label class="auth-label" for="authNickname">닉네임</label>
                <input id="authNickname" class="auth-input" type="text" maxlength="20" placeholder="예: 건대공대생" required />
              </div>
            ` : ""}

            <p role="alert" id="authErrBox" class="auth-feedback err ${errorText ? "" : "hidden"}">${escapeHtml(errorText)}</p>

            <button type="submit" id="authSubmitBtn" class="auth-submit-btn">
              ${isSignup ? "회원가입 완료" : "로그인"}
            </button>
          </form>

          <button type="button" class="auth-guest-btn" data-auth-close>
            로그인 없이 계속하기
          </button>
        </div>
      `;

      bindModalEvents();
    }

    function showModalError(msg) {
      const box = document.getElementById("authErrBox");
      if (!box) return;
      box.textContent = msg;
      box.classList.toggle("hidden", !msg);
    }

    function bindModalEvents() {
      const enterGuestAndClose = () => {
        if (submitting) return;
        document.getElementById("authForm")?.reset();
        if (dialog.open) dialog.close();
      };

      dialog.oncancel = (e) => {
        e.preventDefault();
        enterGuestAndClose();
      };

      dialog.querySelectorAll("[data-auth-close]").forEach((btn) => {
        btn.addEventListener("click", enterGuestAndClose);
      });

      dialog.querySelectorAll("[data-auth-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (submitting) return;
          tab = btn.dataset.authTab;
          checkedUsername = null;
          isUsernameOk = null;
          renderModal();
        });
      });

      const uInput = document.getElementById("authUsername");
      const dupHint = document.getElementById("authDupHint");
      if (uInput) {
        uInput.addEventListener("input", (ev) => {
          checkedUsername = null;
          isUsernameOk = null;
          if (dupHint) dupHint.classList.add("hidden");
          if (ev.isComposing) return;
          const raw = uInput.value;
          if (/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(raw)) {
            showModalError("한글 키보드가 켜져 있습니다. 한/영 키를 눌러 영문 소문자·숫자로 입력해 주세요.");
          } else if (/[^a-zA-Z0-9]/.test(raw)) {
            showModalError("아이디는 영문 소문자·숫자(3~20자)만 사용할 수 있습니다.");
          } else {
            showModalError("");
          }
        });
        uInput.addEventListener("blur", () => {
          const cleaned = uInput.value.trim().toLowerCase();
          if (uInput.value !== cleaned) uInput.value = cleaned;
        });
      }

      const dupBtn = document.getElementById("authDupBtn");
      if (dupBtn) {
        dupBtn.addEventListener("click", async () => {
          showModalError("");
          const uname = (uInput?.value || "").trim().toLowerCase();
          if (!USERNAME_REGEX.test(uname)) {
            showModalError("아이디는 영문 소문자·숫자 3~20자로 입력해 주세요.");
            return;
          }
          if (!sb && !initSupabaseClient()) {
            showModalError("로그인 서비스에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.");
            return;
          }
          dupBtn.disabled = true;
          dupBtn.textContent = "확인 중";
          try {
            const { data, error } = await sb.rpc("is_username_available", { p_username: uname });
            if (error) throw error;
            if (uInput.value.trim().toLowerCase() !== uname || tab !== "signup") return;
            checkedUsername = uname;
            isUsernameOk = Boolean(data);
            if (isUsernameOk) {
              dupHint.textContent = "✓ 사용 가능한 아이디입니다.";
              dupHint.classList.remove("hidden");
            } else {
              dupHint.classList.add("hidden");
              showModalError("이미 사용 중인 아이디입니다.");
            }
          } catch (err) {
            showModalError("아이디 중복 여부를 확인하지 못했어요. 다시 시도해 주세요.");
          } finally {
            dupBtn.disabled = false;
            dupBtn.textContent = "중복 확인";
          }
        });
      }

      const form = document.getElementById("authForm");
      if (form) {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          if (submitting || currentUser) return;
          showModalError("");

          const uname = (document.getElementById("authUsername")?.value || "").trim().toLowerCase();
          const pw = document.getElementById("authPassword")?.value || "";
          const pw2 = document.getElementById("authPasswordConfirm")?.value || "";
          const nick = (document.getElementById("authNickname")?.value || "").trim();

          if (!USERNAME_REGEX.test(uname)) {
            showModalError("아이디는 영문 소문자·숫자 3~20자로 입력해 주세요.");
            return;
          }
          if (pw.length < 6) {
            showModalError("비밀번호는 6자 이상 입력해 주세요.");
            return;
          }
          if (tab === "signup") {
            if (checkedUsername !== uname || !isUsernameOk) {
              showModalError("아이디 [중복 확인]을 먼저 완료해 주세요.");
              return;
            }
            if (pw !== pw2) {
              showModalError("비밀번호와 비밀번호 확인이 일치하지 않습니다.");
              return;
            }
            if (!nick) {
              showModalError("닉네임을 입력해 주세요.");
              return;
            }
          }

          if (!sb && !initSupabaseClient()) {
            showModalError("로그인 서비스에 연결할 수 없어요. 인터넷 연결을 확인해 주세요.");
            return;
          }

          const submitBtn = document.getElementById("authSubmitBtn");
          submitting = true;
          submitBtn.disabled = true;
          submitBtn.textContent = "처리 중...";

          try {
            const email = toInternalEmail(uname);
            const snapshot = personalCopy(getState());
            const { data, error } = tab === "signup"
              ? await sb.auth.signUp({email, password:pw, options:{data:{username:uname, nickname:nick}}})
              : await sb.auth.signInWithPassword({email, password:pw});
            if (error) {
              if (/already registered/i.test(error.message)) showModalError("이미 사용 중인 아이디입니다.");
              else if (/invalid login credentials/i.test(error.message)) showModalError("아이디 또는 비밀번호를 확인해 주세요.");
              else showModalError("인증에 실패했어요. 연결을 확인해 주세요.");
              return;
            }
            if (!data?.user?.id || data.session?.user?.id !== data.user.id) {
              showModalError("로그인 세션을 열지 못했어요. 잠시 후 다시 시도해 주세요.");
              return;
            }
            if (tab === "signup" && snapshot?.profile && (!snapshot.profile.name || snapshot.profile.name === "건국대 모험가")) {
              snapshot.profile.name = nick;
            }
            dialog.close();
            form.reset();
            await handleAuthenticated(data.user, snapshot);
          } catch (_) {
            showModalError("로그인하지 못했어요. 연결을 확인해 주세요.");
          } finally {
            submitting = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = tab === "signup" ? "회원가입 완료" : "로그인";
            }
          }
        });
      }
    }

    // The delayed save must not re-read a later trial or another user's data.
    function personalCopy(state) {
      if (!state || state.sample != null) return null;
      const copy = JSON.parse(JSON.stringify(state));
      window.KUSafe?.plain(copy);
      return copy;
    }

    async function handleAuthenticated(user, guest = null) {
      currentUser = user;
      canSave = false;
      syncStatus = "loading";
      lastSyncError = "";
      renderBanner();
      try {
        const [profile, row] = await Promise.all([
          sb.from("profiles").select("username, nickname").eq("user_id", user.id).maybeSingle(),
          sb.from("user_app_states").select("state_json").eq("user_id", user.id).maybeSingle()
        ]);
        if (currentUser !== user || signingOut) return;
        if (row.error) throw row.error;
        currentProfile = profile.data;
        const saved = row.data?.state_json;
        if (row.data && (!saved || typeof saved !== "object" || Array.isArray(saved))) {
          throw new Error("Invalid account state");
        }
        legacyTrial = saved?.sample != null;
        const hasSaved = saved && Object.keys(saved).length > 0 && !legacyTrial;
        if (hasSaved) window.KUSafe?.validateBackup(saved);
        // Existing account data wins. Sending genuine guest work is opt-in.
        const importGuest = !hasSaved && guest && (
          guest.profile?.department || guest.experiences?.length || guest.customQuests?.length
        ) && confirm(legacyTrial
          ? "계정에 예전 체험 기록이 있어요. 이 기기의 개인 기록으로 바꿀까요?"
          : "이 계정에 개인 기록이 없어요. 이 기기의 개인 기록을 계정에 저장할까요?");
        applyState(hasSaved ? saved : importGuest ? guest : null);
        canSave = true;
        syncStatus = hasSaved ? "saved" : legacyTrial ? "legacy" : "empty";
        if (importGuest) {
          legacyTrial = false;
          onStateSaved(guest);
        }
      } catch (_) {
        if (currentUser !== user) return;
        canSave = false;
        syncStatus = "load-error";
        lastSyncError = "기존 기록 보호를 위해 저장을 멈췄어요. 연결과 저장 데이터를 확인해 주세요.";
      }
      renderBanner();
    }

    async function upsertStateToDb(user, snapshot) {
      // Re-check the session before writing and after a token refresh.
      for (let attempt = 0; attempt < 2; attempt++) {
        const { data, error } = attempt ? await sb.auth.refreshSession() : await sb.auth.getSession();
        if (currentUser !== user) return;
        if (!data?.session && !attempt && !error) continue;
        if (error || data?.session?.user?.id !== user.id) throw error || new Error("Session changed");
        const result = await sb.from("user_app_states").upsert(
          {user_id:user.id, state_json:snapshot}, {onConflict:"user_id"}
        );
        if (!result.error) return;
        const code = String(result.error.code || result.error.message);
        if (attempt || !/jwt|pgrst301|401|expired/i.test(code)) throw result.error;
      }
    }

    async function flush() {
      clearTimeout(saveTimer);
      if (saving) return saving;
      if (!pending || !currentUser || !canSave) return;
      const user = currentUser;
      // One writer per account. A newer edit that arrives in flight remains queued.
      saving = (async () => {
        while (currentUser === user && pending && canSave) {
          const snapshot = pending;
          try {
            await upsertStateToDb(user, snapshot);
          } catch (err) {
            if (currentUser !== user) return;
            syncStatus = "error";
            lastSyncError = diagnoseSyncError(err);
            break;
          }
          if (currentUser !== user) return;
          if (snapshot === pending) pending = null;
          syncStatus = pending ? "saving" : "saved";
        }
        renderBanner();
      })();
      try { await saving; } finally { if (currentUser === user) saving = null; }
    }

    function onStateSaved(state) {
      if (!canSave || signingOut || !currentUser || !sb) return false;
      let snapshot;
      try { snapshot = personalCopy(state); } catch (_) { return false; }
      if (!snapshot) return false;
      if (legacyTrial && !confirm("예전 체험 기록이 계정에 남아 있어요. 지금 작성한 개인 기록으로 바꿀까요?")) return false;
      legacyTrial = false;
      pending = snapshot;
      syncStatus = "saving";
      renderBanner();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(flush, 450);
      return true;
    }

    function detachAccount() {
      if (!currentUser) return;
      clearTimeout(saveTimer);
      currentUser = currentProfile = pending = saving = null;
      canSave = false;
      legacyTrial = false;
      syncStatus = "idle";
      lastSyncError = "";
      renderBanner();
      onLogout?.();
    }

    async function logout() {
      if (!currentUser || signingOut) return;
      signingOut = true;
      const user = currentUser;
      try {
        await flush();
        if (currentUser !== user) return;
        if (pending && !confirm("저장하지 못한 변경이 있어요. 변경을 버리고 로그아웃할까요?")) return;
        const { error } = await sb.auth.signOut({scope:"local"});
        if (error) throw error;
        if (currentUser === user) detachAccount();
        toast("로그아웃했어요.");
      } catch (_) {
        if (currentUser === user && syncStatus === "loading") {
          syncStatus = "load-error";
          lastSyncError = "기록을 다시 불러와 주세요.";
          renderBanner();
        }
        toast("로그아웃하지 못했어요. 연결을 확인해 주세요.");
      } finally { signingOut = false; }
    }

    if (banner) banner.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-auth-act]")?.dataset.authAct;
      if (!act || signingOut) return;
      if (act === "open-login") openModal();
      if (act === "logout") await logout();
      if (act === "retry-load" && currentUser && syncStatus === "load-error") {
        await handleAuthenticated(currentUser);
      }
      if (act === "retry-save" && canSave && pending) {
        syncStatus = "saving";
        renderBanner();
        await flush();
      }
    });

    function openModal(initialTab = "login") {
      if (currentUser || submitting || signingOut) return;
      tab = initialTab;
      checkedUsername = null;
      isUsernameOk = null;
      renderModal();
      if (dialog && !dialog.open) dialog.showModal();
      requestAnimationFrame(() => document.getElementById("authUsername")?.focus());
    }

    if (openBtn) openBtn.addEventListener("click", () => {
      if (currentUser) banner?.scrollIntoView({block:"center"});
      else openModal();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && pending) flush();
    });

    async function boot() {
      renderBanner();
      try {
        if (!initSupabaseClient()) return;
        const version = sessionVersion;
        const { data, error } = await sb.auth.getSession();
        if (version !== sessionVersion || submitting || currentUser) return;
        if (error) throw error;
        if (data?.session?.user) {
          if (dialog?.open) dialog.close();
          await handleAuthenticated(data.session.user);
        }
      } catch (_) {
        toast("로그인 연결을 확인해 주세요. 게스트로 계속 이용할 수 있어요.");
      } finally { triggerReadyOnce(); }
    }

    if (!window.supabase) {
      document.getElementById("kuSupabaseSdk")?.addEventListener("load", boot, {once:true});
    }
    // Defer callbacks until the host has assigned its controller reference.
    Promise.resolve().then(boot);
    return {
      isLoggedIn: () => Boolean(currentUser),
      isReady: () => canSave && !signingOut,
      openModal,
      onStateSaved,
      refresh: renderBanner
    };
  }

  window.KuAuth = { mount: createController };
})();
