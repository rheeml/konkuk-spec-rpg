"""Build the reviewed 2026 KU program directory and check public sources when requested."""
import argparse
import json
import sys
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PORTAL = "https://wein.konkuk.ac.kr/redirect?url=/ptfol/imng/comprSbjtMngt/icmpNsbjtApl/genl/findTotPcondList.do"
GUIDE = "https://job.konkuk.ac.kr/bbs/job/4083/1167181/artclView.do?layout=unknown"
PDF = "https://job.konkuk.ac.kr/bbs/job/4083/1205747/download.do"
BOARD = "https://www.konkuk.ac.kr/konkuk/2240/subview.do"
CHECKED = "2026-12-20"
TERMS = {"1": "1학기", "2": "2학기", "S": "하계", "W": "동계"}
CONDITIONAL = {1, 15, 16, 23, 24, 26, 29, 33, 34, 35, 36, 39, 40}
RESTRICTED = {1, 28, 29, 30, 31, 34, 35, 36, 38}
GRADES = {1: [1], 20: [2, 3, 4], 21: [3, 4], 25: [3, 4], 30: [2, 3, 4]}

# Printed handbook pp. 20–64. Row ID, name, organizer, terms, KUM, topic, competency, short editorial note.
PROGRAMS = [
    (1, "전공 및 진로탐색 구슬(KUSLS) 길잡이", "KU자유전공학부", "12", "10~40", "진로·취업", "종합적 사고력", "흥미와 적성을 바탕으로 전공 선택과 수강 계획을 세워요."),
    (2, "학[學]-UP! 프로그램", "WE人교육센터", "12", "10~60", "학습·연구", "성실성", "매주 공부 계획을 실행하고 점검하는 습관을 만들어요."),
    (3, "학습법 워크숍", "WE人교육센터", "12SW", "10~30", "학습·연구", "주도성", "대면 워크숍이나 온라인 특강에서 공부 방법을 익혀요."),
    (4, "학습공동체 Learning & Sharing +", "WE人교육센터", "12", "40~80", "학습·연구", "주도성", "동료와 함께 전공 또는 융합 주제를 정해 공부해요."),
    (5, "자기주도 및 창의적 경험을 지원하는 학생 공모전", "WE人교육센터", "12", "20", "공모·창작", "종합적 사고력", "사회 문제를 분석하고 직접 구상한 해법을 공모전에 제출해요."),
    (6, "인권센터 집단상담 프로그램", "인권센터", "12", "50", "상담·소통", "소통역량", "인권과 성평등을 주제로 함께 이야기하는 소그룹 상담이에요."),
    (7, "인권 서포터즈 프로그램", "인권센터", "12", "90", "봉사·참여", "소통역량", "대학 내 인권과 성평등에 관한 인식 개선 활동에 참여해요."),
    (8, "인권센터 인권 강좌", "인권센터", "12", "10~40", "상담·소통", "글로벌 시민의식", "전문가와 함께 차별과 인권 침해에 대처하는 방법을 배워요."),
    (9, "수요자 맞춤형 집단상담 프로그램", "심리상담센터", "12", "30", "상담·소통", "소통역량", "또래와 대화하며 대학생활의 고민과 해결 방법을 살펴봐요."),
    (10, "KU상담센터 서포터즈", "심리상담센터", "12", "90", "봉사·참여", "소통역량", "또래 상담 활동으로 학우의 적응과 진로 탐색을 도와요."),
    (11, "위인전 심리검사 해석 워크숍", "심리상담센터", "12", "20", "상담·소통", "종합적 사고력", "성격, 적성, 학습전략 검사 결과를 읽고 생활에 적용해요."),
    (12, "학생 해외탐방 프로그램", "학생지원팀", "S", "40", "국제·문화", "글로벌 시민의식", "해외 문화와 교육 현장을 탐방해요. 일정과 참가비를 확인하세요."),
    (13, "KUmbrella 국내봉사", "사회봉사센터", "2S", "10", "봉사·참여", "소통역량", "교내 구성원과 함께 지역 사회의 이웃을 돕는 봉사에 참여해요."),
    (14, "지속가능한 환경을 위한 KU그린봉사단", "사회봉사센터", "12", "20", "봉사·참여", "글로벌 시민의식", "환경 문제를 다루는 캠퍼스 봉사활동을 기획하고 실천해요."),
    (15, "KUmbrella 성신의 해외봉사", "사회봉사센터", "W", "40", "봉사·참여", "글로벌 시민의식", "해외 주거 취약계층의 생활 환경 개선에 참여해요."),
    (16, "지역사회 봉사단 KU 네이버스", "사회봉사센터", "12", "20", "봉사·참여", "글로벌 시민의식", "지역사회의 불평등과 인권 문제에 관심을 갖고 봉사 방법을 찾아요."),
    (17, "직무의 발견", "진로취업센터", "W", "10", "진로·취업", "주도성", "산업별 현직자의 경험을 듣고 관심 직무에 필요한 역량을 찾아요."),
    (18, "진로의 발견", "진로취업센터", "12SW", "10", "진로·취업", "종합적 사고력", "데이터와 AI 도구를 활용해 진로 계획을 구체화해요."),
    (19, "릴레이 직무 컨설팅", "대학일자리플러스 사업운영센터", "1", "10~60", "진로·취업", "주도성", "직무별 특강과 취업 실습에 참여해요. 위인전 공지에서 운영사 신청 방법을 확인하세요."),
    (20, "Junior Elite 프로그램", "대학일자리플러스 사업운영센터", "SW", "10~80", "진로·취업", "종합적 사고력", "현장실습과 인턴 지원을 위한 직무 분석, 입사지원서 작성, 면접을 연습해요."),
    (21, "Elite 프로그램", "대학일자리플러스 사업운영센터", "S", "20", "진로·취업", "종합적 사고력", "산업과 직무를 분석하고 지원 서류와 면접을 준비해요."),
    (22, "글쓰기 클리닉", "상허교양대학 교양교육센터", "12", "10~30", "학습·연구", "소통역량", "일대일 첨삭으로 글을 다듬거나 에세이 경진대회에 참여해요."),
    (23, "성신의 토론 콘테스트", "상허교양대학 교양교육센터", "12", "10~30", "공모·창작", "종합적 사고력", "사회적 쟁점에 관한 논제를 제안하거나 토론대회에서 논증을 펼쳐요."),
    (24, "기초교양 SW클리닉", "상허교양대학 교양교육센터", "12", "10~30", "학습·연구", "종합적 사고력", "프로그래밍을 처음 배우는 학생을 위한 일대일 보충 지도예요."),
    (25, "학부생 연구인턴 프로그램(RUS)", "대학원 행정실", "12", "30", "학습·연구", "종합적 사고력", "연구실에서 지도받으며 연구 주제를 정하고 실험과 분석을 경험해요."),
    (26, "대학혁신지원사업 서포터즈", "혁신지원사업센터", "12", "20", "봉사·참여", "창의역량", "사업 참여자를 인터뷰하고 비교과 프로그램 개선 의견을 정리해요."),
    (27, "Intercultural Seminar", "국제처 국제교류협력팀", "12SW", "10~50", "국제·문화", "글로벌 시민의식", "해외 연사와 다양한 문화권의 사회 문제를 토론해요."),
    (28, "교육공학과 M.E.A.N. 전시회", "교육공학과", "12", "90", "공모·창작", "종합적 사고력", "팀 단위로 개발한 교육 프로그램과 교수 매체를 전시해요."),
    (29, "교육공학포럼", "교육공학과", "12", "10~40", "진로·취업", "주도성", "교육 현장 전문가의 강연으로 교수 설계와 콘텐츠 개발 직무를 살펴봐요."),
    (30, "맞춤형 창업 K-FOOD 인턴십", "축산식품생명공학과", "12", "60", "진로·취업", "창의역량", "식품 시장을 조사하고 제품 아이디어를 개발해 창업에 도전해요."),
    (31, "드론 경진대회(FLY WITH DRONE)", "스마트운행체공학과", "12", "50", "공모·창작", "창의역량", "산업체와 연계해 드론 기술 문제를 해결하고 경진대회를 운영해요."),
    (32, "기후 워크숍 · 답사로 배우는 지리와 기후", "지리학과", "", "50", "학습·연구", "종합적 사고력", "현장 답사와 토론으로 지리와 기후를 공부해요."),
    (33, "지리답사·세미나 · 지역의 기억, 오늘의 도시", "지리학과", "12", "10~60", "학습·연구", "종합적 사고력", "답사지 자료를 조사하고 도시를 관찰한 결과를 토론해요."),
    (34, "참여형 역사답사 교육프로그램", "사학과", "1S", "30", "국제·문화", "주도성", "서울의 역사와 문화를 소개하는 체험 수업을 기획해요."),
    (35, "박물관 속 역사문화유산탐방", "사학과", "1S", "40", "국제·문화", "종합적 사고력", "초등학생을 대상으로 박물관 문화유산 체험을 운영해요."),
    (36, "광진, 너른 나루[廣津]를 가로지르며", "사학과", "1S", "20", "국제·문화", "종합적 사고력", "청소년과 광진구 유적지를 답사하며 역사를 설명해요."),
    (37, "ESG 지속가능경영 보고서의 분석과 이해", "경영학과", "SW", "50", "공모·창작", "종합적 사고력", "기업 보고서를 분석하고 K-ESG 지표를 적용하는 경진대회예요."),
    (38, "KUME 연주 프로그램(추계음악회)", "음악교육과", "2", "50", "국제·문화", "소통역량", "전공 연주 무대를 준비하며 연주와 무대 매너를 익혀요."),
    (39, "TEACHER 멘토링", "일어교육과", "12", "10", "진로·취업", "주도성", "현직 교사에게 일본어 교직과 임용시험 준비 방법을 들어요."),
    (40, "맞춤형 취업인재양성 프로그램", "일어교육과", "12", "10", "진로·취업", "소통역량", "일본어를 활용할 수 있는 외국계 기업의 업무를 탐색해요."),
    (41, "일본어 스피치 대회", "일어교육과", "1", "30", "공모·창작", "소통역량", "일본어 문학 작품을 낭독하며 발음과 표현을 연습해요."),
]


