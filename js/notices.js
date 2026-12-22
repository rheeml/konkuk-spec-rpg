/* Unified Konkuk multi-board notice page & home widget.
 * Reads GET /api/notices on local server, data/notices.json on static HTTPS,
 * and window.KU_DATA.notices offline — never live-scrapes university servers from the browser.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const ORDER = ["전체", "학사", "장학", "취창업", "국제", "학생", "일반", "도서관", "현장실습", "eCampus"];
  const SOURCE_LABELS = {
    k2web: "건국대 K2Web",
    library: "상허기념도서관",
    field: "현장실습 시스템",
    ecampus: "건국대 eCampus"
  };

  function sourceLabel(src) {
    const prefix = String(src || "").split(":")[0];
    return SOURCE_LABELS[prefix] || src || "건국대";
  }

  function catClass(cat) {
    const map = {
      "학사": "cat-haksa",
      "장학": "cat-janghak",
      "취창업": "cat-career",
      "국제": "cat-global",
      "학생": "cat-student",
      "일반": "cat-general",
      "도서관": "cat-library",
      "현장실습": "cat-field",
      "eCampus": "cat-ecampus"
    };
    return map[cat] || "cat-general";
  }

  function formatDate(d) {
    return d ? String(d).slice(0, 10).replaceAll("-", ".") : "날짜 확인";
  }

  // Match article IDs, never shared portals (e.g. the placement board).
  function articleKey(link) {
    if (!link) return "";
    try {
      const u = new URL(link);
      const activity = u.pathname.match(/^\/activity\/(\d+)\/?$/);
      if (activity && /^(?:www\.)?linkareer\.com$/.test(u.hostname)) return "activity_" + activity[1];
      if (!/(^|\.)konkuk\.ac\.kr$/.test(u.hostname)) return "";
      const post = u.pathname.match(/\/(?:combBbs|bbs)\/.*?\/(\d+)\/(?:artclView|view)\.do$/i);
      if (post) return "k2web_" + post[1];
      const art = u.searchParams.get("ARTL_NUM");
      if (u.hostname === "ecampus.konkuk.ac.kr" && art) return "ecampus_" + art;
      const library = u.hash.match(/^#\/bbs\/notice\/([\w-]+)/);
      if (u.hostname === "library.konkuk.ac.kr" && library) return "library_" + library[1];
    } catch (_) {}
    return "";
  }

  // Only alias an exact, unambiguous pair of K2Web and eCampus articles.
  let indexedFeed, indexedNotices;
  const mirrors = new Map();
  function canonicalKey(link) {
    const key = articleKey(link);
    if (!key.startsWith("ecampus_")) return key;
    const notices = window.KU_DATA?.notices;
    const feed = window.Campus?.feed?.() || window.KU_DATA?.feed;
    if (notices !== indexedNotices || feed !== indexedFeed) {
      indexedNotices = notices;
      indexedFeed = feed;
      mirrors.clear();
      const groups = new Map(), titles = new Map(), ambiguous = new Set();
      for (const row of [...(notices?.items || []), ...(feed?.items || [])]) {
        const title = String(row.title || "").normalize("NFKC").replace(/\s+/g, " ").trim();
        if (title.length < 18) continue;
        const id = articleKey(row.url);
        if (!id) continue;
        if (titles.has(id) && titles.get(id) !== title) ambiguous.add(id);
        titles.set(id, title);
        if (!groups.has(title)) groups.set(title, new Set());
        groups.get(title).add(id);
      }
      for (const ids of groups.values()) {
        if (ids.size !== 2 || [...ids].some(id => ambiguous.has(id))) continue;
        const campus = [...ids].find(id => id.startsWith("ecampus_"));
        const k2 = [...ids].find(id => id.startsWith("k2web_"));
        if (campus && k2) mirrors.set(campus, k2);
      }
    }
    return mirrors.get(key) || key;
  }

  function hasQuest(state, item) {
    if (!state.customQuests.length) return false;
    const id = item.source_id ? "custom_uni_" + item.source + ":" + item.source_id : "custom_notice_" + item.id;
    // The handbook and certification guides contain many independent offerings.
    if (item.format === "catalog" || item.kind === "catalog" || item.kind === "certificate") {
      return state.customQuests.some(q => q.id === id);
    }
    const key = canonicalKey(item.url) ||
      (item.source === "field:notice" ? "field_" + item.source_id : "");
    return state.customQuests.some(q => q.id === id ||
      (key && (q.id === "custom_notice_" + key || canonicalKey(q.url) === key)));
  }

  function saveQuest(state, quest, save, toast) {
    state.customQuests.push(quest);
    try {
      if (save() !== false) return true;
    } catch (_) {
      toast("퀘스트를 저장하지 못했어요. 다시 시도해 주세요.");
    }
    state.customQuests.pop();
    return false;
  }

  function mount({ getState, save, render, go, toast, escape: esc }) {
    const safeLink = window.Campus?.safeLink || ((u) => (/^https?:\/\//.test(u || "") ? u : ""));
    let snapshot = window.KU_DATA?.notices || { updatedAt: "", total: 0, items: [] };
    let lastItems = [];
    let category = "전체";
    let query = "";
    let page = 1;
    const limit = 10;
    let loading = false;
    let searchTimer = null;

    const isLocalHttp =
      location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(location.hostname);
    const hosted = /^https?:$/.test(location.protocol);
    const intervalMs = 2 * 60 * 60 * 1000;
    let lastCheck = 0;
    let stored = true;
    let drawToken = 0;

    function validRow(row) {
      return [row?.title, row?.category, row?.source, row?.source_id, row?.url]
        .every(value => typeof value === "string" && value.trim()) && safeLink(row.url) &&
        (row.summary_lines == null || (Array.isArray(row.summary_lines) &&
          row.summary_lines.every(line => typeof line === "string")));
    }

    function acceptSnapshot(data) {
      if (!Array.isArray(data?.items) || !data.items.length ||
          (data.total != null && data.total !== data.items.length) ||
          typeof data.updatedAt !== "string" || !Number.isFinite(Date.parse(data.updatedAt)) ||
          Date.parse(data.updatedAt) < Date.parse(snapshot.updatedAt) ||
          !data.items.every(validRow)) return false;
      snapshot = data;
      if (window.KU_DATA) window.KU_DATA.notices = data;
      if (category !== "전체" && !data.items.some(row => row.category === category)) {
        category = "전체";
        page = 1;
      }
      return true;
    }

    function filterLocal(cat, q, p, lim) {
      const items = Array.isArray(snapshot.items) ? snapshot.items : [];
      const counts = {};
      for (const row of items) {
        const c = row.category || "일반";
        counts[c] = (counts[c] || 0) + 1;
      }
      const ql = (q || "").trim().toLowerCase();
      const filtered = items.filter((row) => {
        if (cat && cat !== "전체" && row.category !== cat) return false;
        if (ql) {
          const hay = [
            row.title || "",
            row.category || "",
            row.source || "",
            ...(Array.isArray(row.summary_lines) ? row.summary_lines : [])
          ].join(" ").toLowerCase();
          if (!hay.includes(ql)) return false;
        }
        return true;
      });
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / lim));
      const safePage = Math.min(Math.max(1, p), totalPages);
      const start = (safePage - 1) * lim;
      return {
        updatedAt: snapshot.updatedAt || "",
        total,
        page: safePage,
        limit: lim,
        totalPages,
        categories: Object.entries(counts).map(([name, count]) => ({ name, count })),
        items: filtered.slice(start, start + lim)
      };
    }

    async function fetchPageData() {
      if (isLocalHttp) {
        try {
          const params = new URLSearchParams({
            page: String(page),
            limit: String(limit)
          });
          if (category && category !== "전체") params.set("category", category);
          if (query.trim()) params.set("q", query.trim());
          const res = await fetch("/api/notices?" + params.toString(), {
            cache: "no-store",
            signal: AbortSignal.timeout(8000)
          });
          if (res.ok) {
            const payload = await res.json();
            if (Array.isArray(payload?.items) && payload.items.every(validRow) &&
                Array.isArray(payload.categories) && Number.isInteger(payload.total) &&
                Number.isInteger(payload.page) && Number.isInteger(payload.totalPages)) return payload;
          }
        } catch (_) {}
      }
      return filterLocal(category, query, page, limit);
    }

    async function refreshSnapshot(notify = false) {
      if (loading) return;
      if (!hosted) {
        if (notify) toast("오프라인 저장본 공지를 표시하고 있어요.");
        await drawPage();
        renderWidget();
        return;
      }
      loading = true;
      lastCheck = Date.now();
      const btn = $("reloadUniNotices");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "확인 중…";
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch("data/notices.json", {
          cache: "no-store", credentials: "omit", mode: "same-origin", redirect: "error",
          referrerPolicy: "no-referrer", signal: controller.signal
        });
        if (!res.ok || !acceptSnapshot(await res.json())) throw Error("Invalid snapshot");
        stored = false;
        if (notify) toast(`건국대 통합 공지 ${snapshot.items.length}건을 불러왔어요.`);
      } catch (_) {
        stored = true;
        if (notify) toast("새 공지를 확인하지 못해 기존 목록을 유지해요.");
      } finally {
        clearTimeout(timeout);
        loading = false;
        if (btn) {
          btn.disabled = false;
          btn.textContent = "새로고침";
        }
        await drawPage();
        renderWidget();
      }
    }

    function updateBadge() {
      const badge = $("uniNoticeBadge");
      const count = Array.isArray(snapshot.items) ? snapshot.items.length : 0;
      if (badge) {
        badge.textContent = count > 99 ? "99+" : count ? String(count) : "";
        badge.classList.toggle("hidden", !count);
      }
    }

    async function drawPage() {
      const listEl = $("uniNoticeList");
      if (!listEl) return;
      const token = ++drawToken;
      const data = await fetchPageData();
      if (token !== drawToken) return;
      page = data.page;
      lastItems = Array.isArray(data.items) ? data.items : [];

      const timeEl = $("uniNoticeTime");
      if (timeEl) {
        timeEl.textContent = data.updatedAt
          ? formatDate(data.updatedAt) + (stored ? " 저장본" : " 기준 · 2시간마다 확인")
          : "저장된 공지";
      }

      const catMap = Object.fromEntries((data.categories || []).map((c) => [c.name, c.count]));
      const totalAll = Object.values(catMap).reduce((a, b) => a + b, 0) || data.total;
      const cats = ORDER.filter((name) => name === "전체" || catMap[name] > 0);
      for (const extra of Object.keys(catMap)) {
        if (!cats.includes(extra)) cats.push(extra);
      }

      const catsEl = $("uniNoticeCats");
      if (catsEl) {
        catsEl.innerHTML = cats
          .map((name) => {
            const cnt = name === "전체" ? totalAll : catMap[name] || 0;
            return `<button type="button" data-uni-cat="${esc(name)}" aria-pressed="${category === name}">${esc(name)} <span class="cat-cnt">${cnt}</span></button>`;
          })
          .join("");
      }

      const countEl = $("uniNoticeCount");
      if (countEl) {
        countEl.textContent = `${category} ${data.total}건`;
      }
      const pageInfoEl = $("uniNoticePageInfo");
      if (pageInfoEl) {
        pageInfoEl.textContent = `${data.page} / ${data.totalPages} 페이지`;
      }

      const s = getState();
      listEl.innerHTML = data.items.length
        ? data.items
            .map((item) => {
              const uid = `${item.source}:${item.source_id}`;
              const added = hasQuest(s, item);
              const origin = safeLink(item.url);
              const lines = Array.isArray(item.summary_lines) ? item.summary_lines.slice(0, 3) : [];
              return `<article class="board-card uniNoticeItem">
                <div class="nc-head">
                  <div class="nc-badges">
                    <span class="uni-cat-badge ${catClass(item.category)}">${esc(item.category)}</span>
                    <small class="uni-src">${esc(sourceLabel(item.source))}</small>
                  </div>
                  <span class="uni-date">${esc(formatDate(item.published_at))}</span>
                </div>
                <a class="uni-title" href="${esc(origin)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ↗</a>
                ${
                  lines.length
                    ? `<ul class="notice-summary-list">${lines.map((ln) => `<li>${esc(ln)}</li>`).join("")}</ul>`
                    : ""
                }
                <div class="feed-actions">
                  <a class="btn btn-sm btn-ghost" href="${esc(origin)}" target="_blank" rel="noopener noreferrer">원문 바로가기 ↗</a>
                  <button type="button" class="btn btn-sm btn-ku" data-uni-quest="${esc(uid)}" ${added ? "disabled" : ""}>${added ? "✓ 퀘스트 추가됨" : "+ 퀘스트 추가"}</button>
                </div>
              </article>`;
            })
            .join("")
        : `<div class="board-card emptyFeed">조건에 맞는 공지사항이 없어요.<br>카테고리나 검색어를 변경해 보세요.</div>`;

      const pagerEl = $("uniNoticePager");
      if (pagerEl) {
        pagerEl.classList.toggle("hidden", data.totalPages <= 1);
        pagerEl.innerHTML = `
          <button type="button" class="btn btn-sm btn-ghost" data-uni-page="${data.page - 1}" ${data.page <= 1 ? "disabled" : ""}>← 이전</button>
          <span class="pager-label">${data.page} / ${data.totalPages}</span>
          <button type="button" class="btn btn-sm btn-ghost" data-uni-page="${data.page + 1}" ${data.page >= data.totalPages ? "disabled" : ""}>다음 →</button>
        `;
      }
      updateBadge();
    }

    function renderWidget() {
      const box = $("homeNoticeWidget");
      if (!box) return;
      const items = (snapshot.items || []).slice(0, 3);
      if (!items.length) {
        box.innerHTML = "";
        return;
      }
      box.innerHTML = `<section class="lifeCard notice-widget">
        <div class="list-header">
          <div class="list-header-title">
            <h3>건국대 최근 공지</h3>
            <span class="count-pill">${snapshot.items.length}건</span>
          </div>
          <button type="button" class="plain" data-open="viewNotices">전체 보기 ›</button>
        </div>
        <div class="notice-widget-list">
          ${items
            .map((item) => {
              const origin = safeLink(item.url);
              const firstLine = (item.summary_lines || [])[0] || "";
              return `<a class="notice-widget-row" href="${esc(origin)}" target="_blank" rel="noopener noreferrer">
                <div class="nc-head">
                  <span class="uni-cat-badge ${catClass(item.category)}">${esc(item.category)}</span>
                  <span class="uni-date">${esc(formatDate(item.published_at))}</span>
                </div>
                <strong class="notice-widget-title">${esc(item.title)}</strong>
                ${firstLine ? `<span class="notice-widget-sub">${esc(firstLine)}</span>` : ""}
              </a>`;
            })
            .join("")}
        </div>
      </section>`;
    }

    function bindEvents() {
      const catsEl = $("uniNoticeCats");
      if (catsEl) {
        catsEl.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-uni-cat]");
          if (!btn) return;
          category = btn.dataset.uniCat || "전체";
          page = 1;
          drawPage();
        });
      }

      const searchEl = $("uniNoticeSearch");
      if (searchEl) {
        searchEl.addEventListener("input", (ev) => {
          query = ev.target.value;
          page = 1;
          if (searchTimer) clearTimeout(searchTimer);
          searchTimer = setTimeout(() => drawPage(), 140);
        });
      }

      const pagerEl = $("uniNoticePager");
      if (pagerEl) {
        pagerEl.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-uni-page]");
          if (!btn || btn.disabled) return;
          page = Math.max(1, Number(btn.dataset.uniPage) || 1);
          drawPage();
          $("viewNotices")?.scrollIntoView({ block: "start", behavior: "smooth" });
        });
      }

      const listEl = $("uniNoticeList");
      if (listEl) {
        listEl.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-uni-quest]");
          if (!btn || btn.disabled) return;
          const uid = btn.dataset.uniQuest;
          const item =
            lastItems.find((r) => `${r.source}:${r.source_id}` === uid) ||
            (snapshot.items || []).find((r) => `${r.source}:${r.source_id}` === uid);
          if (!item) return;
          const s = getState();
          const qKey = "custom_uni_" + uid;
          if (hasQuest(s, item)) return;
          const quest = {
            id: qKey,
            title: item.title,
            category: "통합 공지 · " + item.category,
            exp: 250,
            theme: "blue",
            desc: (item.summary_lines || [])[0] || sourceLabel(item.source),
            url: safeLink(item.url)
          };
          if (!saveQuest(s, quest, save, toast)) return;
          btn.disabled = true;
          btn.textContent = "✓ 퀘스트 추가됨";
          render();
          drawPage();
          toast("공지를 퀘스트에 추가했어요. 완료하면 +250 EXP");
        });
      }

      const reloadBtn = $("reloadUniNotices");
      if (reloadBtn) {
        reloadBtn.addEventListener("click", () => refreshSnapshot(true));
      }
    }

    bindEvents();
    updateBadge();
    renderWidget();
    drawPage();
    if (hosted) {
      refreshSnapshot(false);
      const refreshWhenDue = () => {
        if (!document.hidden && Date.now() - lastCheck >= intervalMs) refreshSnapshot();
      };
      setInterval(refreshWhenDue, intervalMs);
      document.addEventListener("visibilitychange", refreshWhenDue);
      window.addEventListener("online", () => {
        if (!document.hidden) refreshSnapshot();
      });
    }

    return {
      drawPage,
      renderWidget,
      refresh: refreshSnapshot
    };
  }

  window.KUNotices = { mount, hasQuest, saveQuest };
})();
