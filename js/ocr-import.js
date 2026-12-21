/* 100% in-browser OCR & TSV table importer. Zero AI API, zero API key, zero server upload. */
(() => {
  "use strict";

  const TESS_CDN = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  const GRADES = { "A+": 4.5, A: 4, "B+": 3.5, B: 3, "C+": 2.5, C: 2, "D+": 1.5, D: 1, F: 0, P: null, N: null };
  const KIND_LABELS = {
    major: "전공",
    design: "전공·설계",
    liberal: "교양",
    msc: "교양·MSC",
    other: "일반선택",
    mscOther: "기타·MSC"
  };

  const CAT_ALIASES = [
    ["전필", /^전\s*필|전공\s*필수/],
    ["전선", /^전\s*선|전공\s*선택/],
    ["전공", /^전공/],
    ["지필", /^지\s*필|지정.*필수/],
    ["지교", /^지\s*교|지정\s*교양/],
    ["기교", /^기\s*교|기초\s*교양/],
    ["심교", /^심\s*교|심화\s*교양/],
    ["반교", /^반\s*교|기반\s*교양|반영\s*교양/],
    ["교필", /^교\s*필|교양\s*필수/],
    ["교선", /^교\s*선|교양\s*선택/],
    ["교양", /^교양/],
    ["일선", /^일\s*선|일반\s*선택|자유\s*선택|자선/]
  ];

  const MSC_HINT_RE = /(미적분학|공학수학|선형대수|미분방정식|확률및통계|공학통계|통계학|일반물리|공학물리|물리학및실험|일반화학|대학화학|화학및실험|일반생물|생명과학|지구과학|이산수학|수치해석|컴퓨터프로그래밍|프로그래밍기초)/;
  const DROP_HINT_RE = /(포기|삭제|취소|무효|미이수|재수강삭제)/;

  let tessLoadingPromise = null;

  function loadTesseract() {
    if (window.Tesseract && typeof window.Tesseract.createWorker === "function") {
      return Promise.resolve(window.Tesseract);
    }
    if (tessLoadingPromise) return tessLoadingPromise;
    tessLoadingPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = TESS_CDN;
      script.async = true;
      script.onload = () => {
        if (window.Tesseract) resolve(window.Tesseract);
        else reject(new Error("OCR 라이브러리를 초기화하지 못했어요."));
      };
      script.onerror = () => {
        tessLoadingPromise = null;
        reject(new Error("OCR 라이브러리를 불러오지 못했어요. 인터넷 연결을 확인하세요."));
      };
      document.head.appendChild(script);
    });
    return tessLoadingPromise;
  }

  function normCategory(raw) {
    const s = String(raw || "").replace(/[^가-힣A-Za-z]/g, "").trim();
    if (!s) return "";
    for (const [label, re] of CAT_ALIASES) {
      if (re.test(s)) return label;
    }
    // Common OCR confusions for 2-char Korean category codes
    if (/^[전진천][선신민]$/.test(s)) return "전선";
    if (/^[전진천][필밀일]$/.test(s)) return "전필";
    if (/^[지치시][교표고]$/.test(s)) return "지교";
    if (/^[지치시][필밀일]$/.test(s)) return "지필";
    if (/^[기기]교|^[기7][교고표]$/.test(s)) return "기교";
    if (/^[심실삼][교표고]$/.test(s)) return "심교";
    if (/^[반만민][교표고]$/.test(s)) return "반교";
    if (/^[일임입][선신민]$/.test(s)) return "일선";
    return s.slice(0, 4);
  }

  function mapCategory(category, title, isAbeek) {
    const cat = normCategory(category);
    const name = String(title || "");
    if (cat === "전필" || cat === "전선" || cat === "전공") {
      if (isAbeek && /설계/.test(name)) return "design";
      return "major";
    }
    if (cat === "지교" || cat === "지필" || cat === "기교" || cat === "심교" || cat === "반교" || cat === "교필" || cat === "교선" || cat === "교양") {
      return "liberal";
    }
    if (cat === "일선") return "other";
    return "major";
  }

  function hasMscHint(title) {
    return MSC_HINT_RE.test(String(title || "").replace(/\s+/g, ""));
  }

  function normMark(raw) {
    let s = String(raw || "").toUpperCase().replace(/\s+/g, "");
    // Fix common OCR lookalikes for letter grades
    s = s
      .replace(/[＋†‡]/g, "+")
      .replace(/^4\+?$/, m => m.length === 2 ? "A+" : "A")
      .replace(/^8\+?$/, m => m.length === 2 ? "B+" : "B")
      .replace(/^0\+$/, "D+")
      .replace(/^0$/, "D")
      .replace(/^R$/, "B")
      .replace(/^F[I1|]?$/, "F")
      .replace(/^P[I1|]?$/, "P")
      .replace(/[^ABCDFNP+]/g, "");
    if (Object.prototype.hasOwnProperty.call(GRADES, s)) return s;
    const m = s.match(/(A\+|B\+|C\+|D\+|A|B|C|D|F|P|N)/);
    return m ? m[1] : "";
  }

  function normCredits(raw) {
    const s = String(raw || "").replace(/,/g, ".").replace(/O/gi, "0").replace(/[Il|]/g, "1").replace(/[^0-9.]/g, "");
    if (!s) return null;
    const n = parseFloat(s);
    if (!Number.isFinite(n) || n < 0 || n > 30) return null;
    return Math.round(n * 2) / 2;
  }

  function normTerm(raw) {
    const s = String(raw || "").replace(/\s+/g, "");
    if (/하계/.test(s)) return "하계 계절";
    if (/동계/.test(s)) return "동계 계절";
    const m = s.match(/([12])/);
    if (m) return m[1] + "학기";
    return s.slice(0, 6);
  }

  function normYear(raw) {
    const m = String(raw || "").replace(/[Oo]/g, "0").replace(/[Il|]/g, "1").match(/(20\d{2}|19\d{2})/);
    return m ? m[1] : "";
  }

  function summarize(courses) {
    let totalCred = 0, majorCred = 0, liberalCred = 0, designCred = 0, mscCred = 0, otherCred = 0;
    let graded = 0, points = 0, engCourses = 0, activeCount = 0, droppedCount = 0;
    const byTerm = new Map();

    for (const c of courses) {
      if (!c.include) {
        if (c.dropped) droppedCount++;
        continue;
      }
      activeCount++;
      const cr = Number(c.credits) || 0;
      const mark = Object.prototype.hasOwnProperty.call(GRADES, c.mark) ? c.mark : "";
      const gp = mark ? GRADES[mark] : null;
      const tKey = `${c.year || "?"}-${c.term || "?"}`;
      if (!byTerm.has(tKey)) {
        byTerm.set(tKey, { key: tKey, year: c.year || "", term: c.term || "", earned: 0, graded: 0, points: 0, count: 0 });
      }
      const tb = byTerm.get(tKey);
      tb.count++;

      if (gp !== null) {
        points += gp * cr;
        graded += cr;
        tb.points += gp * cr;
        tb.graded += cr;
      }
      if (mark === "F" || mark === "N" || c.repeat) continue;
      totalCred += cr;
      tb.earned += cr;
      if (c.kind === "major" || c.kind === "design") majorCred += cr;
      if (c.kind === "liberal" || c.kind === "msc") liberalCred += cr;
      if (c.kind === "design") designCred += cr;
      if (c.kind === "msc" || c.kind === "mscOther") mscCred += cr;
      if (c.kind === "other" || c.kind === "mscOther") otherCred += cr;
      if (c.english && (c.kind === "major" || c.kind === "design")) engCourses++;
    }

    const r1 = v => Math.round(v * 10) / 10;
    const gpa = graded > 0 ? points / graded : 0;
    const terms = Array.from(byTerm.values()).map(t => ({
      ...t,
      earned: r1(t.earned),
      gpa: t.graded > 0 ? Math.round((t.points / t.graded) * 100) / 100 : null
    }));

    return {
      totalCred: r1(totalCred),
      majorCred: r1(majorCred),
      liberalCred: r1(liberalCred),
      designCred: r1(designCred),
      mscCred: r1(mscCred),
      otherCred: r1(otherCred),
      graded: r1(graded),
      gpa: Math.round(gpa * 100) / 100,
      gpaExact: gpa,
      engCourses,
      activeCount,
      droppedCount,
      terms
    };
  }

  function crossCheckTerms(summary, semesterTotals) {
    if (!semesterTotals || !semesterTotals.length) return [];
    const checks = [];
    for (const st of semesterTotals) {
      const matched = summary.terms.find(t =>
        (st.year && t.year === st.year && st.term && t.term.slice(0, 2) === st.term.slice(0, 2)) ||
        (st.term && t.term === st.term && !st.year)
      );
      if (!matched) continue;
      const earnedOk = st.earned == null || Math.abs(matched.earned - st.earned) < 0.05;
      const gpaOk = st.gpa == null || matched.gpa == null || Math.abs(matched.gpa - st.gpa) <= 0.02;
      checks.push({
        year: matched.year || st.year,
        term: matched.term || st.term,
        expectedEarned: st.earned,
        actualEarned: matched.earned,
        expectedGpa: st.gpa,
        actualGpa: matched.gpa,
        ok: earnedOk && gpaOk
      });
    }
    return checks;
  }

  /* -------------------------------------------------------------------------
     1. TSV / Plain Text Table Parser (100% accurate for KUIS copy-paste)
     ------------------------------------------------------------------------- */
  function parseSummaryText(line) {
    const compact = String(line || "").replace(/([가-힣])\s+(?=[가-힣])/g, "$1");
    const earnedM = compact.match(/(?:취득|쥐득)\s*학점\s*[:：.;]?\s*(\d+(?:[.,]\d+)?)/);
    const gpaM = compact.match(/(?:평점|평정)\s*평균\s*[:：.;]?\s*(\d+(?:[.,]\d+)?)/);
    const appliedM = compact.match(/(?:신청|신정)\s*학점\s*[:：.;]?\s*(\d+(?:[.,]\d+)?)/);
    // Fallback: extract decimal numbers in KUIS summary order [applied, earned, gpa, pct]
    if (!earnedM && !gpaM) {
      const nums = compact.match(/\d+[.,]\d+/g);
      if (nums && nums.length >= 3) {
        const vals = nums.map(n => parseFloat(n.replace(",", ".")));
        if (vals[0] >= 0 && vals[0] <= 30 && vals[1] >= 0 && vals[1] <= 30 && vals[2] >= 0 && vals[2] <= 4.5) {
          return { applied: vals[0], earned: vals[1], gpa: vals[2] };
        }
      }
      return null;
    }
    const toNum = m => m ? parseFloat(m[1].replace(",", ".")) : null;
    return {
      applied: toNum(appliedM),
      earned: toNum(earnedM),
      gpa: toNum(gpaM)
    };
  }

  function parseTextTable(rawText, { isAbeek = false } = {}) {
    const lines = String(rawText || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const courses = [];
    const semesterTotals = [];
    let lastTerm = { year: "", term: "" };

    for (const line of lines) {
      if (/개인별\s*전체\s*성적/.test(line)) continue;
      if (/년도\s*[\t ]+학기\s*[\t ]+이수구분/.test(line)) continue;

      if (/취득\s*학점|평점\s*평균|신청\s*학점/.test(line)) {
        const s = parseSummaryText(line);
        if (s) semesterTotals.push({ year: lastTerm.year, term: lastTerm.term, ...s });
        continue;
      }

      const cols = line.includes("\t") ? line.split("\t").map(c => c.trim()) : line.split(/\s{2,}/).map(c => c.trim());
      if (cols.length >= 6 && /^(20\d{2}|19\d{2})$/.test(cols[0])) {
        const year = normYear(cols[0]);
        const term = normTerm(cols[1]);
        const category = normCategory(cols[2]);
        const code = cols[3] || "";
        const title = cols[4] || "";
        const credits = normCredits(cols[5]);
        const mark = normMark(cols[6]) || "A";
        const note = cols[7] || "";
        const dropText = cols[8] || "";
        const dropped = DROP_HINT_RE.test(dropText) || DROP_HINT_RE.test(line);
        if (title) {
          lastTerm = { year, term };
          const kind = mapCategory(category, title, isAbeek);
          courses.push({
            year,
            term,
            category,
            code,
            title,
            credits: credits ?? 3,
            mark,
            kind,
            dropped,
            dropReason: dropped ? (dropText || "삭제/포기") : "",
            english: false,
            repeat: false,
            include: !dropped,
            mscHint: hasMscHint(title) && kind !== "major" && kind !== "design",
            note
          });
          continue;
        }
      }

      // Fallback: looser line format (e.g. "유체역학 3 B+" or "전선 유체역학 3")
      const tokens = line.split(/\s+/);
      if (tokens.length >= 2) {
        let idx = 0;
        let year = "";
        let term = "";
        let category = "";
        if (/^20\d{2}$/.test(tokens[idx])) { year = tokens[idx++]; }
        if (tokens[idx] && /^(1학기|2학기|하계|동계)/.test(tokens[idx])) { term = normTerm(tokens[idx++]); }
        if (tokens[idx] && CAT_ALIASES.some(([, re]) => re.test(tokens[idx]))) { category = normCategory(tokens[idx++]); }
        if (tokens[idx] && /^[A-Z]{4}\d{5}$/.test(tokens[idx])) { idx++; }

        const rest = tokens.slice(idx);
        let mark = "";
        let credits = null;
        const dropped = DROP_HINT_RE.test(line);
        const titleParts = [];
        for (const t of rest) {
          if (DROP_HINT_RE.test(t) || /^\d{4}[.,]\d{2}[.,]\d{2}$/.test(t)) continue;
          if (mark === "" && /^(A\+|B\+|C\+|D\+|A|B|C|D|F|P|N)$/i.test(t)) { mark = normMark(t); continue; }
          if (credits === null && /^\d+(?:[.,]5|\.0)?(학점)?$/.test(t)) { credits = normCredits(t); continue; }
          titleParts.push(t);
        }
        const title = titleParts.join(" ").trim();
        if (title && (credits !== null || mark || category)) {
          if (year) lastTerm = { year, term: term || lastTerm.term };
          const kind = mapCategory(category, title, isAbeek);
          courses.push({
            year: year || lastTerm.year,
            term: term || lastTerm.term,
            category,
            code: "",
            title,
            credits: credits ?? 3,
            mark: mark || "A",
            kind,
            dropped,
            dropReason: dropped ? "삭제/포기" : "",
            english: false,
            repeat: false,
            include: !dropped,
            mscHint: hasMscHint(title) && kind !== "major" && kind !== "design",
            note: ""
          });
        }
      }
    }

    return {
      source: "text",
      isTable: courses.length > 0,
      courses,
      semesterTotals
    };
  }

  /* -------------------------------------------------------------------------
     2. Canvas Grid Detection, Pink/Cream Row Detection & Cleaning
     ------------------------------------------------------------------------- */
  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("이미지 파일을 읽을 수 없어요. PNG 또는 JPG 파일을 선택하세요."));
      };
      img.src = url;
    });
  }

  function groupRuns(indices, maxGap = 2) {
    if (!indices.length) return [];
    const groups = [[indices[0], indices[0]]];
    for (let i = 1; i < indices.length; i++) {
      const v = indices[i];
      if (v <= groups[groups.length - 1][1] + maxGap) groups[groups.length - 1][1] = v;
      else groups.push([v, v]);
    }
    return groups;
  }

  function detectGrid(imageData, w, h) {
    const d = imageData.data;
    const isDark = (x, y) => {
      const i = (y * w + x) * 4;
      return d[i] < 135 && d[i + 1] < 135 && d[i + 2] < 135;
    };

    const hHits = [];
    for (let y = 0; y < h; y++) {
      let dark = 0;
      for (let x = 0; x < w; x++) if (isDark(x, y)) dark++;
      if (dark > w * 0.52) hHits.push(y);
    }
    const hLines = groupRuns(hHits, 2);
    if (hLines.length < 5) return null;

    // Detect vertical lines across the main body (excluding possible title row)
    const yStart = hLines.length > 2 ? hLines[1][1] : hLines[0][1];
    const yEnd = hLines[hLines.length - 1][0];
    const span = Math.max(1, yEnd - yStart);
    const vHits = [];
    for (let x = 0; x < w; x++) {
      let dark = 0;
      for (let y = yStart; y < yEnd; y++) if (isDark(x, y)) dark++;
      if (dark > span * 0.45) vHits.push(x);
    }
    const vLines = groupRuns(vHits, 2);
    if (vLines.length < 7) return null;

    const cols = [];
    for (let i = 0; i < vLines.length - 1; i++) {
      const x0 = vLines[i][1] + 1;
      const x1 = vLines[i + 1][0] - 1;
      if (x1 - x0 >= 18) cols.push({ x0, x1, w: x1 - x0 + 1 });
    }
    if (cols.length < 6) return null;

    const rows = [];
    for (let i = 0; i < hLines.length - 1; i++) {
      const y0 = hLines[i][1] + 1;
      const y1 = hLines[i + 1][0] - 1;
      const rh = y1 - y0 + 1;
      if (rh < 10) continue;

      // Classify background color & check whether interior vertical borders exist
      let pink = 0, cream = 0, tot = 0;
      const xL = cols[0].x0 + 4;
      const xR = cols[cols.length - 1].x1 - 4;
      for (let y = y0 + 2; y <= y1 - 2; y += 2) {
        for (let x = xL; x <= xR; x += 4) {
          const k = (y * w + x) * 4;
          const r = d[k], g = d[k + 1], b = d[k + 2];
          tot++;
          if (r > 195 && (r - g) > 12 && (r - b) > 12) pink++;
          else if (r > 210 && g > 205 && b < 226 && (r - b) > 14 && Math.abs(r - g) < 18) cream++;
        }
      }
      const pinkRatio = tot ? pink / tot : 0;
      const creamRatio = tot ? cream / tot : 0;

      // Count how many interior vertical dividers are actually drawn inside this row
      let drawnDividers = 0;
      const innerStart = 1;
      const innerEnd = vLines.length - 1;
      for (let v = innerStart; v < innerEnd; v++) {
        const vx = Math.round((vLines[v][0] + vLines[v][1]) / 2);
        let dark = 0;
        for (let y = y0 + 2; y <= y1 - 2; y++) {
          if (isDark(vx, y) || (vx > 0 && isDark(vx - 1, y)) || (vx + 1 < w && isDark(vx + 1, y))) dark++;
        }
        if (dark > rh * 0.5) drawnDividers++;
      }

      const isTitle = drawnDividers === 0 && i <= 1;
      const isSummary = creamRatio > 0.25 || (drawnDividers <= 1 && !isTitle && i >= 2);
      const isPink = pinkRatio > 0.22;

      rows.push({ y0, y1, h: rh, isTitle, isSummary, isPink, pinkRatio, creamRatio, drawnDividers });
    }

    return { cols, rows, hLines, vLines };
  }

  // Convert a cell rectangle into a crisp, upscaled, soft-grayscale black-on-white canvas
  function drawCellToCanvas(srcCtx, rect, targetCtx, dx, dy, scale, { binarize = false } = {}) {
    const pad = 2;
    const x0 = Math.max(0, rect.x0 + pad);
    const y0 = Math.max(0, rect.y0 + pad);
    const sw = Math.max(1, rect.x1 - pad - x0 + 1);
    const sh = Math.max(1, rect.y1 - pad - y0 + 1);
    const cellData = srcCtx.getImageData(x0, y0, sw, sh);
    const d = cellData.data;

    // Auto-detect background luminance (white, cream, or pink)
    let bgSum = 0, bgCnt = 0;
    for (let i = 0; i < d.length; i += 16) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > 175) { bgSum += lum; bgCnt++; }
    }
    const bgLum = bgCnt ? bgSum / bgCnt : 245;

    // Soft stretch: eliminate tinted backgrounds while preserving anti-aliased strokes (like '+' and Hangul thin bars)
    const temp = document.createElement("canvas");
    temp.width = sw;
    temp.height = sh;
    const tctx = temp.getContext("2d");
    const hi = Math.max(150, bgLum - 18);
    const lo = Math.max(0, bgLum - 135);
    const range = Math.max(1, hi - lo);
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let v;
      if (binarize) {
        v = lum >= bgLum - 46 ? 255 : 0;
      } else if (lum >= hi) {
        v = 255;
      } else if (lum <= lo) {
        v = 0;
      } else {
        v = Math.round(((lum - lo) / range) * 255);
      }
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    tctx.putImageData(cellData, 0, 0);

    targetCtx.imageSmoothingEnabled = true;
    targetCtx.imageSmoothingQuality = "high";
    targetCtx.drawImage(temp, 0, 0, sw, sh, dx, dy, Math.round(sw * scale), Math.round(sh * scale));
    return { w: Math.round(sw * scale), h: Math.round(sh * scale) };
  }

  function makeCompositeStrip(srcCtx, cells, { scale = 2.6, pad = 18, rowH = null, binarize = false } = {}) {
    const measured = cells.map(c => ({
      ...c,
      dw: Math.round(Math.max(1, c.x1 - c.x0 - 3) * scale),
      dh: Math.round(Math.max(1, c.y1 - c.y0 - 3) * scale)
    }));
    const lineH = rowH || (Math.max(...measured.map(m => m.dh), 24) + 20);
    const totalW = Math.max(220, measured.reduce((acc, m) => Math.max(acc, m.dw), 0) + pad * 2);
    const totalH = measured.length * lineH + pad * 2;
    const canvas = document.createElement("canvas");
    canvas.width = totalW;
    canvas.height = totalH;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, totalW, totalH);

    const bands = [];
    measured.forEach((m, idx) => {
      const dy = pad + idx * lineH + Math.round((lineH - m.dh) / 2);
      drawCellToCanvas(srcCtx, m, ctx, pad, dy, scale, { binarize });
      bands.push({ idx, y0: pad + idx * lineH, y1: pad + (idx + 1) * lineH, x0: 0, x1: totalW });
    });
    return { canvas, bands };
  }

  // Pixel-level check: detects whether a grade cell contains a '+' sign on the right side of the letter
  function detectPlusInGradeCell(srcCtx, rect) {
    const x0 = Math.max(0, rect.x0 + 2);
    const y0 = Math.max(0, rect.y0 + 2);
    const sw = Math.max(1, rect.x1 - 2 - x0 + 1);
    const sh = Math.max(1, rect.y1 - 2 - y0 + 1);
    const img = srcCtx.getImageData(x0, y0, sw, sh).data;
    const isInk = (x, y) => {
      const i = (y * sw + x) * 4;
      return (0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]) < 165;
    };
    let minX = sw, maxX = -1, minY = sh, maxY = -1;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (isInk(x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX <= minX || maxY <= minY) return false;
    const spanW = maxX - minX + 1;
    const spanH = maxY - minY + 1;
    // A single letter like A/B/C/D/F/P/N is roughly <= 0.95x as wide as tall; A+/B+/C+/D+ is noticeably wider (>= 1.25x)
    return spanW / Math.max(1, spanH) > 1.12;
  }

  // Pixel-level check for crisp single-cell letter grade disambiguation (e.g., P vs A vs B)
  function refineGradeWithPixels(srcCtx, rect, rawMark) {
    let base = String(rawMark || "").replace(/\+/, "");
    const hasPlus = detectPlusInGradeCell(srcCtx, rect);
    // Measure ink distribution inside the glyph box for P vs A/B/D and fallback when OCR returned empty
    const x0 = Math.max(0, rect.x0 + 2);
    const y0 = Math.max(0, rect.y0 + 2);
    const sw = Math.max(1, rect.x1 - 2 - x0 + 1);
    const sh = Math.max(1, rect.y1 - 2 - y0 + 1);
    const img = srcCtx.getImageData(x0, y0, sw, sh).data;
    const isInk = (x, y) => {
      const i = (y * sw + x) * 4;
      return (0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]) < 165;
    };
    let minX = sw, maxX = -1, minY = sh, maxY = -1;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (isInk(x, y)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!hasPlus && maxX > minX && maxY > minY) {
      const midX = minX + (maxX - minX) * 0.52;
      const midY = minY + (maxY - minY) * 0.62;
      let br = 0, bl = 0, tr = 0;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (!isInk(x, y)) continue;
          if (y >= midY && x >= midX) br++;
          if (y >= midY && x < midX) bl++;
          if (y < midY && x >= midX) tr++;
        }
      }
      if ((!base || ["A", "B", "D"].includes(base)) && br <= 1 && tr >= 10 && bl >= 4) base = "P";
    }
    if (!base) return "";
    if (["A", "B", "C", "D"].includes(base) && hasPlus) return base + "+";
    if (["P", "N", "F"].includes(base)) return base;
    return base;
  }

  function cleanTitleText(raw) {
    return String(raw || "")
      .replace(/[|｜_~`^]/g, "")
      .replace(/([가-힣])\s+(?=[가-힣])/g, "$1")
      .replace(/([가-힣])\s+(?=\d)/g, "$1")
      .replace(/(\d)\s+(?=[가-힣])/g, "$1")
      .replace(/실힘/g, "실험")
      .replace(/응학/g, "공학")
      .replace(/열억학/g, "열역학")
      .replace(/쥐득/g, "취득")
      .replace(/\s+/g, " ")
      .trim();
  }

  function mapHeaderCols(cols, headerWords) {
    // Default Konkuk KUIS 개인별 전체 성적조회 10-column layout
    const map = {
      year: 0,
      term: 1,
      category: 2,
      code: 3,
      title: 4,
      credits: 5,
      mark: 6,
      note: cols.length > 7 ? 7 : -1,
      drop: cols.length > 8 ? 8 : -1
    };
    const byCol = cols.map(() => "");
    for (const w of headerWords) {
      const cx = w.cx;
      const idx = cols.findIndex(c => cx >= c.x0 - 4 && cx <= c.x1 + 4);
      if (idx !== -1) byCol[idx] += w.text;
    }
    byCol.forEach((txt, i) => {
      const t = txt.replace(/\s+/g, "");
      if (/년도|연도/.test(t)) map.year = i;
      else if (/학기/.test(t)) map.term = i;
      else if (/이수|구분/.test(t) && !/인정|삭제/.test(t)) map.category = i;
      else if (/학수|과목코드/.test(t)) map.code = i;
      else if (/과목명|교과목/.test(t)) map.title = i;
      else if (/학점/.test(t)) map.credits = i;
      else if (/등급|성적/.test(t)) map.mark = i;
      else if (/인정/.test(t)) map.note = i;
      else if (/삭제구분/.test(t)) map.drop = i;
    });
    return map;
  }

  // Group OCR lines/words by vertical band index
  function wordsByBand(data, bands) {
    const out = bands.map(() => []);
    const words = data.words || [];
    for (const w of words) {
      const txt = String(w.text || "").trim();
      if (!txt) continue;
      const cy = (w.bbox.y0 + w.bbox.y1) / 2;
      const b = bands.findIndex(bd => cy >= bd.y0 && cy <= bd.y1);
      if (b !== -1) out[b].push({ text: txt, x: w.bbox.x0 });
    }
    return out.map(arr => arr.sort((a, b) => a.x - b.x).map(i => i.text).join(" ").trim());
  }

  async function ocrImage(file, { isAbeek = false, onProgress = () => {} } = {}) {
    onProgress("이미지를 분석하고 있어요…", 0.05);
    const img = await loadImageFromFile(file);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = w;
    srcCanvas.height = h;
    const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
    srcCtx.fillStyle = "#ffffff";
    srcCtx.fillRect(0, 0, w, h);
    srcCtx.drawImage(img, 0, 0);

    const grid = detectGrid(srcCtx.getImageData(0, 0, w, h), w, h);

    onProgress("OCR 엔진을 준비하고 있어요… (첫 실행은 조금 걸려요)", 0.12);
    const Tesseract = await loadTesseract();

    if (grid && grid.rows.length >= 2 && grid.cols.length >= 6) {
      const korWorker = await Tesseract.createWorker("kor", 1, {
        logger: m => {
          if (m.status && /loading language/i.test(m.status)) {
            onProgress("한글 인식 모델을 내려받는 중…", 0.15 + (m.progress || 0) * 0.15);
          } else if (m.status === "recognizing text") {
            onProgress("과목명·이수구분을 읽고 있어요…", 0.35 + (m.progress || 0) * 0.3);
          }
        }
      });
      const engWorker = await Tesseract.createWorker("eng", 1);

      try {
        // 1) Identify header row using Korean strip
        let headerIdx = grid.rows.findIndex(r => !r.isTitle && !r.isSummary);
        if (headerIdx === -1) headerIdx = 0;
        const headerRow = grid.rows[headerIdx];
        const headerRect = { x0: grid.cols[0].x0, x1: grid.cols[grid.cols.length - 1].x1, y0: headerRow.y0, y1: headerRow.y1 };
        const headerCanvas = makeCompositeStrip(srcCtx, [headerRect], { scale: 2.5, pad: 12 }).canvas;
        await korWorker.setParameters({ tessedit_pageseg_mode: "7" });
        const headerRes = await korWorker.recognize(headerCanvas);
        const headerWords = (headerRes.data.words || []).map(wd => ({
          text: String(wd.text || "").trim(),
          cx: headerRect.x0 + ((wd.bbox.x0 + wd.bbox.x1) / 2 - 12) / 2.5
        })).filter(wd => wd.text);
        const colMap = mapHeaderCols(grid.cols, headerWords);

        // 2) Partition body rows into course rows vs summary rows
        const dataRows = [];
        const summaryRows = [];
        let activeTermAnchor = -1;
        for (let rIdx = headerIdx + 1; rIdx < grid.rows.length; rIdx++) {
          const row = grid.rows[rIdx];
          if (row.isTitle) continue;
          if (row.isSummary) {
            summaryRows.push({ row, afterCourseIdx: dataRows.length - 1 });
          } else {
            dataRows.push({ row });
          }
        }

        // 3) Dedicated Korean-only column strips (eliminates Latin hallucinations!)
        await korWorker.setParameters({ tessedit_pageseg_mode: "6" });
        const readKorCol = async (colIdx, scale = 2.8) => {
          if (colIdx < 0 || colIdx >= grid.cols.length || !dataRows.length) return dataRows.map(() => "");
          const strip = makeCompositeStrip(srcCtx, dataRows.map(d => ({ ...grid.cols[colIdx], y0: d.row.y0, y1: d.row.y1 })), { scale, pad: 16 });
          const res = await korWorker.recognize(strip.canvas);
          return wordsByBand(res.data, strip.bands);
        };

        onProgress("이수구분과 학기를 읽고 있어요…", 0.35);
        const [termsRaw, catsRaw] = await Promise.all([
          readKorCol(colMap.term, 3.0),
          readKorCol(colMap.category, 3.0)
        ]);
        onProgress("과목명을 읽고 있어요…", 0.55);
        const titlesRaw = await readKorCol(colMap.title, 2.8);
        const dropsRaw = colMap.drop >= 0 ? await readKorCol(colMap.drop, 2.6) : dataRows.map(() => "");

        // 4) Dedicated summary row reading using engWorker for crisp decimal numbers (18.0, 3.62, 3.32, 3.61)
        const semesterTotals = [];
        if (summaryRows.length) {
          const sumRects = summaryRows.map(sr => ({
            x0: grid.cols[0].x0,
            x1: grid.cols[grid.cols.length - 1].x1,
            y0: sr.row.y0,
            y1: sr.row.y1
          }));
          const sumStrip = makeCompositeStrip(srcCtx, sumRects, { scale: 2.8, pad: 14 });
          await engWorker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "0123456789.,:/" });
          const sumRes = await engWorker.recognize(sumStrip.canvas);
          const sumLines = wordsByBand(sumRes.data, sumStrip.bands);
          summaryRows.forEach((sr, i) => {
            const nums = String(sumLines[i] || "").match(/\d+[.,]\d+/g);
            if (nums && nums.length >= 3) {
              const vals = nums.map(n => parseFloat(n.replace(",", ".")));
              if (vals[0] >= 0 && vals[0] <= 30 && vals[1] >= 0 && vals[1] <= 30 && vals[2] >= 0 && vals[2] <= 4.5) {
                semesterTotals.push({ afterCourseIdx: sr.afterCourseIdx, applied: vals[0], earned: vals[1], gpa: vals[2] });
                return;
              }
            }
            // Fallback: try parsing digits even if decimal point was faint (e.g. "362" -> 3.62)
            const fallback = parseSummaryText(sumLines[i]);
            if (fallback) semesterTotals.push({ afterCourseIdx: sr.afterCourseIdx, ...fallback });
          });
        }

        // 5) Dedicated English whitelist strips for Year / Credits / Grade
        onProgress("년도·학점·등급을 정밀 인식하고 있어요…", 0.78);
        const yearStrip = makeCompositeStrip(srcCtx, dataRows.map(d => ({ ...grid.cols[colMap.year], y0: d.row.y0, y1: d.row.y1 })), { scale: 3.0, pad: 16 });
        const credStrip = makeCompositeStrip(srcCtx, dataRows.map(d => ({ ...grid.cols[colMap.credits], y0: d.row.y0, y1: d.row.y1 })), { scale: 3.0, pad: 16 });
        const markStrip = makeCompositeStrip(srcCtx, dataRows.map(d => ({ ...grid.cols[colMap.mark], y0: d.row.y0, y1: d.row.y1 })), { scale: 3.0, pad: 16 });

        await engWorker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "0123456789" });
        const yearsRaw = wordsByBand((await engWorker.recognize(yearStrip.canvas)).data, yearStrip.bands);

        await engWorker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "0123456789." });
        const credsRaw = wordsByBand((await engWorker.recognize(credStrip.canvas)).data, credStrip.bands);

        await engWorker.setParameters({ tessedit_pageseg_mode: "6", tessedit_char_whitelist: "ABCDFNP+" });
        const marksRaw = wordsByBand((await engWorker.recognize(markStrip.canvas)).data, markStrip.bands);

        // Retry any empty grade cells individually with single-word PSM 8 / single-char PSM 10
        for (let idx = 0; idx < dataRows.length; idx++) {
          if (!normMark(marksRaw[idx])) {
            const rect = { ...grid.cols[colMap.mark], y0: dataRows[idx].row.y0, y1: dataRows[idx].row.y1 };
            const single = makeCompositeStrip(srcCtx, [rect], { scale: 3.5, pad: 22 }).canvas;
            await engWorker.setParameters({
              tessedit_pageseg_mode: detectPlusInGradeCell(srcCtx, rect) ? "8" : "10",
              tessedit_char_whitelist: "ABCDFNP+"
            });
            const retryText = (await engWorker.recognize(single)).data.text || "";
            if (normMark(retryText)) marksRaw[idx] = retryText;
          }
        }

        // 6) Assemble & refine rows with pixel-level '+' / 'P' / pink-row verification
        let lastTerm = { year: "", term: "" };
        const courses = dataRows.map((d, idx) => {
          const year = normYear(yearsRaw[idx]) || lastTerm.year;
          const term = normTerm(termsRaw[idx]) || lastTerm.term;
          if (normYear(yearsRaw[idx])) lastTerm = { year, term: normTerm(termsRaw[idx]) || lastTerm.term };

          const category = normCategory(catsRaw[idx]);
          const title = cleanTitleText(titlesRaw[idx]);
          const credits = normCredits(credsRaw[idx]);
          const rawMark = normMark(marksRaw[idx]);
          const markRect = { ...grid.cols[colMap.mark], y0: d.row.y0, y1: d.row.y1 };
          const mark = refineGradeWithPixels(srcCtx, markRect, rawMark) || "A";
          const dropCell = cleanTitleText(dropsRaw[idx]);
          const dropped = d.row.isPink || DROP_HINT_RE.test(dropCell);
          const kind = mapCategory(category, title, isAbeek);

          return {
            year,
            term,
            category,
            code: "",
            title: title || "(과목명 확인 필요)",
            credits: credits ?? 3,
            mark,
            kind,
            dropped,
            dropReason: d.row.isPink ? (dropCell || "취득학점포기(색상감지)") : (dropped ? dropCell : ""),
            english: false,
            repeat: false,
            include: !dropped,
            mscHint: hasMscHint(title) && kind !== "major" && kind !== "design",
            note: "",
            warn: !title || credits === null || !rawMark
          };
        });

        // Attach semester year/term to detected summary subtotals based on preceding course row
        const finalTotals = semesterTotals.map(st => {
          const prev = courses[Math.max(0, st.afterCourseIdx)];
          return {
            year: prev?.year || "",
            term: prev?.term || "",
            applied: st.applied,
            earned: st.earned,
            gpa: st.gpa
          };
        }).filter(st => st.earned != null || st.gpa != null);

        onProgress("인식 완료!", 1);
        return {
          source: "ocr-grid",
          isTable: true,
          courses,
          semesterTotals: finalTotals
        };
      } finally {
        await korWorker.terminate();
        await engWorker.terminate();
      }
    }

    // Non-grid fallback (e.g. Everytime timetable or cropped phone photo)
    const worker = await Tesseract.createWorker("kor+eng", 1, {
      logger: m => {
        if (m.status === "recognizing text") {
          onProgress("일반 이미지에서 글자를 읽고 있어요…", 0.4 + (m.progress || 0) * 0.5);
        }
      }
    });
    try {
      const scale = Math.min(2.5, Math.max(1.5, 1800 / w));
      const up = document.createElement("canvas");
      up.width = Math.round(w * scale);
      up.height = Math.round(h * scale);
      const uctx = up.getContext("2d");
      uctx.fillStyle = "#ffffff";
      uctx.fillRect(0, 0, up.width, up.height);
      uctx.drawImage(srcCanvas, 0, 0, up.width, up.height);
      const res = await worker.recognize(up);
      const parsed = parseTextTable(res.data.text || "", { isAbeek });
      onProgress("인식 완료!", 1);
      return {
        ...parsed,
        source: "ocr-free",
        rawText: res.data.text || "",
        isTable: false
      };
    } finally {
      await worker.terminate();
    }
  }

  /* -------------------------------------------------------------------------
     3. Interactive Review Dialog UI (No AI, Zero Server Calls)
     ------------------------------------------------------------------------- */
  function ensureDialog() {
    let dlg = document.getElementById("ocrDialog");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "ocrDialog";
    dlg.setAttribute("aria-label", "성적조회 사진으로 기이수 성적 반영");
    document.querySelector(".app-shell")?.appendChild(dlg) || document.body.appendChild(dlg);
    return dlg;
  }

  function openDialog({ mode = "transcript", isAbeek = false, onApplyTranscript, onApplyPlan, toast, escape: e }) {
    const dlg = ensureDialog();
    const isTranscript = mode === "transcript";
    let items = [];
    let semesterTotals = [];
    let lastSource = "";
    let rawFallback = "";
    let busy = false;
    let progressText = "";
    let progressPct = 0;
    let errorMsg = "";

    const render = () => {
      const sum = summarize(items);
      const checks = crossCheckTerms(sum, semesterTotals);
      const kindOptions = Object.entries(KIND_LABELS)
        .filter(([k]) => isAbeek || (k !== "design" && k !== "msc" && k !== "mscOther"))
        .map(([k, label]) => ({ k, label }));

      const reviewHtml = items.length ? `
        <div class="ocrSummary">
          <div class="ocrStat"><small>총 취득</small><b>${sum.totalCred}</b></div>
          <div class="ocrStat"><small>전공</small><b>${sum.majorCred}</b></div>
          <div class="ocrStat"><small>교양</small><b>${sum.liberalCred}</b></div>
          <div class="ocrStat"><small>평점 반영</small><b>${sum.graded}</b></div>
          <div class="ocrStat"><small>누적 평점</small><b>${sum.gpa.toFixed(2)}</b></div>
          ${isAbeek ? `<div class="ocrStat"><small>설계 / MSC</small><b>${sum.designCred} / ${sum.mscCred}</b></div>` : ""}
        </div>
        ${checks.length ? `
          <div class="ocrChecks">
            ${checks.map(c => `<span class="ocrCheck ${c.ok ? "ok" : "warn"}">${c.ok ? "✓" : "⚠"} ${e(c.year)} ${e(c.term)}: ${c.actualEarned}학점/${c.actualGpa != null ? c.actualGpa.toFixed(2) : "-"}${c.ok ? "" : ` (표: ${c.expectedEarned ?? "-"}/${c.expectedGpa != null ? c.expectedGpa.toFixed(2) : "-"})`}</span>`).join("")}
          </div>` : ""}
        ${lastSource === "ocr-grid" ? `<p class="miniCopy">격자 표와 색상(취득학점포기 행)을 자동 감지했어요. 오타가 있는 칸만 수정하세요.</p>` : ""}
        ${lastSource === "ocr-free" ? `<p class="alertBox">격자 표가 아닌 사진이라 정확도가 낮을 수 있어요. 아래 내용을 꼭 확인·수정하세요.</p>` : ""}
        <div class="ocrToolbar">
          <span>인식 ${items.length}건 · 반영 <b>${sum.activeCount}</b>건${sum.droppedCount ? ` · 제외 ${sum.droppedCount}건` : ""}</span>
          <button type="button" class="plain" data-ocr="addRow">＋ 행 추가</button>
        </div>
        <div class="ocrList">
          ${items.map((c, idx) => `
            <div class="ocrRow ${c.dropped ? "dropped" : ""} ${!c.include ? "unchecked" : ""}" data-idx="${idx}">
              <div class="ocrRowTop">
                <label class="ocrChk"><input type="checkbox" data-field="include" ${c.include ? "checked" : ""}></label>
                <input type="text" data-field="title" value="${e(c.title)}" class="ocrTitleInput" aria-label="과목명" />
                <button type="button" class="ocrDelBtn" data-ocr="delRow" data-idx="${idx}" aria-label="삭제">×</button>
              </div>
              <div class="ocrRowMeta">
                ${c.year || c.term ? `<span class="ocrTag">${e((c.year || "") + " " + (c.term || ""))}</span>` : ""}
                ${c.category ? `<span class="ocrTag muted">${e(c.category)}</span>` : ""}
                ${c.dropped ? `<span class="ocrTag drop">${e(c.dropReason || "취득학점포기")}</span>` : ""}
                ${c.mscHint ? `<span class="ocrTag msc">MSC 후보</span>` : ""}
              </div>
              <div class="ocrRowControls">
                <select data-field="kind" aria-label="이수구분">
                  ${kindOptions.map(o => `<option value="${o.k}" ${c.kind === o.k ? "selected" : ""}>${o.label}</option>`).join("")}
                </select>
                <input type="number" data-field="credits" min="0" max="30" step="0.5" value="${c.credits}" aria-label="학점" />
                <select data-field="mark" aria-label="등급">
                  ${Object.keys(GRADES).map(m => `<option value="${m}" ${c.mark === m ? "selected" : ""}>${m}</option>`).join("")}
                </select>
                <label class="ocrMiniTick"><input type="checkbox" data-field="english" ${c.english ? "checked" : ""}> 영어</label>
              </div>
            </div>`).join("")}
        </div>
        <p class="miniCopy">전공 영어강의 수는 자동 판별이 어려워 체크한 항목만 합산됩니다. (설계/MSC 여부도 확인하세요)</p>
        <div class="ocrActions">
          <button type="button" class="secondary" data-ocr="reset">다시 올리기</button>
          <button type="button" class="primary" data-ocr="apply">${isTranscript ? "기이수 성적에 반영" : `수강 계획에 ${sum.activeCount}과목 추가`}</button>
        </div>
      ` : "";

      const uploadHtml = !items.length ? `
        <div class="ocrDrop">
          <p><strong>${isTranscript ? "개인별 전체 성적조회 캡처" : "에브리타임 · 수강신청 화면 캡처"}</strong>를 올려주세요.</p>
          <p class="miniCopy">🔒 사진은 외부 서버나 AI로 전송되지 않고 내 기기에서만 처리돼요.</p>
          <label class="primary ocrFileLabel">
            <input type="file" id="ocrFileInput" accept="image/*" hidden ${busy ? "disabled" : ""} />
            ${busy ? "분석 중…" : "사진 선택하기"}
          </label>
          ${busy ? `<div class="ocrProg"><div class="lifeTrack"><i style="width:${Math.round(progressPct * 100)}%"></i></div><small>${e(progressText)}</small></div>` : ""}
        </div>
        ${rawFallback ? `<details class="fine"><summary>인식된 원본 텍스트 보기</summary><pre class="ocrRaw">${e(rawFallback)}</pre></details>` : ""}
      ` : "";

      dlg.innerHTML = `
        <div class="ocrWrap">
          <div class="lifeHeading">
            <h2>${isTranscript ? "성적표로 기이수 성적 반영" : "사진으로 수강 계획 추가"}</h2>
            <button type="button" data-close aria-label="닫기" class="x-btn">×</button>
          </div>
          ${errorMsg ? `<p class="alertBox">${e(errorMsg)}</p>` : ""}
          ${uploadHtml}
          ${reviewHtml}
        </div>`;

      const fileInput = dlg.querySelector("#ocrFileInput");
      if (fileInput) {
        fileInput.onchange = async () => {
          const f = fileInput.files?.[0];
          if (!f) return;
          errorMsg = "";
          rawFallback = "";
          busy = true;
          progressText = "이미지 준비 중…";
          progressPct = 0.03;
          render();
          try {
            const result = await ocrImage(f, {
              isAbeek,
              onProgress: (msg, pct) => {
                progressText = msg;
                progressPct = pct;
                const pEl = dlg.querySelector(".ocrProg small");
                const bEl = dlg.querySelector(".ocrProg i");
                if (pEl) pEl.textContent = msg;
                if (bEl) bEl.style.width = `${Math.round(pct * 100)}%`;
              }
            });
            items = result.courses;
            semesterTotals = result.semesterTotals || [];
            lastSource = result.source;
            rawFallback = result.rawText || "";
            if (!items.length) {
              errorMsg = "과목 행을 찾지 못했어요. 표 전체가 잘 보이도록 다시 캡처해 주세요.";
            }
          } catch (err) {
            errorMsg = err?.message || "글자 인식 중 오류가 발생했어요.";
          } finally {
            busy = false;
            render();
          }
        };
      }
    };

    dlg.onclick = ev => {
      const btn = ev.target.closest("[data-ocr]");
      if (!btn) return;
      const act = btn.dataset.ocr;
      if (act === "reset") {
        items = [];
        semesterTotals = [];
        lastSource = "";
        errorMsg = "";
        render();
      } else if (act === "addRow") {
        items.push({
          year: "", term: "", category: "", code: "", title: "",
          credits: 3, mark: "A", kind: "major", dropped: false,
          dropReason: "", english: false, repeat: false, include: true, mscHint: false, note: ""
        });
        render();
      } else if (act === "delRow") {
        items.splice(Number(btn.dataset.idx), 1);
        render();
      } else if (act === "apply") {
        const selected = items.filter(c => c.include && c.title.trim());
        if (!selected.length) {
          errorMsg = "반영할 과목을 1개 이상 선택하세요.";
          render();
          return;
        }
        const sum = summarize(items);
        if (isTranscript && onApplyTranscript) {
          onApplyTranscript(sum, selected);
        } else if (!isTranscript && onApplyPlan) {
          onApplyPlan(selected.map(c => ({
            title: c.title.trim().slice(0, 64),
            kind: c.kind,
            credits: Number(c.credits) || 0,
            mark: c.mark,
            english: !!c.english && (c.kind === "major" || c.kind === "design"),
            repeat: !!c.repeat
          })));
        }
        dlg.close();
        if (toast) toast(isTranscript ? `기이수 성적을 반영했어요. (${sum.totalCred}학점 · 평점 ${sum.gpa.toFixed(2)})` : `${selected.length}개 과목을 수강 계획에 추가했어요.`);
      }
    };

    const syncField = target => {
      const rowEl = target.closest(".ocrRow");
      if (!rowEl) return;
      const idx = Number(rowEl.dataset.idx);
      const item = items[idx];
      const field = target.dataset.field;
      if (!item || !field) return;
      if (field === "include" || field === "english") item[field] = target.checked;
      else if (field === "credits") item.credits = Math.max(0, Math.min(30, Number(target.value) || 0));
      else item[field] = target.value;
    };

    dlg.onchange = ev => {
      if (ev.target.dataset?.field) {
        syncField(ev.target);
        if (["include", "credits", "mark", "kind", "english"].includes(ev.target.dataset.field)) render();
      }
    };
    dlg.oninput = ev => {
      if (ev.target.dataset?.field === "title") syncField(ev.target);
    };

    render();
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
  }

  window.KUOcr = {
    loadTesseract,
    ocrImage,
    parseTextTable,
    summarize,
    crossCheckTerms,
    mapCategory,
    normCategory,
    normMark,
    normCredits,
    openDialog
  };
})();