def catalog():
    for n, name, owner, term, miles, category, skill, short in PROGRAMS:
        status = "조건부 인증" if n in CONDITIONAL else "인증"
        if n == 41:
            status = "인증 구분 확인"
        yield dict(
            id=f"wein-2026-{n:02}", kind="catalog", handbookNo=n, title=name,
            source="건국대 위인교육센터 · 2026 핸드북", organizer=owner,
            url=f"{PDF}#page={12+(n-1)//2}", page=21+n, publishedAt="2026-02-10",
            deadline=None, category=category, summary=short, certification=status,
            season="·".join(TERMS[t] for t in term) or "미정", mileage=miles+"점",
            grades=GRADES.get(n, [1, 2, 3, 4]), department=owner if n in RESTRICTED else None,
            tags=[skill, owner], applyUrl=PORTAL, applyLabel="위인전에서 찾기",
        )

# Current rounds supersede the annual schedule. No deadline inferred from a start date.
def rounds():
    entries = [
        (1214771, "12-15", "eDISC 커리어로드맵 디벨롭 워크숍",
         "2026-12-30", "2026-12-30", "진로취업센터", "진로·취업",
         "12월 30일 14~17시 온라인으로 직무를 찾고 AI로 진로 계획을 세워요. 재·휴학생 대상이며 위인전에서 신청해요.",
         ["위인전", "직무 탐색", "AI"], PORTAL),
        (1213021, "11-26", "동계 JUNIOR ELITE",
         "2026-12-21", "2027-01-15", "대학일자리플러스센터", "진로·취업",
         "1~4학년 재·휴학생 등 대상. 인턴과 현장실습 지원을 연습해요. 회차 이틀 전 정오까지, 월요일 특강은 전 주 금요일 정오까지 신청해요.",
         ["자소서", "인턴", "면접"], "https://forms.gle/czzufrNkiEybmwie8"),
        (1214029, "12-07", "동계 ELITE",
         "2026-12-21", "2027-01-17", "대학일자리플러스센터", "진로·취업",
         "진로·취업·통합 중 한 과정을 선택해요. 3·4학년 재학생 중심으로 운영하며 휴학생·졸업생 등은 인증 조건을 별도로 확인하세요.",
         ["직무 분석", "자소서", "모의면접"], "https://forms.gle/qgu5KferNBVg2X1h7"),
        (1214677, "12-14", "동계 반도체 실습 프로그램",
         "2027-01-11", "2027-01-16", "대학일자리플러스센터", "학습·연구",
         "12월 22일 오전 10시 접수 시작. 이론과 실습을 함께 듣는 과정은 건국대생 12명을 선발해요. 신청서와 전 일정 참석이 필요해요.",
         ["반도체", "직무 분석", "공정"], "https://forms.gle/SBhTPek84SMQVuw27"),
    ]
    for key, posted, name, start, end, owner, category, brief, tags, link in entries:
        item = dict(
            id=f"wein-job-{key}", kind="notice", title=name, source="건국대 취창업 공지",
            url=f"https://www.konkuk.ac.kr/combBbs/konkuk/2/4083/{key}/view.do",
            publishedAt="2026-"+posted, category=category, deadline=None,
            startsOn=start, endsOn=end, season="동계", organizer=owner, summary=brief,
            tags=tags, applyUrl=link, applyLabel="위인전에서 찾기" if link==PORTAL else "신청 폼",
            grades=[], department=None, mileage="", certification="",
        )
        if key == 1214677:
            item["opensOn"] = "2026-12-22"
        if key in {1213021, 1214029}:
            junior = key == 1213021
            item.update(handbookNo=20 if junior else 21, grades=[1, 2, 3, 4] if junior else [3, 4],
                        certification="인증", mileage="최대 80점" if junior else "인증 시 20점")
        yield item


