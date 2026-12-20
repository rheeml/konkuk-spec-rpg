"""Build a public Linkareer job snapshot and Q-Net certificate directory for 쿠준히."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile
from urllib.parse import parse_qsl, urlencode, urlsplit
from urllib.request import Request, urlopen

from lxml import html

sys.path.insert(0, str(Path(__file__).resolve().parent / "통합_알리미_봇"))
from common import KST, get_html, norm  # noqa: E402

OUTPUT = Path(__file__).resolve().parents[1] / "data" / "careers.json"
PORTAL = "https://linkareer.com/list/recruit?filterBy_jobTypes=NEW"
# The first four recent pages plus a sample from fields with fewer postings.
BOARDS = [(f"{PORTAL}&page={p}", 12) for p in range(1, 5)] + [
    (f"{PORTAL}&filterBy_categoryIDs={code}", limit)
    for code, limit in [(100011, 12), (100012, 5), (100013, 4), (100004, 5), (100008, 6)]
]
QNET = "https://www.q-net.or.kr/crf005.do?id=crf00503&jmCd="
# Official code and name, then editorial keywords and an example of a practice task.
CERTS = [
    ("1250", "토목기사", "토목 건설 구조 수자원", "수리학·토질역학 실습에서 설계 조건을 바꾼 계산표 만들기"),
    ("1380", "측량및지형공간정보기사", "측량 GIS 토목 공간정보", "수준측량 오차를 조정하고 지형도에 결과 표시하기"),
    ("1662", "수질환경기사", "환경 수자원 수질", "하천 수질 관측값을 월별로 비교하고 처리 공정 정리하기"),
    ("1440", "건설안전기사", "건설 안전 토목 시공", "공정별 추락·붕괴 위험과 점검 항목 정리하기"),
    ("1630", "건축기사", "건축 설계 BIM 시공", "건축 도면과 물량 산출표의 차이 검토하기"),
    ("1661", "대기환경기사", "환경 대기 보건", "지역별 대기오염 관측값과 배출원 비교하기"),
    ("1431", "산업안전기사", "산업안전 안전 생산관리", "공정별 위험요인과 개선 우선순위 기록하기"),
    ("1472", "산업위생관리기사", "환경 보건 산업위생", "작업환경의 노출 경로와 관리 방안 분류하기"),
    ("1350", "도시계획기사", "도시계획 GIS 부동산", "생활권별 공공시설 접근성을 지도에 표현하기"),
    ("1370", "조경기사", "조경 설계 생태", "캠퍼스 녹지의 동선과 식재 계획 비교하기"),
    ("1564", "산림기사", "산림 생태 환경", "산림 조사자료에서 수종별 분포 정리하기"),
    ("1150", "전기기사", "전기 전력 회로 설비", "모의 부하 조건에 따른 전력 손실 계산하기"),
    ("1170", "전자기사", "전자 회로 임베디드 반도체", "회로 시뮬레이션과 측정값의 차이 정리하기"),
    ("1910", "소방설비기사(전기분야)", "전기 소방 설비 안전", "화재 감지와 경보 회로의 동작 순서 설명하기"),
    ("1021", "일반기계기사", "기계설계 CAD 모빌리티", "부품 도면에 공차와 재료 선정 근거 작성하기"),
    ("1177", "로봇기구개발기사", "로봇 기계설계 제어", "로봇 관절의 가동 범위와 간섭 검토하기"),
    ("1340", "에너지관리기사", "에너지 설비 공정", "모의 공정에서 에너지 수지 계산하기"),
    ("1110", "화공기사", "화학 소재 공정", "반응 공정의 물질수지 검산하기"),
    ("1563", "화학분석기사", "화학 분석 품질관리 소재", "시료별 측정 오차와 검량선 비교하기"),
    ("1500", "품질경영기사", "품질 통계 생산관리 데이터", "공정 불량률을 관리도로 시각화하기"),
    ("1320", "정보처리기사", "개발 소프트웨어 백엔드 데이터", "요구사항별 기능 테스트와 결함 수정 이력 남기기"),
    ("9521", "사회조사분석사2급", "조사분석 통계 마케팅 리서치", "설문 표본과 응답률을 포함한 분석 보고서 작성하기"),
    ("9536", "컨벤션기획사2급", "컨벤션 전시 이벤트 기획", "행사 운영표와 참가비 손익분기점 계산하기"),
    ("9630", "공인중개사", "부동산 중개 자산관리", "모의 부동산 계약의 권리관계 검토표 만들기"),
    ("9625", "관광통역안내사", "외국어 통번역 관광 문화재", "외국인 대상 문화유산 해설문 작성하기"),
    ("9511", "직업상담사2급", "상담 교육 HRD", "직무별 준비 경로와 상담 질문 설계하기"),
    ("9540", "임상심리사2급", "상담 심리 보건", "가상 사례로 심리검사 해석의 한계 정리하기"),
    ("9546", "스포츠경영관리사", "스포츠 체육 마케팅", "체육 행사 참가자 모집과 운영 예산 기획하기"),
    ("1790", "시각디자인기사", "그래픽 디자인 브랜딩 UX", "사용자 피드백을 반영한 안내물 개선안 제작하기"),
    ("1982", "컬러리스트기사", "패션 의상 디자인 화장품", "제품 색상과 사용 환경을 고려한 배색안 비교하기"),
    ("6791", "전자출판기능사", "출판 편집 콘텐츠", "전자책 목차와 본문 스타일 통일하기"),
    ("9545", "멀티미디어콘텐츠제작전문가", "영상 편집 콘텐츠 미디어", "기획부터 편집까지 1분 영상 제작 과정 기록하기"),
    ("1176", "의공기사", "의료기기 헬스케어 전자", "모의 생체신호에서 측정 잡음 비교하기"),
    ("9105", "국제의료관광코디네이터", "헬스케어 국제협력 관광", "외국인 고객의 예약부터 통역 안내까지 절차 정리하기"),
    ("1800", "바이오화학제품제조기사", "바이오 공정 품질", "제조 공정의 품질관리 문서 흐름 정리하기"),
    ("1530", "식품안전기사", "식품 품질 안전 유통", "식품 유통 단계별 품질관리 요소 정리하기"),
    ("1581", "축산기사", "축산 동물복지 스마트팜", "축사 환경 관측자료를 시간대별로 정리하기"),
    ("1592", "유기농업기사", "농업 작물 스마트팜", "토양 조건과 작물 생육 관측 결과 비교하기"),
    ("1989", "생물분류기사(동물)", "동물 생명과학 생태", "공개 생물다양성 자료에서 동물 분포도 작성하기"),
]

# Separate practice examples. Never publish an application URL for a closed example.
EXAMPLES = [
    {"id": "job-367971", "organization": "한국상하수도협회", "deadline": "2026-12-15",
     "title": "[한국상하수도협회] 2026년 제3차 신규직원(정규직) 채용공고",
     "tags": ["토목", "환경", "수자원", "상하수도", "AI"],
     "summary": "마감 · 실습용 · 수도시설 진단, 하수관로 판독 검증, AI 사업 기획·관리"},
    {"id": "job-369651", "organization": "HL디앤아이한라", "deadline": "2026-12-10",
     "title": "[HL디앤아이한라] 2026 하반기 HL그룹 신입사원 채용",
     "tags": ["토목", "건설", "건축", "안전"],
     "summary": "마감 · 실습용 · 토목·건축·안전 신입 모집 공고로 직무별 지원동기 연습"},
]


def practice_jobs():
    return [dict(item, type="job", source="링커리어", practice=True,
                 url="https://linkareer.com/activity/" + item["id"].removeprefix("job-"))
            for item in EXAMPLES]


EDUCATION = {"COLLEGE_GRADUATE_4_YEARS": "4년제 대졸 이상",
             "COLLEGE_GRADUATE_2_3_YEARS": "전문대졸 이상", "HIGH_SCHOOL_GRADUATE": "고졸 이상",
             "MASTER_GRADUATE": "석사 이상", "DOCTOR_GRADUATE": "박사 이상"}
# Keep original job pages available even if an external apply link cannot be validated.
APPLY_HOSTS = ("recruiter.co.kr", "greetinghr.com", "ninehire.site", "careers.lg.com",
               "myworkdayjobs.com", "talent.hyundai.com", "recruit.ehyundai.com",
               "recruit.daesung.co.kr", "www.pearlabyss.com", "www.saramin.co.kr",
               "www.jobkorea.co.kr", "toss.im", "careers.merckgroup.com", "www.ajou.ac.kr")


POPULAR_NATIONAL_CERTS = [
    ("cert-korcham-com1", "컴퓨터활용능력 1급", "대한상공회의소", "대한상공회의소", "https://license.korcham.net/",
     "OA 엑셀 액세스 데이터 공기업 사무", "스프레드시트 함수·매크로와 데이터베이스 쿼리 실기 기출 5회분 반복 풀이"),
    ("cert-korcham-com2", "컴퓨터활용능력 2급", "대한상공회의소", "대한상공회의소", "https://license.korcham.net/",
     "OA 엑셀 사무 행정 공기업", "실무 엑셀 함수·피벗테이블·차트 작업형 기출 시간 내 풀이 연습"),
    ("cert-history-adv", "한국사능력검정시험 (심화)", "국사편찬위원회", "국사편찬위원회", "https://www.historyexam.go.kr/",
     "한국사 공기업 공무원 인문 교양", "시대별 핵심 사건 연표 정리 후 최근 10회차 기출 오답 키워드 암기"),
    ("cert-klt-kbs", "KBS 한국어능력시험", "KBS 한국어진흥원", "KBS 한국어진흥원", "https://www.klt.or.kr/",
     "한국어 언론 공기업 문서작성 미디어", "어휘·어법 빈출 유형과 읽기·쓰기 기출 지문 시간 배분 연습"),
    ("cert-dataq-sqld", "SQLD (SQL 개발자)", "데이터자격검정", "한국데이터산업진흥원", "https://www.dataq.or.kr/",
     "SQL 데이터 백엔드 DB 분석", "데이터 모델링 정규화와 JOIN·윈도우 함수 기출 쿼리 직접 실행 연습"),
    ("cert-dataq-adsp", "ADsP (데이터분석 준전문가)", "데이터자격검정", "한국데이터산업진흥원", "https://www.dataq.or.kr/",
     "데이터 통계 분석 마케팅 기획", "데이터 분석 기획·기초 통계·머신러닝 핵심 개념과 기출 요약 정리"),
    ("cert-dataq-bigdata", "빅데이터분석기사", "데이터자격검정", "한국데이터산업진흥원", "https://www.dataq.or.kr/",
     "빅데이터 데이터 AI 통계 파이썬", "Python pandas 전처리부터 회귀·분류 모델링 작업형 1·2·3유형 완주"),
    ("cert-kacpta-acc1", "전산회계 1급", "한국세무사회", "한국세무사회", "https://license.kacpta.or.kr/",
     "회계 재무 경영 사무 공기업", "분개·부가가치세 이론 정리와 케이렙(KcLep) 실무 전표 입력 연습"),
    ("cert-kacpta-tax2", "전산세무 2급", "한국세무사회", "한국세무사회", "https://license.kacpta.or.kr/",
     "세무 회계 재무 경영 금융", "원가회계·부가세 부속서류·연말정산 실무 입력 기출 반복"),
    ("cert-samil-fin", "재경관리사", "삼일회계법인", "삼일회계법인", "https://www.samilexam.com/",
     "재무 회계 세무 금융 경영", "재무회계·세무회계·원가관리회계 3과목 핵심 계산 문제 회독"),
    ("cert-korcham-trade", "무역영어 1급", "대한상공회의소", "대한상공회의소", "https://license.korcham.net/",
     "무역 영어 해외영업 물류 국제무역", "Incoterms·신용장(L/C) 실무 용어와 영문 무역 서신 독해 기출 풀이"),
    ("cert-kita-trade1", "국제무역사 1급", "한국무역협회", "한국무역협회", "https://www.tradecampus.com/",
     "무역 통관 해외영업 물류 국제무역", "무역규범·무역결제·무역계약·무역영어 4영역 핵심 사례 정리"),
    ("cert-korcham-word", "워드프로세서", "대한상공회의소", "대한상공회의소", "https://license.korcham.net/",
     "OA 문서작성 사무 행정 공기업", "한글(HWP) 스타일·표·차트 단축키 숙달 및 30분 내 문서 작성 연습"),
    ("cert-kpc-gtq1", "GTQ 그래픽기술자격 1급", "한국생산성본부", "한국생산성본부", "https://license.kpc.or.kr/",
     "포토샵 디자인 그래픽 콘텐츠 마케팅", "포토샵 펜툴·레이어 마스크·합성 4문항 90분 실전 타임어택 연습"),
    ("cert-kbi-credit", "신용분석사", "한국금융연수원", "한국금융연수원", "https://www.kbi.or.kr/",
     "금융 은행 재무 회계 자산관리", "기업 재무제표 분석·현금흐름표·신용평가 핵심 공식과 기출 풀이"),
    ("cert-9620", "물류관리사", "Q-Net", "한국산업인력공단", "https://www.q-net.or.kr/crf005.do?id=crf00503&jmCd=9620",
     "물류 유통 SCM 무역 생산관리", "물류관리론·화물운송·보관하역·물류법규 5과목 기출 핵심 정리"),
]


def certificates():
    popular = [{"id": cid, "type": "certificate", "title": title, "source": src,
                "organization": org, "url": url, "deadline": None,
                "tags": words.split(), "summary": "준비 예시 · " + task}
               for cid, title, src, org, url, words, task in POPULAR_NATIONAL_CERTS]
    qnet = [{"id": "cert-" + code, "type": "certificate", "title": title, "source": "Q-Net",
             "organization": "한국산업인력공단", "url": QNET + code, "deadline": None,
             "tags": words.split(), "summary": "준비 예시 · " + task}
            for code, title, words, task in CERTS]
    return popular + qnet


def verify_certificate(item):
    with urlopen(Request(item["url"], headers={"User-Agent": "KU-StudentFeed/1.0"}), timeout=15) as r:
        doc = html.fromstring(r.read(1_000_000).decode("utf-8"))
    return (doc.xpath('//*[@id="jmName"]/text()') == [item["title"]]
            and doc.xpath('//input[@name="instiNm3"]/@value') == [item["organization"]])


def props(doc):
    return json.loads(doc.xpath('//script[@id="__NEXT_DATA__"]/text()')[0])["props"]["pageProps"]


def date_from_row(item, displayed, today):
    # The list's epoch may be offset by nine hours. Match the printed MM.DD first.
    if item.get("recruitType") in ("ASAP", "ALWAYS"):
        return None
    stamp = item.get("recruitCloseAt")
    if not isinstance(stamp, (float, int)):
        raise ValueError("missing closing timestamp")
    match = re.search(r"(\d\d?)\.(\d\d?)", displayed)
    if match:
        for zone in (timezone.utc, KST):
            when = datetime.fromtimestamp(stamp / 1000, zone).date()
            if (when.month, when.day) == tuple(map(int, match.groups())):
                if today <= when <= today + timedelta(days=366):
                    return when.isoformat()
    raise ValueError("unknown, expired or implausible deadline")


def list_jobs(doc, today):
    data = props(doc)
    meta = data["__APOLLO_STATE__"]
    printed = {}
    for tr in doc.xpath('//tr[td//a[starts-with(@href,"/activity/")]]'):
        url = tr.xpath('.//a[starts-with(@href,"/activity/")]/@href')[0]
        printed[url.strip("/").split("/")[-1]] = norm(tr.xpath("string(td[5])"))
    for source in data["activityItems"]:
        match = re.fullmatch(r"https://linkareer\.com/activity/(\d+)", source.get("url", ""))
        if not match:
            continue
        key = match[1]
        job = meta.get("Activity:" + key, {})
        title, org = norm(job.get("title") or ""), norm(job.get("organizationName") or "")
        if not org or not title or "NEW" not in job.get("jobTypes", []):
            continue
        if re.search("인턴|투잡|주말알바|재택 주문관리|꿀스펙|창업경진대회|정착지원|근무요일자율", title):
            continue
        try:
            deadline = date_from_row(job, printed.get(key, ""), today)
        except (ValueError, OverflowError):
            continue
        sections, tags = [], []
        for ref in job.get("categories") or []:
            cat = meta.get(ref.get("__ref"), {})
            parent = meta.get((cat.get("parent") or {}).get("__ref"), {}).get("name")
            if parent:
                sections.append(parent)
            label = cat.get("name")
            if label and label != "전체":
                tags.append(label)
        tags = list(dict.fromkeys(tags + sections))[:10]
        region = [r["name"] for r in job.get("regions", []) if r.get("name")]
        kind = "신입·경력" if "EXPERIENCED" in job["jobTypes"] else "신입"
        note = {"ASAP": "채용 시 마감", "ALWAYS": "상시채용"}.get(job["recruitType"], "")
        fields = [kind, ", ".join(tags[:3]), "·".join(region[:3]), note]
        yield {"id": "job-" + key, "type": "job", "source": "링커리어", "title": title[:200],
               "organization": org[:100], "url": source["url"], "deadline": deadline,
               "tags": tags, "summary": " · ".join(filter(bool, fields))}


def apply_url(value):
    if not isinstance(value, str) or re.search(r"[\s\\]", value):
        return None
    u = urlsplit(value)
    if u.scheme != "https" or u.username is not None or not u.hostname or u.port not in (None, 443):
        return None
    if any(u.hostname == h or u.hostname.endswith("." + h) for h in APPLY_HOSTS):
        # Keep only application identifiers, never referral histories or user parameters.
        params = {"rec_idx", "job_id", "_jobOpeningNo", "jobnoticeSn", "systemKindCode", "id", "hireId", "regCoCd"}
        keep = [(k, v) for k, v in parse_qsl(u.query) if k in params and re.fullmatch(r"[A-Za-z0-9_-]+", v)]
        return u._replace(query=urlencode(keep), fragment="").geturl()
    return None


def enrich(job, doc, today):
    key = job["id"].removeprefix("job-")
    detail = props(doc)["__APOLLO_STATE__"]["Activity:" + key]
    if detail.get("status") != "OPEN" or "NEW" not in detail.get("jobTypes", []):
        return None
    if detail.get("recruitType") == "NORMAL":
        day = datetime.fromtimestamp(detail["recruitCloseAt"] / 1000, KST).date()
        if not today <= day <= today + timedelta(days=366):
            return None
        job["deadline"] = day.isoformat()
    org = detail.get("organizationType")
    edu = EDUCATION.get(detail.get("education"))
    if edu and detail.get("isExpectedGraduateAllowed"):
        edu += " (졸업예정 가능)"
    job["summary"] = " · ".join(filter(bool, [job["summary"], org, edu]))
    url = apply_url(detail.get("applyDetail"))
    if url:
        job["applyUrl"] = url
    return job


def build(details=0, verify=False):
    today = datetime.now(KST).date()
    jobs = {}
    # Bound simultaneous requests. A failed list must leave the previous snapshot intact.
    with ThreadPoolExecutor(2) as pool:
        boards = list(pool.map(get_html, [url for url, _ in BOARDS]))
    for doc, (_, limit) in zip(boards, BOARDS):
        n = 0
        for item in list_jobs(doc, today):
            if item["id"] in jobs:
                continue
            jobs[item["id"]] = item
            n += 1
            if n == limit:
                break
    if not jobs:
        raise ValueError("공개 채용 목록을 찾지 못했습니다.")
    def check(key):
        try:
            return enrich(jobs[key].copy(), get_html(jobs[key]["url"]), today)
        except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
            print(f"{key} 상세 조회 생략 · {type(exc).__name__}", file=sys.stderr)
            return jobs[key]

    keys = list(jobs)[:details]
    with ThreadPoolExecutor(2) as pool:
        for key, result in zip(keys, pool.map(check, keys)):
            if result is None:
                del jobs[key]
            else:
                jobs[key] = result
    if not jobs:
        raise ValueError("현재 표시할 채용 공고가 없습니다.")
    certs = certificates()
    if verify:
        with ThreadPoolExecutor(2) as pool:
            for item, valid in zip(certs, pool.map(verify_certificate, certs)):
                if not valid:
                    raise ValueError("Q-Net 종목 대조 필요 " + item["title"])
    return {"updatedAt": datetime.now(KST).isoformat(timespec="seconds"), "portal": PORTAL,
            "jobs": list(jobs.values()) + [j for j in practice_jobs() if j["id"] not in jobs],
            "certificates": certs}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--details", type=int, default=12, help="상세 공고 확인 수. 0이면 목록만 확인")
    parser.add_argument("--verify-certificates", action="store_true", help="Q-Net 종목명과 시행기관 확인")
    args = parser.parse_args()
    payload = build(max(0, args.details), args.verify_certificates)
    with NamedTemporaryFile("w", dir=OUTPUT.parent, encoding="utf-8", delete=False) as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    Path(f.name).replace(OUTPUT)
    closed = sum(bool(j.get("practice")) for j in payload["jobs"])
    print(f"신입 채용 {len(payload['jobs'])-closed}건 · 마감 실습 {closed}건 · 자격 {len(payload['certificates'])}개")
