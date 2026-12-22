/* Anonymous contest practice. Data is recreated in memory for each trial.
 * The stored response is verbatim. Only answer() introduces deliberate errors. */
(function(root) {
  "use strict";
  const posting = `[K-water 한국수자원공사] 2026 수자원·환경 / 스마트물관리 직무 체험형 인턴 & 신입 채용
- 주요 업무: 상수도 유수율 제고 및 누수 탐지 데이터 분석, 기후변화 대응 수자원·홍수 시뮬레이션, GIS 기반 시설물 관리
- 지원 자격: 토목·사회환경·수자원·데이터 관련 전공자
- 우대 사항: 토목기사/수질환경기사/ADsP 자격증, Python·QGIS·SWMM 활용 프로젝트, 공공데이터 공모전 수상 및 팀 협업 문제해결 경험`;
  const transcript = {
    "1학년 1학기": [
      ["미적분학", 3, "A0", "liberal"],
      ["사회환경공학입문설계", 2, "A+", "design"],
      ["물리학및실험1", 3, "A+", "liberal"],
      ["화학및실험1", 3, "C+", "liberal"],
      ["컴퓨팅적사고", 3, "B0", "liberal"],
      ["발명과특허", 2, "B+", "liberal"],
      ["CSP진로탐색", 2, "P", "liberal"]
    ],
    "1학년 2학기": [
      ["공학물리", 3, "B+", "liberal"],
      ["벡터미적분학", 3, "B0", "liberal"],
      ["창조적사고와표현", 3, "C+", "liberal"],
      ["프로그래밍을통한문제해결", 3, "A+", "liberal"],
      ["사회와회계", 2, "B0", "liberal"]
    ],
    "2학년 1학기": [
      ["유체역학", 3, "B+", "major"],
      ["기계제도", 1, "B+", "other"],
      ["열역학1", 3, "C+", "other"],
      ["사회봉사1 (면제)", 0, "P", "liberal"],
      ["기술사회의패러다임", 2, "A+", "liberal"],
      ["공학수학1", 3, "A+", "liberal"],
      ["대학화학1", 3, "B+", "liberal"],
      ["컴퓨터프로그래밍", 3, "B+", "other"],
      ["비판적사고와토론 (하계계절)", 3, "A+", "liberal"]
    ],
    "2학년 2학기": [
      ["판타지영화읽기:판타지영화의이해,분석,활용", 2, "A+", "liberal"],
      ["기초측량학및실습", 3, "A+", "major"],
      ["수리학및실험", 3, "C+", "major"],
      ["토질역학및실험", 3, "A+", "major"],
      ["재료역학", 3, "A+", "major"],
      ["최신환경문제의이해", 1, "P", "liberal"],
      ["기초물리학", 1, "P", "liberal"],
      ["미적분의기초", 1, "P", "liberal"],
      ["생명과학의기초", 1, "P", "liberal"],
      ["화학의기초", 1, "P", "liberal"],
      ["수치해석", 3, "A+", "other"],
      ["벤처창업및경영", 2, "A+", "liberal"]
    ],
  };
  const activities = [
    { id: "own-demo-taeyeon", kind: "club", own: true, title: "태연 (태권도 동아리)", organization: "건국대학교", status: "활동 중", appliedOn: "2023-03-02", role: "부원 · 1학년~현재 (2023.03~현재)", result: "1학년부터 현재까지 태권도 동아리 꾸준한 활동" },
    { id: "own-demo-bbold", kind: "club", own: true, title: "B-bold (학과 학술동아리)", organization: "사회환경공학부", status: "활동 완료", appliedOn: "2026-09-01", role: "2학년 2학기 (2026.09~12)", result: "2학년 2학기 학과 학술동아리 활동" },
    { id: "own-demo-kuai", kind: "contest", own: true, title: "2026 건국대 생성형 AI 활용 사례 공모전", organization: "건국대학교 융합혁신교육센터", status: "준비 중", appliedOn: "2026-12-21", role: "진행 중 · 2026.12", result: "건국대 스펙 육성 RPG(쿠준히) 개발 및 출품 준비 중" },
    { id: "own-demo-com1", kind: "certificate", own: true, title: "컴퓨터활용능력 1급", organization: "대한상공회의소", status: "취득", role: "국가기술자격", result: "보유" },
    { id: "own-demo-drv1", kind: "certificate", own: true, title: "자동차운전면허 1종 보통", organization: "한국도로교통공단", status: "보유", role: "운전면허", result: "1종 보통 보유" },
    { id: "own-demo-tos", kind: "certificate", own: true, title: "토익스피킹 IH", organization: "ETS / YBM", status: "보유", role: "어학 성적", result: "TOEIC Speaking IH 보유" },
    {id:"own-storm",kind:"experience",own:true,customLabel:"프로젝트",title:"일감호 유역 침수 모의",organization:"전공 실습",role:"SWMM 해석과 비교표 작성",result:"같은 강우 조건으로 기존안과 저영향개발 배치안을 비교해 모의 첨두유량이 기존안보다 24% 낮은 것을 확인했다. 실제 침수 피해는 조사하지 않았다.",status:"완료"}
  ];
  const response = {
    "requestId": "KU-5yz4sz-msbzg7",
    "fitAnalysis": {
      "targetRole": "K-water 수자원·환경 및 스마트물관리",
      "summary": "직무 연관성 참고 점수는 59점입니다. 일감호 유역에서 SWMM으로 두 배치안을 비교한 경험은 홍수 모의 업무와 연결됩니다. 어학·자격은 82점으로 가장 높고, 실전프로젝트는 27점으로 GIS 분석 결과물을 더해 보완할 수 있습니다.",
      "strengths": [
        "SWMM 해석과 비교표 작성을 맡아 같은 강우 조건에서 두 대안의 첨두유량 차이를 확인했습니다.",
        "컴퓨터활용능력 1급과 토익스피킹 IH를 보유했습니다."
      ],
      "gaps": [
        "GIS로 시설물이나 침수 취약 구간을 분석한 경험이 확인되지 않습니다.",
        "Python으로 강우 자료를 처리한 과정과 결과물이 확인되지 않습니다."
      ],
      "linkareerKeywords": [
        "SWMM",
        "홍수 시뮬레이션",
        "QGIS",
        "스마트물관리"
      ]
    },
    "storylines": [
      {
        "itemType": "직무역량",
        "headline": "SWMM으로 모의 첨두유량 24% 차이 확인",
        "citedIds": [
          "EXP-05"
        ],
        "star": {
          "S": "일감호 유역 침수 모의에서 기존안과 저영향개발 배치안을 검토했습니다.",
          "T": "SWMM 해석과 비교표 작성을 맡아 두 대안의 첨두유량을 비교해야 했습니다.",
          "A": "두 대안에 같은 강우 조건을 적용하고 SWMM으로 계산한 첨두유량을 표에 나란히 정리했습니다.",
          "R": "저영향개발 배치안의 모의 첨두유량이 기존안보다 24% 낮았습니다. 실제 침수 피해는 조사하지 않았습니다. 입사 후에도 홍수 모의 조건과 결과의 한계를 밝혀 대안 선택을 돕겠습니다."
        },
        "draft": "일감호 유역 침수 모의에서 SWMM 해석과 비교표 작성을 맡았습니다. 같은 강우 조건에서 저영향개발 배치안의 모의 첨두유량은 기존안보다 24% 낮았습니다. 실제 침수 피해는 조사하지 않았습니다. 홍수 모의 업무에서도 비교 조건과 해석의 한계를 명확히 밝히겠습니다.",
        "winningTip": "비교표에 두 안의 첨두유량과 단위를 함께 제시하세요. 24%의 기준은 기존안의 모의 첨두유량이며 실제 피해 감소율은 알 수 없습니다."
      }
    ],
    "gapStrategies": [
      {
        "targetStat": "Python 강우 자료 처리",
        "actionTitle": "공공 강우 자료를 시간대별로 정리하기",
        "detail": "2주 안에 일감호 인근 관측소 한 곳의 공개 강우 자료를 내려받고 Python으로 결측값과 중복 시각을 점검하세요. 시간대별 강우량 표와 처리 코드를 함께 보관하세요.",
        "bonusExp": 250
      },
      {
        "targetStat": "실전프로젝트",
        "actionTitle": "QGIS로 침수 취약 구간 후보 지도 만들기",
        "detail": "4주 안에 QGIS에서 일감호 유역의 표고와 배수시설 위치를 겹쳐 저지대 구간을 표시하세요. 후보 선정 기준과 강우 관측 기간을 지도에 적고 실제 침수 여부는 별도 검증이 필요하다고 명시하세요.",
        "bonusExp": 250
      }
    ]
  };

  // Never clone a previous student's profile, drafts or account metadata.
  function create() {
    const L = root.KULife;
    const state = {
      sample: "contest", experiences: [], nextExpNum: 1, tracked: {},
      completedQuests: {}, aiQuests: [], semesterFocus: "balanced", questExpLedger: {},
      lastPlaybook: null, lastPlaybookSource: "", proofEdits: {}, reviews: []
    };
    state.semesterCourses = Object.fromEntries(Object.entries(transcript).map(([term, rows]) => [
      term, rows.map(([name, credits, grade, kind]) => ({
        name, credits, grade, isMajor: kind === "major" || kind === "design",
        kind, english: false, repeat: false
      }))
    ]));
    const courses = Object.values(state.semesterCourses).flat().map(row => ({
      ...row, mark: row.grade.replace(/0$/, "")
    }));
    const {after, counted, nextGpa} = L.semester({}, null, {courses});
    const major = L.semester({}, null, {courses: courses.filter(row => row.isMajor)});
    state.profile = {
      name: "다온 · 가상 학생", deptKey: "civil_abeek", grade: "3학년 1학기",
      totalCred: after.total, majorCred: after.major, liberalCred: after.liberal,
      mscCred: after.msc, designCred: after.design, gpa: nextGpa,
      majorGpa: major.nextGpa, engCourses: after.engCourses, toeic: 0, speaking: "IH",
      capstoneDone: false, internshipDone: false, planCred: 0, expectedTermGpa: null,
      department: "사회환경공학부", college: "공과대학", entryYear: "2023",
      entryYearConfirmed: true, age: 22, ageType: "full",
      otherCred: after.total - after.major - after.liberal, graded: counted, studySource: "rows"
    };
    state.semesters = {
      "2023:사회환경공학부": {
        goal: 3.7, load: 18, courses: [{
          title: "상하수도공학및설계", credits: 3, mark: "A+", kind: "major",
          english: false, repeat: false, term: "3학년 1학기"
        }]
      }
    };
    for (const row of activities) L.saveRecord(state, {...row, updated: Date.now()});
    state.customQuests = [{
      id: "custom_demo_contest", category: "공모전", title: "2026 건국대 생성형 AI 활용 사례 공모전 제출",
      shortMeta: "직접 등록 · AI와 일일 한도 공유", desc: "기본 300 EXP · 한도가 남은 만큼 지급해요.",
      exp: 300, theme: "rose"
    }];
    state.jobPosting = posting;
    const [title, ...lines] = posting.split("\n");
    state.jobTarget = {id: "practice-brief", kind: "job", title,
      description: lines.join("\n"), tags: [], practice: true, own: false};
    return state;
  }

  // A student's changes invalidate the connection to the recorded AI answer.
  function matches(state) {
    return state?.sample === "contest" && state.jobPosting === posting &&
      root.KUProof.request(state) === response.requestId;
  }
  function answer(mode = "normal") {
    const data = JSON.parse(JSON.stringify(response));
    const item = data.storylines[0];
    switch (mode) {
      case "restore": case "normal": break;
      case "tamper": case "claim":
        item.draft = "제가 팀장으로 사업을 총괄해 실제 침수 피해를 42% 줄였습니다.";
        break;
      case "missing": item.citedIds = ["EXP-05","EXP-99"]; break;
      case "empty": item.citedIds = []; break;
      case "mismatch": item.citedIds = ["EXP-03"]; break;
      default: throw Error("알 수 없는 체험 항목이에요.");
    }
    return data;
  }
  root.KUContest = Object.freeze({create, matches, answer});
})(typeof window !== "undefined" ? window : globalThis);