def build():
    items = list(rounds())
    covered = {i.get("handbookNo") for i in items}
    items.extend(row for row in catalog() if row["handbookNo"] not in covered)
    if len({row["id"] for row in items}) != len(items):
        raise ValueError("프로그램 ID 중복")
    if sorted(row["handbookNo"] for row in items if "handbookNo" in row) != list(range(1, 42)):
        raise ValueError("핸드북 41개 항목 확인 필요")
    return dict(updatedAt=CHECKED, portal=PORTAL, handbook=GUIDE, pdf=PDF, board=BOARD, items=items)


def verify():
    """Check public KU link destinations. No login, application requests, or reading personal records."""
    sys.path.insert(0, str(ROOT / "auto" / "통합_알리미_봇"))
    from common import get_html, norm, page_body, parse_board, Source

    def links(page, origin):
        return {urljoin(origin, a) for a in page.xpath('//a[@href]/@href')}

    home = "https://wein.konkuk.ac.kr/"
    if PORTAL not in links(get_html(home), home):
        raise ValueError("위인전 교내비교과 메뉴 변경")
    if PDF not in links(get_html(GUIDE), GUIDE):
        raise ValueError("2026학년도 핸드북 첨부파일 변경")
    board = Source("건국대 취창업 공지", BOARD, parse_board)
    posts = {row['url']: row for row in parse_board(get_html(BOARD), board)}
    for item in rounds():
        url = item["url"]
        if posts.get(url, {}).get("publishedAt") != item["publishedAt"]:
            raise ValueError(f"공고 최신 목록 또는 게시일 확인 필요 {url}")
        page = get_html(url)
        body = norm(page_body(page))
        if item["applyUrl"] == PORTAL:
            match = "위인전" in body
        else:
            match = item["applyUrl"] in links(page, url)
        if not match:
            raise ValueError(f"신청 경로 확인 필요 {url}")
    print("위인전 교내비교과 메뉴, 위인교육센터 핸드북, 동계 4개 공지 게시일·신청 경로 확인")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="건국대학교 비교과 안내 자료 생성")
    parser.add_argument("--verify", action="store_true", help="저장 전 공개 게시판의 링크와 날짜 대조")
    args = parser.parse_args()
    if args.verify:
        verify()
    result = build()
    path = ROOT / "data" / "wein.json"
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(f"{len(result['items'])}개 프로그램 · 자료 확인일 {CHECKED}")
