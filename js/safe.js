/* Backup JSON security & integrity validation (merged from Kujunhi-Final).
 * Blocks prototype-pollution keys and credential fields; summarizes before/after state. */
(function(root) {
  "use strict";
  const record = o => !!o && typeof o === "object" && !Array.isArray(o);
  const txt = s => typeof s === "string" && s.length < 50000;
  const num = (v, max = 600) => Number.isFinite(v) && v >= 0 && v <= max;
  const okId = s => txt(s) && s.length > 0 && s.length < 3000 && !/[\x00-\x1F"'<>]/.test(s) && !Object.prototype.hasOwnProperty.call(Object.prototype, s);

  function plain(v, depth = 0) {
    if (depth > 16) throw Error("백업 파일의 중첩 깊이가 너무 깊어요.");
    if (v && typeof v === "object") {
      for (const [key, val] of Object.entries(v)) {
        if (/^(?:__proto__|constructor|prototype|api_?key|token|password|access_token|secret|authorization|refresh_token)$/i.test(key)) {
          throw Error("보안상 복원할 수 없는 항목(" + key + ")이 포함되어 있어요.");
        }
        plain(val, depth + 1);
      }
    }
  }

  function validateBackup(parsed) {
    if (!record(parsed)) throw Error("올바른 쿠준히 백업 JSON 형식이 아닙니다.");
    plain(parsed);
    const s = record(parsed.state) && record(parsed.state.profile) ? parsed.state : parsed;
    if (!record(s) || !record(s.profile) || !Array.isArray(s.experiences)) {
      throw Error("프로필 또는 경험 목록이 없는 백업 파일이에요.");
    }
    const p = s.profile;
    for (const [k, max] of [["totalCred", 600], ["majorCred", 600], ["liberalCred", 600], ["gpa", 4.5], ["toeic", 990]]) {
      if (p[k] != null && !num(Number(p[k]), max)) {
        throw Error("학업 수치(" + k + ")가 허용 범위를 벗어났어요.");
      }
    }
    for (const e of s.experiences) {
      if (!record(e) || !okId(e.id) || !txt(e.title)) {
        throw Error("경험 항목 형식을 확인해 주세요.");
      }
    }
    if (s.reviews != null) {
      if (!Array.isArray(s.reviews) || s.reviews.length > 30 || s.reviews.some(x => !record(x) || !txt(x.draft) || !txt(x.reason))) {
        throw Error("대조한 문장 보관함 형식이 올바르지 않아요.");
      }
    }
    return s;
  }

  function summarize(s) {
    const p = s?.profile || {};
    const expCnt = Array.isArray(s?.experiences) ? s.experiences.length : 0;
    const trackCnt = s?.tracked && typeof s.tracked === "object" ? Object.keys(s.tracked).length : 0;
    const qCnt = (Array.isArray(s?.aiQuests) ? s.aiQuests.length : 0) + (Array.isArray(s?.customQuests) ? s.customQuests.length : 0);
    return `취득 ${Number(p.totalCred) || 0}학점 · 경험 ${expCnt}건 · 활동 ${trackCnt}건 · 퀘스트 ${qCnt}건`;
  }

  function confirmRestore(parsed, previous, confirmFn) {
    const next = validateBackup(parsed);
    const msg = `현재   ${summarize(previous)}\n복원   ${summarize(next)}\n\n현재 기록을 백업 파일 내용으로 바꿀까요?`;
    if (typeof confirmFn === "function" && !confirmFn(msg)) return null;
    return next;
  }

  root.KUSafe = { plain, validateBackup, summarize, confirmRestore };
})(typeof window !== "undefined" ? window : globalThis);
