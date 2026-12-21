"""Pluggable source adapters for Konkuk University notice boards."""
from __future__ import annotations

from abc import ABC, abstractmethod
import hashlib
import json
import re
import ssl
from urllib.parse import parse_qs, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from lxml import html as lxml_html

from .models import (
    NoticeItem,
    dedupe_notices,
    extract_summary_lines,
    mask_pii_text,
    normalize_date,
)

ALLOWED_DOMAINS = ("konkuk.ac.kr",)
USER_AGENT = "Mozilla/5.0 (compatible; KonkukSpecRPG-NoticeSync/1.0)"
SSL_CTX = ssl.create_default_context()


def is_allowed_url(url: str) -> bool:
    u = urlsplit(url)
    host = (u.hostname or "").lower()
    return (
        u.scheme in ("https", "http")
        and u.username is None
        and any(host == d or host.endswith("." + d) for d in ALLOWED_DOMAINS)
    )


class _SafeRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not is_allowed_url(newurl):
            raise ValueError(f"Blocked redirect outside allowed domains: {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def http_fetch(
    url: str,
    *,
    method: str = "GET",
    data: bytes | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 12,
) -> str:
    if not is_allowed_url(url):
        raise ValueError(f"Disallowed URL: {url}")
    hdrs = {"User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    req = Request(url, data=data, headers=hdrs, method=method)
    opener = build_opener(_SafeRedirect())
    # Use default SSL context via urllib opener
    with opener.open(req, timeout=timeout) as resp:
        raw = resp.read(2_500_000)
        enc = resp.headers.get_content_charset() or "utf-8"
    try:
        text = raw.decode(enc)
    except (LookupError, UnicodeDecodeError):
        text = raw.decode("cp949", "replace")
    if "웹 공격 차단 페이지" in text or "웹 방화벽에 의해 차단" in text:
        raise ValueError("Blocked by university WAF")
    return text


def _clean_text(node) -> str:
    return " ".join(node.itertext()).strip()


class NoticeAdapter(ABC):
    """Base adapter interface. Add a subclass and register in ADAPTERS to support a new board."""

    name: str = ""

    @abstractmethod
    def collect(self, *, limit: int = 10, fetch_detail: bool = True) -> list[NoticeItem]:
        raise NotImplementedError


class K2WebAdapter(NoticeAdapter):
    """건국대학교 K2Web CMS 공지사항 (학사/장학/취창업/국제/학생/일반)."""

    name = "k2web"
    DEFAULT_BOARDS: tuple[tuple[int, str], ...] = (
        (2238, "학사"),
        (2239, "장학"),
        (2240, "취창업"),
        (2241, "국제"),
        (2242, "학생"),
        (2244, "일반"),
    )

    def __init__(self, boards: tuple[tuple[int, str], ...] | None = None):
        self.boards = boards or self.DEFAULT_BOARDS

    @staticmethod
    def _extract_article_id(href: str) -> str:
        # Matches /bbs/konkuk/234/1214573/artclView.do or /combBbs/konkuk/2/4083/1214771/view.do
        m = re.search(r"/(\d+)/(?:artclView|view)\.do", href)
        if m:
            return m.group(1)
        return hashlib.sha1(href.encode("utf-8")).hexdigest()[:12]

    def _fetch_detail_summary(self, url: str, title: str) -> list[str]:
        try:
            body_html = http_fetch(url, timeout=10)
            doc = lxml_html.fromstring(body_html)
            nodes = doc.xpath('//*[contains(@class,"view-con")]')
            if not nodes:
                nodes = doc.xpath('//*[contains(@class,"artclView")]')
            if nodes:
                inner = lxml_html.tostring(nodes[0], encoding="unicode")
                lines = extract_summary_lines(inner, title=title, is_html=True, max_lines=3)
                if lines:
                    return lines
        except Exception:
            pass
        return ["상세 일정·대상 및 신청 방법은 건국대학교 원문 공지에서 확인하세요."]

    def collect(self, *, limit: int = 10, fetch_detail: bool = True) -> list[NoticeItem]:
        collected: list[NoticeItem] = []
        for board_no, category in self.boards:
            board_url = f"https://www.konkuk.ac.kr/konkuk/{board_no}/subview.do"
            source_name = f"k2web:{board_no}"
            try:
                page = http_fetch(board_url, timeout=12)
                doc = lxml_html.fromstring(page, base_url=board_url)
            except Exception as exc:
                print(f"[warn] {source_name}({category}) 목록 수집 실패: {exc}", flush=True)
                continue

            board_items: list[NoticeItem] = []
            seen_ids: set[str] = set()
            rows = doc.xpath('//tr[.//td[contains(@class,"td-subject")] | .//a[contains(@href,"artclView.do") or contains(@href,"jf_combBbs_view") or contains(@href,"/combBbs/")]]')
            for row in rows:
                links = row.xpath('.//td[contains(@class,"td-subject")]//a[@href]')
                if not links:
                    links = row.xpath('.//a[contains(@href,"artclView.do") or contains(@href,"jf_combBbs_view") or contains(@href,"/combBbs/")]')
                if not links:
                    continue
                a = next((lk for lk in links if lk.xpath(".//strong")), links[0])
                href = (a.get("href") or "").strip()
                if not href or "campusMap" in href:
                    continue
                comb = re.fullmatch(r"javascript:jf_combBbs_view\('([\w-]+)','(\d+)','(\d+)','(\d+)'\);?", href)
                if comb:
                    href = "/combBbs/" + "/".join(comb.groups()) + "/view.do"
                elif "artclView.do" not in href and "/combBbs/" not in href:
                    continue
                full_url = urljoin(board_url, href).split("?")[0]
                source_id = self._extract_article_id(full_url)
                if source_id in seen_ids:
                    # Deduplicate top-pinned (headline) + regular row within the same board
                    continue
                seen_ids.add(source_id)

                strong = a.xpath(".//strong")
                raw_title = _clean_text(strong[0] if strong else a)
                # Strip K2Web accessibility prefix/suffix like "새글"
                title = re.sub(r"\s*(?:새글|NEW)\s*$", "", raw_title, flags=re.IGNORECASE).strip()
                if not title:
                    continue

                date_cells = row.xpath('.//td[contains(@class,"td-date")]')
                published_at = normalize_date(_clean_text(date_cells[0])) if date_cells else normalize_date(_clean_text(row))
                summary = (
                    self._fetch_detail_summary(full_url, title)
                    if fetch_detail
                    else ["상세 일정·대상 및 신청 방법은 건국대학교 원문 공지에서 확인하세요."]
                )
                board_items.append(
                    NoticeItem(
                        source=source_name,
                        source_id=source_id,
                        category=category,
                        title=title,
                        summary_lines=summary,
                        url=full_url,
                        published_at=published_at,
                    )
                )
                if len(board_items) >= limit:
                    break
            collected.extend(board_items)
        return dedupe_notices(collected)


class LibraryPyxisAdapter(NoticeAdapter):
    """상허기념도서관 공지사항 (Pyxis JSON API)."""

    name = "library"
    LIST_URL = "https://library.konkuk.ac.kr/pyxis-api/1/bulletin-boards/1/bulletins"
    DETAIL_URL_FMT = "https://library.konkuk.ac.kr/pyxis-api/1/bulletins/1/{bid}"
    PUBLIC_URL_FMT = "https://library.konkuk.ac.kr/#/bbs/notice/{bid}"

    def _fetch_detail_summary(self, bid: str, title: str) -> list[str]:
        try:
            raw = http_fetch(self.DETAIL_URL_FMT.format(bid=bid), timeout=10)
            payload = json.loads(raw)
            content = (payload.get("data") or {}).get("content") or ""
            lines = extract_summary_lines(content, title=title, is_html=True, max_lines=3)
            if lines:
                return lines
        except Exception:
            pass
        return ["상허기념도서관 공지 원문에서 상세 이용 안내와 일정을 확인하세요."]

    def collect(self, *, limit: int = 10, fetch_detail: bool = True) -> list[NoticeItem]:
        raw = http_fetch(f"{self.LIST_URL}?max={max(limit * 2, 15)}&offset=0", timeout=12)
        payload = json.loads(raw)
        rows = (payload.get("data") or {}).get("list") or []
        items: list[NoticeItem] = []
        seen_ids: set[str] = set()

        for row in rows:
            if row.get("isPrivate"):
                continue
            bid = str(row.get("id") or "").strip()
            title = str(row.get("title") or "").strip()
            if not bid or not title or bid in seen_ids:
                continue
            seen_ids.add(bid)

            published_at = normalize_date(str(row.get("dateCreated") or ""))
            url = self.PUBLIC_URL_FMT.format(bid=bid)
            summary = (
                self._fetch_detail_summary(bid, title)
                if fetch_detail
                else ["상허기념도서관 공지 원문에서 상세 이용 안내와 일정을 확인하세요."]
            )
            items.append(
                NoticeItem(
                    source="library:notice",
                    source_id=bid,
                    category="도서관",
                    title=title,
                    summary_lines=summary,
                    url=url,
                    published_at=published_at,
                )
            )
            if len(items) >= limit:
                break
        return dedupe_notices(items)


class FieldSystemAdapter(NoticeAdapter):
    """건국대학교 현장실습 온라인 시스템 메인 공지 목록 (로그인 필요 본문 안내 처리)."""

    name = "field"
    HOME_URL = "https://field.konkuk.ac.kr/"
    LOGIN_GUIDE = [
        "현장실습 온라인 시스템(통합로그인) 접속 후 상세 공지 및 첨부 안내를 확인할 수 있습니다.",
        "모집 일정·신청 자격·학점 인정 기준은 아래 원문 사이트에서 직접 확인하세요.",
    ]

    def collect(self, *, limit: int = 10, fetch_detail: bool = True) -> list[NoticeItem]:
        # Detail pages require portal login; collect public main notice titles + dates safely.
        page = http_fetch(self.HOME_URL, timeout=12)
        doc = lxml_html.fromstring(page, base_url=self.HOME_URL)
        items: list[NoticeItem] = []
        seen_ids: set[str] = set()

        for a in doc.xpath('//a[contains(@onclick,"nologin")]'):
            title = _clean_text(a)
            if not title or title.upper() == "MORE" or len(title) < 4:
                continue
            parent = a.getparent()
            parent_text = _clean_text(parent) if parent is not None else ""
            published_at = normalize_date(parent_text) or normalize_date(title)
            # Pinned ("중요") + regular list repeat the exact same title; hash normalized title+date
            norm_key = f"{re.sub(r'\\s+', '', title).lower()}|{published_at or ''}"
            source_id = hashlib.sha1(norm_key.encode("utf-8")).hexdigest()[:16]
            if source_id in seen_ids:
                continue
            seen_ids.add(source_id)

            items.append(
                NoticeItem(
                    source="field:notice",
                    source_id=source_id,
                    category="현장실습",
                    title=mask_pii_text(title),
                    summary_lines=list(self.LOGIN_GUIDE),
                    url=self.HOME_URL,
                    published_at=published_at,
                )
            )
            if len(items) >= limit:
                break
        return dedupe_notices(items)


class ECampusAdapter(NoticeAdapter):
    """건국대학교 eCampus 공지사항 (AJAX 목록 + 상세 페이지 3줄 요약)."""

    name = "ecampus"
    LIST_URL = "https://ecampus.konkuk.ac.kr/ilos/community/notice_list.acl"

    def _fetch_detail_summary(self, detail_url: str, title: str) -> list[str]:
        try:
            body_html = http_fetch(detail_url, timeout=10)
            doc = lxml_html.fromstring(body_html)
            nodes = doc.xpath('//div[contains(@class,"textviewer")] | //td[contains(@class,"textviewer")]')
            if nodes:
                inner = lxml_html.tostring(nodes[0], encoding="unicode")
                lines = extract_summary_lines(inner, title=title, is_html=True, max_lines=3)
                if lines:
                    return lines
        except Exception:
            pass
        return ["eCampus 공지 원문에서 세부 일정과 참여 경로를 확인하세요."]

    def collect(self, *, limit: int = 10, fetch_detail: bool = True) -> list[NoticeItem]:
        form_data = f"start=1&display={max(limit * 2, 20)}&SCH_VALUE=&encoding=utf-8".encode("utf-8")
        page = http_fetch(
            self.LIST_URL,
            method="POST",
            data=form_data,
            headers={
                "Content-Type": "application/x-www-form-urlencoded",
                "X-Requested-With": "XMLHttpRequest",
            },
            timeout=12,
        )
        doc = lxml_html.fromstring(page, base_url=self.LIST_URL)
        items: list[NoticeItem] = []
        seen_ids: set[str] = set()

        for row in doc.xpath('//tr[.//a[contains(@href,"notice_view_form.acl")]]'):
            cells = row.xpath("./td")
            if len(cells) < 5:
                continue
            # Exclude professor-only notices for student-facing app
            if _clean_text(cells[1]) == "교수자":
                continue
            a = row.xpath('.//a[contains(@href,"notice_view_form.acl")]')[0]
            title = _clean_text(a)
            href = a.get("href", "")
            if not title or not href:
                continue

            full_url = urljoin(self.LIST_URL, href).split("&SCH_KEY")[0]
            qs = parse_qs(urlsplit(full_url).query)
            artl_num = (qs.get("ARTL_NUM") or [""])[0].strip()
            source_id = artl_num or hashlib.sha1(full_url.encode("utf-8")).hexdigest()[:14]
            if source_id in seen_ids:
                continue
            seen_ids.add(source_id)

            published_at = normalize_date(_clean_text(cells[-2]))
            summary = (
                self._fetch_detail_summary(full_url, title)
                if fetch_detail
                else ["eCampus 공지 원문에서 세부 일정과 참여 경로를 확인하세요."]
            )
            items.append(
                NoticeItem(
                    source="ecampus:notice",
                    source_id=source_id,
                    category="eCampus",
                    title=title,
                    summary_lines=summary,
                    url=full_url,
                    published_at=published_at,
                )
            )
            if len(items) >= limit:
                break
        return dedupe_notices(items)


ADAPTER_REGISTRY: dict[str, type[NoticeAdapter]] = {
    "k2web": K2WebAdapter,
    "library": LibraryPyxisAdapter,
    "field": FieldSystemAdapter,
    "ecampus": ECampusAdapter,
}
