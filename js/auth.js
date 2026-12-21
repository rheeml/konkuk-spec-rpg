(() => {
  "use strict";

  /* =========================================================================
     Supabase 연결 설정
     - 배포 시 아래 2줄에 본인 Supabase Project URL & Anon Public Key를 넣으면
       모든 접속자가 별도 설정 없이 바로 회원가입/로그인/DB 저장을 사용할 수 있습니다.
     - 비워둔 상태에서도 모달 하단 [⚙️ Supabase DB 연결 설정]에서 브라우저에 직접 입력 가능합니다.
     ========================================================================= */
  const DEFAULT_SUPABASE_URL = "https://cgvfjyvlwmeixhsfguvr.supabase.co";
  const DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_hDqR6PE9i2VE2j8kpxGFmQ_9DvR_M4b";

  const SB_CFG_KEY = "ku_supabase_cfg_v1";
  const GUEST_SESSION_KEY = "ku_guest_session_state_v1";
  const GUEST_ACK_KEY = "ku_guest_ack_v1";
  const USERNAME_REGEX = /^[a-z0-9]{3,20}$/;

  function toInternalEmail(username) {
    return `${username.trim().toLowerCase()}@ku-rpg.local`;
  }

  function readSavedConfig() {
    try {
      const raw = localStorage.getItem(SB_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.url && parsed.anonKey) return parsed;
      }
    } catch (_) {}
    if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_ANON_KEY) {
      return { url: DEFAULT_SUPABASE_URL.trim(), anonKey: DEFAULT_SUPABASE_ANON_KEY.trim() };
    }
    return { url: "", anonKey: "" };
  }

  function createController(opts) {
    const { getState, applyState, toast, onReadyAfterAuth } = opts;

    let sb = null;
    let currentUser = null;
    let currentProfile = null; // { username, nickname }
    let saveTimer = null;
    let syncStatus = "idle"; // idle | saving | saved | error
    let lastSyncError = "";
    let pendingGuestState = null;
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
      const cfg = readSavedConfig();
      if (!cfg.url || !cfg.anonKey || !window.supabase || typeof window.supabase.createClient !== "function") {
        sb = null;
        return null;
      }
      sb = window.supabase.createClient(cfg.url, cfg.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false
        }
      });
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
        return "네트워크 또는 Supabase 연결 실패입니다. 연결 확인 후 '다시 저장'을 눌러 주세요.";
      }
      return msg ? `DB 저장 실패 (${msg})` : "알 수 없는 DB 저장 오류가 발생했습니다.";
    }

    function renderBanner() {
      if (!banner) return;

      // 1) 기존 DB 데이터가 있는데 체험 데이터를 덮어쓸지 묻는 배너
      if (currentUser && pendingGuestState) {
        banner.className = "auth-banner conflict";
        banner.innerHTML = `
          <div class="auth-banner-text">기존 저장 데이터가 있습니다. 게스트 모드 데이터로 덮어쓸까요?</div>
          <div class="auth-banner-actions">
            <button type="button" class="auth-banner-btn" data-auth-act="overwrite">게스트 데이터로 저장</button>
            <button type="button" class="auth-banner-btn ghost" data-auth-act="keepdb">기존 데이터 유지</button>
          </div>
        `;
        return;
      }

      // 2) 로그인 완료 상태
      if (currentUser) {
        const nick = currentProfile?.nickname || currentUser.user_metadata?.nickname || "회원";
        const uname = currentProfile?.username || currentUser.user_metadata?.username || "";
        const statusPill =
          syncStatus === "saving"
            ? `<span class="auth-sync-pill">저장 중...</span>`
            : syncStatus === "error"
              ? `<button type="button" class="auth-sync-pill is-error" data-auth-act="show-sync-error" title="${escapeHtml(lastSyncError || "저장 오류 상세 보기")}">⚠ 저장 오류</button>`
              : `<span class="auth-sync-pill">✓ DB 저장됨</span>`;
        const errLine = syncStatus === "error" && lastSyncError
          ? `<div class="auth-banner-err">이 기기에는 저장됨 · ${escapeHtml(lastSyncError)}</div>`
          : "";
        const retryBtn = syncStatus === "error"
          ? `<button type="button" class="auth-banner-btn" data-auth-act="retry-save">다시 저장</button>`
          : "";

        banner.className = `auth-banner logged-in${syncStatus === "error" ? " has-error" : ""}`;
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
        if (openBtn) openBtn.classList.add("has-key");
        return;
      }

      // 3) 비로그인 게스트 모드
      banner.className = "auth-banner";
      banner.innerHTML = `
        <div class="auth-banner-text">현재 게스트 모드입니다. 데이터는 서버에 저장되지 않습니다.</div>
        <div class="auth-banner-actions">
          <button type="button" class="auth-banner-btn" data-auth-act="open-signup">로그인하고 저장하기</button>
        </div>
      `;
      if (openBtn) openBtn.classList.remove("has-key");
    }

    function renderModal(errorText = "") {
      if (!dialog) return;
      const isSignup = tab === "signup";

      dialog.innerHTML = `
        <div class="auth-modal-body">
          <div class="auth-modal-head">
            <div>
              <h2 class="auth-modal-title">${isSignup ? "3초 회원가입" : "로그인"}</h2>
              <p class="auth-modal-sub">아이디·비밀번호만으로 내 학점과 퀘스트를 DB에 영구 저장하세요</p>
            </div>
            <button type="button" class="auth-close-btn" data-auth-close aria-label="닫기">×</button>
          </div>

          <div class="auth-seg" role="tablist">
            <button type="button" class="auth-seg-btn ${!isSignup ? "active" : ""}" data-auth-tab="login">로그인</button>
            <button type="button" class="auth-seg-btn ${isSignup ? "active" : ""}" data-auth-tab="signup">회원가입</button>
          </div>

          <form id="authForm" class="auth-form" novalidate>
            <div class="auth-field">
              <label class="auth-label" for="authUsername">아이디 (영문 소문자·숫자 3~20자)</label>
              <div class="auth-row">
                <input id="authUsername" class="auth-input" type="text" maxlength="20" placeholder="예: minsu99" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="username" required />
                ${isSignup ? `<button type="button" id="authDupBtn" class="auth-dup-btn">중복 확인</button>` : ""}
              </div>
              <p id="authDupHint" class="auth-feedback ok hidden"></p>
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

            <p id="authErrBox" class="auth-feedback err ${errorText ? "" : "hidden"}">${escapeHtml(errorText)}</p>

            <button type="submit" id="authSubmitBtn" class="auth-submit-btn">
              ${isSignup ? "회원가입 완료" : "로그인"}
            </button>
          </form>

          <button type="button" class="auth-guest-btn" data-auth-close>
            게스트 모드로 계속하기 →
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
        try { sessionStorage.setItem(GUEST_ACK_KEY, "1"); } catch (_) {}
        if (dialog.open) dialog.close();
        triggerReadyOnce();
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
            showModalError("아래 [⚙️ Supabase DB 연결 설정]에 Project URL과 Anon Key를 먼저 저장해 주세요.");
            return;
          }
          dupBtn.disabled = true;
          dupBtn.textContent = "확인 중";
          try {
            const { data, error } = await sb.rpc("is_username_available", { p_username: uname });
            if (error) throw error;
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
            showModalError(`중복 확인 오류: ${err.message || "supabase/schema.sql 실행 여부를 확인해 주세요."}`);
          } finally {
            dupBtn.disabled = false;
            dupBtn.textContent = "중복 확인";
          }
        });
      }

      const sbSaveBtn = document.getElementById("sbSaveCfgBtn");
      const sbClearBtn = document.getElementById("sbClearCfgBtn");
      if (sbSaveBtn) {
        sbSaveBtn.addEventListener("click", async () => {
          const url = (document.getElementById("sbUrlInput")?.value || "").trim();
          const anonKey = (document.getElementById("sbKeyInput")?.value || "").trim();
          if (!url || !anonKey) {
            showModalError("Supabase Project URL과 Anon Key를 모두 입력해 주세요.");
            return;
          }
          localStorage.setItem(SB_CFG_KEY, JSON.stringify({ url, anonKey }));
          initSupabaseClient();
          if (!sb) {
            showModalError("Supabase SDK를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.");
            return;
          }
          toast("Supabase 연결이 저장되었습니다.");
          renderModal();
        });
      }
      if (sbClearBtn) {
        sbClearBtn.addEventListener("click", () => {
          localStorage.removeItem(SB_CFG_KEY);
          sb = null;
          toast("Supabase 연결 설정을 초기화했습니다.");
          renderModal();
        });
      }

      const form = document.getElementById("authForm");
      if (form) {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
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
            showModalError("아래 [⚙️ Supabase DB 연결 설정]에 Project URL과 Anon Key를 먼저 저장해 주세요.");
            return;
          }

          const submitBtn = document.getElementById("authSubmitBtn");
          submitBtn.disabled = true;
          submitBtn.textContent = "처리 중...";

          try {
            // 체험 중이던 현재 데이터를 로그인 직전에 스냅샷
            const guestSnapshot = JSON.parse(JSON.stringify(getState()));
            const email = toInternalEmail(uname);

            if (tab === "signup") {
              const { data, error } = await sb.auth.signUp({
                email,
                password: pw,
                options: { data: { username: uname, nickname: nick } }
              });
              if (error) {
                if (String(error.message).toLowerCase().includes("already registered")) {
                  throw new Error("이미 사용 중인 아이디입니다.");
                }
                throw error;
              }
              if (!data.session) {
                throw new Error("Supabase에서 Confirm email 옵션을 끄고 다시 시도해 주세요.");
              }
              if (guestSnapshot.profile && (!guestSnapshot.profile.name || guestSnapshot.profile.name === "건국대 모험가")) {
                guestSnapshot.profile.name = nick;
              }
              await handleAuthenticated(data.user, guestSnapshot, true);
              try { sessionStorage.setItem(GUEST_ACK_KEY, "1"); } catch (_) {}
              dialog.close();
              triggerReadyOnce();
            } else {
              const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });
              if (error) throw new Error("아이디 또는 비밀번호가 일치하지 않습니다.");
              await handleAuthenticated(data.user, guestSnapshot, true);
              try { sessionStorage.setItem(GUEST_ACK_KEY, "1"); } catch (_) {}
              dialog.close();
              triggerReadyOnce();
            }
          } catch (err) {
            showModalError(err.message || "인증 처리 중 오류가 발생했습니다.");
          } finally {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = tab === "signup" ? "회원가입 완료" : "로그인";
            }
          }
        });
      }
    }

    async function upsertStateToDb(userId, nextState) {
      if (!sb || !userId) return false;
      syncStatus = "saving";
      lastSyncError = "";
      renderBanner();
      try {
        const { data: sessData } = await sb.auth.getSession();
        if (!sessData?.session) {
          await sb.auth.refreshSession();
        }
        let { error } = await sb.from("user_app_states").upsert(
          { user_id: userId, state_json: nextState },
          { onConflict: "user_id" }
        );
        if (error) {
          const low = `${error.message || ""} ${error.code || ""}`.toLowerCase();
          if (low.includes("jwt") || low.includes("pgrst301") || low.includes("401") || low.includes("expired")) {
            const { data: refreshed } = await sb.auth.refreshSession();
            if (refreshed?.session) {
              const retryRes = await sb.from("user_app_states").upsert(
                { user_id: userId, state_json: nextState },
                { onConflict: "user_id" }
              );
              error = retryRes.error;
            }
          }
        }
        if (error) {
          syncStatus = "error";
          lastSyncError = diagnoseSyncError(error);
          console.error("[KuAuth upsert]", error.code || "", error.message);
          renderBanner();
          return false;
        }
        syncStatus = "saved";
        lastSyncError = "";
        renderBanner();
        return true;
      } catch (err) {
        syncStatus = "error";
        lastSyncError = diagnoseSyncError(err);
        console.error("[KuAuth upsert exception]", err?.message || err);
        renderBanner();
        return false;
      }
    }

    async function handleAuthenticated(user, guestSnapshot = null, fromGuestAction = false) {
      currentUser = user;
      pendingGuestState = null;
      lastSyncError = "";

      // 프로필 조회
      try {
        const { data: prof } = await sb
          .from("profiles")
          .select("username, nickname")
          .eq("user_id", user.id)
          .maybeSingle();
        currentProfile = prof || {
          username: user.user_metadata?.username || "",
          nickname: user.user_metadata?.nickname || "회원"
        };
      } catch (_) {
        currentProfile = {
          username: user.user_metadata?.username || "",
          nickname: user.user_metadata?.nickname || "회원"
        };
      }

      // DB 저장 상태 조회
      let row = null;
      let loadError = null;
      try {
        const res = await sb
          .from("user_app_states")
          .select("state_json")
          .eq("user_id", user.id)
          .maybeSingle();
        row = res.data;
        loadError = res.error;
      } catch (err) {
        loadError = err;
      }

      if (loadError) {
        syncStatus = "error";
        lastSyncError = diagnoseSyncError(loadError);
        console.error("[KuAuth load]", loadError.code || "", loadError.message || loadError);
        renderBanner();
        return;
      }

      if (fromGuestAction && guestSnapshot) {
        const hasGuestWork = Boolean(
          guestSnapshot.profile?.department ||
          (guestSnapshot.experiences && guestSnapshot.experiences.length > 0) ||
          (guestSnapshot.customQuests && guestSnapshot.customQuests.length > 0)
        );

        if (!row || !row.state_json || Object.keys(row.state_json).length === 0) {
          // 신규 계정 -> 체험 중 데이터를 즉시 DB에 영구 저장
          applyState(guestSnapshot);
          const ok = await upsertStateToDb(user.id, guestSnapshot);
          sessionStorage.removeItem(GUEST_SESSION_KEY);
          if (ok) toast("게스트 모드 데이터가 계정에 영구 저장되었습니다!");
        } else if (hasGuestWork) {
          // 기존 DB 데이터가 이미 있으면 덮어쓰기 전 확인 배너 표시
          applyState(row.state_json);
          pendingGuestState = guestSnapshot;
          syncStatus = "saved";
          toast("로그인 완료! 기존 데이터를 불러왔습니다.");
        } else {
          applyState(row.state_json);
          syncStatus = "saved";
          toast("로그인 완료! 저장된 데이터를 불러왔습니다.");
        }
      } else if (row && row.state_json && Object.keys(row.state_json).length > 0) {
        applyState(row.state_json);
        syncStatus = "saved";
      } else {
        syncStatus = "saved";
      }

      renderBanner();
    }

    // 배너 버튼 이벤트 위임
    if (banner) {
      banner.addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-auth-act]");
        if (!btn) return;
        const act = btn.dataset.authAct;
        if (act === "open-signup") {
          openModal("signup");
        } else if (act === "show-sync-error") {
          toast(lastSyncError || "DB 저장 중 오류가 발생했습니다.");
        } else if (act === "retry-save" && currentUser) {
          const latest = typeof getState === "function" ? getState() : {};
          const ok = await upsertStateToDb(currentUser.id, latest);
          toast(ok ? "DB에 다시 저장했습니다!" : (lastSyncError || "DB 저장에 실패했습니다."));
        } else if (act === "logout") {
          if (sb) await sb.auth.signOut();
          currentUser = null;
          currentProfile = null;
          pendingGuestState = null;
          syncStatus = "idle";
          lastSyncError = "";
          renderBanner();
          toast("로그아웃되어 게스트 모드로 전환되었습니다.");
        } else if (act === "overwrite" && currentUser && pendingGuestState) {
          const snap = pendingGuestState;
          pendingGuestState = null;
          applyState(snap);
          const ok = await upsertStateToDb(currentUser.id, snap);
          sessionStorage.removeItem(GUEST_SESSION_KEY);
          if (ok) toast("게스트 데이터로 계정을 업데이트했습니다.");
        } else if (act === "keepdb") {
          pendingGuestState = null;
          sessionStorage.removeItem(GUEST_SESSION_KEY);
          renderBanner();
          toast("기존 저장 데이터를 유지했습니다.");
        }
      });
    }

    if (openBtn) {
      openBtn.addEventListener("click", () => {
        if (currentUser) {
          toast(`${currentProfile?.nickname || "회원"} 계정으로 DB 저장 중입니다.`);
        } else {
          openModal("signup");
        }
      });
    }

    function openModal(initialTab = "signup") {
      tab = initialTab;
      checkedUsername = null;
      isUsernameOk = null;
      renderModal();
      if (dialog && !dialog.open) dialog.showModal();
      requestAnimationFrame(() => {
        const u = document.getElementById("authUsername");
        if (u) u.focus();
      });
    }

    // 앱 state 저장 시 호출되는 분기 훅 (로그인 -> DB upsert / 체험 -> sessionStorage 임시 기록)
    function onStateSaved(nextState) {
      if (currentUser && sb) {
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          const latest = typeof getState === "function" ? getState() : nextState;
          upsertStateToDb(currentUser.id, latest);
        }, 450);
      } else {
        try {
          sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(nextState));
        } catch (_) {}
      }
    }

    // 초기 세션 복구 및 첫 접속 시 로그인 창 자동 표시
    async function boot() {
      renderBanner();
      const guestAcked = (() => {
        try { return sessionStorage.getItem(GUEST_ACK_KEY) === "1"; } catch (_) { return false; }
      })();

      if (initSupabaseClient()) {
        try {
          const { data } = await sb.auth.getSession();
          if (data?.session?.user) {
            await handleAuthenticated(data.session.user, null, false);
            triggerReadyOnce();
            return;
          }
        } catch (_) {}
      }

      if (!guestAcked) {
        openModal("login");
      } else {
        triggerReadyOnce();
      }
    }

    boot();

    return {
      isLoggedIn: () => Boolean(currentUser),
      openModal,
      onStateSaved
    };
  }

  window.KuAuth = { mount: createController };
})();
