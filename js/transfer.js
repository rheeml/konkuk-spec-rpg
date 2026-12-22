/* Optional cross-major evidence transfer exercise (merged from Kujunhi-Final).
 * Keeps answers ephemeral in-memory so personal records stay clean. */
(function(root) {
  "use strict";
  const source = "경영학과 수업에서 이메일 두 종류를 각각 1,000명에게 보냈다. 링크를 누른 사람은 A안 40명, B안 50명이었다. 주문 내역은 수집하지 않았다.";
  const sample = "B안으로 주문 건수를 A안보다 25% 늘렸습니다.";
  const questions = [
    {
      title: "이 문장이 바꿔 쓴 측정 대상은 무엇인가요?",
      correct: 1,
      choices: [
        ["발송 인원을 클릭한 인원으로 바꿨다.", "두 안의 발송 인원은 각각 1,000명으로 같아요."],
        ["클릭한 인원을 주문 건수로 바꿨다.", "기록에 있는 40명과 50명은 링크를 누른 사람이에요."],
        ["25%가 맞으므로 바뀐 대상이 없다.", "25%를 정확히 계산해도 주문 건수는 알 수 없어요."]
      ]
    },
    {
      title: "원기록에서 확인할 수 있는 설명을 고르세요.",
      correct: 2,
      choices: [
        ["B안의 클릭률이 A안보다 25%p 높다.", "클릭률은 4%와 5%예요. 차이는 1%p예요."],
        ["B안에서 주문이 10건 더 발생했다.", "추가로 센 10명은 클릭한 사람이고 주문 기록은 없어요."],
        ["B안에서 클릭한 사람이 A안보다 25% 많다.", "A안 40명을 기준으로 10명이 더 클릭했어요. 10 ÷ 40 = 25%예요."]
      ]
    }
  ];
  let seq = 0;
  function mount(el) {
    if (!el) return;
    const unique = "transfer-" + (++seq) + "-";
    const q = i => unique + i;
    const $ = s => el.querySelector(s);
    el.innerHTML =
      '<details class="kCard kuTransfer">' +
        '<summary>다른 사례로 연습하기 · 경영학과 (클릭률 vs 주문 건수)</summary>' +
        '<p class="kIdx" data-round tabindex="-1">첫 시도 · 선택 2문항과 문장 수정</p>' +
        '<p class="kOriginal"><b>가상 활동 원기록</b><br>' + source + '</p>' +
        '<p class="kSampleLine"><b>AI 초안을 가정해 직접 만든 오류 예시</b><br>“' + sample + '”</p>' +
        '<div data-task>' +
          questions.map((item, i) =>
            '<fieldset class="kFieldset"><legend>' + (i + 1) + '. ' + item.title + '</legend>' +
            item.choices.map(([answer], j) =>
              '<label class="kRadio"><input type="radio" name="' + q(i) + '" value="' + j + '"><span>' + answer + '</span></label>'
            ).join("") +
            '</fieldset>'
          ).join("") +
          '<label class="kFieldLabel">내가 고친 문장<textarea class="textarea" data-words rows="3" maxlength="500" autocomplete="off" placeholder="원기록으로 설명할 수 있는 문장을 쓰세요."></textarea></label>' +
          '<label class="kFieldLabel">그렇게 고친 이유<textarea class="textarea" data-why rows="2" maxlength="300" autocomplete="off" placeholder="어떤 근거를 확인했나요?"></textarea></label>' +
          '<p class="kNote">이 실습은 개인 기록과 분리돼요. 새로고침하면 답이 초기화됩니다. 개인 정보는 적지 마세요.</p>' +
          '<p class="kWarn" data-problem role="alert"></p>' +
          '<button type="button" class="btn btn-ku btn-sm kAction" data-done>판단 근거 확인하기</button>' +
        '</div>' +
        '<div data-report hidden>' +
          '<h3 data-total tabindex="-1"></h3>' +
          '<p data-a class="kExplain"></p>' +
          '<p data-b class="kExplain"></p>' +
          '<p class="kOriginal"><b>수정 예시</b><br>B안의 링크를 누른 사람은 50명으로 A안 40명보다 25% 많았습니다. 주문 변화는 확인하지 못했습니다.</p>' +
          '<p class="kNote">선택 문항만 정답과 비교했어요. 내가 쓴 문장과 이유는 비교 기준·측정 대상·미조사 항목을 직접 대조해 보세요.</p>' +
          '<label class="kFieldLabel">내 기록지 · 직접 선택해 복사할 수 있어요<textarea class="textarea font-mono-num" data-sheet readonly rows="8" autocomplete="off"></textarea></label>' +
          '<div class="kBtns">' +
            '<button type="button" class="btn btn-xs btn-ghost" data-select>기록지 전체 선택</button>' +
            '<button type="button" class="btn btn-xs btn-ku" data-retry>다시 풀기</button>' +
          '</div>' +
        '</div>' +
      '</details>';

    const task = $("[data-task]");
    const report = $("[data-report]");
    const error = $("[data-problem]");
    const status = $("[data-round]");
    const fields = [$("[data-words]"), $("[data-why]")];
    const summary = $("[data-total]");
    const sheet = $("[data-sheet]");
    let first = "";
    let attempt = 1;
    const round = () => (attempt === 1 ? "첫 시도" : "다시 풀기 " + (attempt - 1) + "회차");
    function invalid(node, message) {
      error.textContent = message;
      node.focus();
    }
    $("[data-done]").onclick = () => {
      if (task.hidden) return;
      const picks = [];
      for (let i = 0; i < questions.length; i++) {
        const radio = 'input[name="' + q(i) + '"]';
        const picked = $(radio + ":checked");
        if (!picked) return invalid($(radio), (i + 1) + "번 답을 골라 주세요.");
        picks.push(Number(picked.value));
      }
      const [words, reason] = fields.map(e => e.value.trim());
      if (!words) return invalid(fields[0], "고친 문장을 입력해 주세요.");
      if (!reason) return invalid(fields[1], "수정 이유를 입력해 주세요.");
      error.textContent = "";
      let score = 0;
      const rows = questions.map((item, i) => {
        const selected = picks[i];
        const ok = selected === item.correct;
        if (ok) score++;
        const [answer, why] = item.choices[selected];
        const note = (i + 1) + "번 " + (ok ? "정답" : "다시 확인") + " · " + why + (ok ? "" : " " + item.choices[item.correct][1]);
        $(i === 0 ? "[data-a]" : "[data-b]").textContent = note;
        return item.title + "\n내 선택 · " + answer + "\n" + note;
      });
      const label = round() + " · 선택 문항 " + score + " / 2";
      const now = [label, ...rows, "내 문장 · " + words, "수정 이유 · " + reason].join("\n");
      if (attempt === 1) first = now;
      sheet.value = [
        "쿠준히 · 경영학과 가상 실습",
        "원기록 · " + source,
        "직접 만든 반례 · " + sample,
        "문장과 이유는 직접 검토합니다.",
        first,
        ...(attempt === 1 ? [] : [now])
      ].join("\n\n");
      summary.textContent = label;
      task.hidden = true;
      report.hidden = false;
      summary.focus();
    };
    $("[data-select]").onclick = () => {
      sheet.focus();
      sheet.select();
    };
    $("[data-retry]").onclick = () => {
      if (report.hidden) return;
      attempt++;
      for (const node of el.querySelectorAll('input[type="radio"]')) node.checked = false;
      fields.forEach(node => { node.value = ""; });
      report.hidden = true;
      task.hidden = false;
      status.textContent = round() + " · 기록지에는 첫 시도와 가장 최근 답만 남아요.";
      status.focus();
    };
  }
  root.KUTransfer = { mount };
})(typeof window !== "undefined" ? window : globalThis);
