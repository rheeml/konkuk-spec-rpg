"""Shared, public HTML input and normalized feed entries."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import hashlib
import re
from typing import Callable
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from lxml import html

KST = timezone(timedelta(hours=9))
DATE = r"(?<!\d)(20\d\d)\s*[.년/-]\s*(\d{1,2})\s*[.월/-]\s*(\d{1,2})(?!\d)"
ALLOWED = ("konkuk.ac.kr", "linkareer.com", "youth.seoul.go.kr", "www.xr.ac.kr")


def allowed(url):
    u = urlsplit(url)
    h = u.hostname or ""
    return (u.scheme == "https" and u.username is None and u.port in (None, 443)
            and any(h == domain or h.endswith("." + domain) for domain in ALLOWED))


class PublicRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not allowed(newurl):
            raise ValueError("외부 도메인 이동")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def get_html(url):
    if not allowed(url):
        raise ValueError("허용되지 않은 출처")
    req = Request(url, headers={"User-Agent": "KU-StudentFeed/1.0"})
    with build_opener(PublicRedirect()).open(req, timeout=12) as response:
        raw = response.read(3_000_001)
        enc = response.headers.get_content_charset() or "utf-8"
    if len(raw) > 3_000_000:
        raise ValueError("본문 크기 초과")
    try:
        page = raw.decode(enc)
    except (LookupError, UnicodeDecodeError):
        page = raw.decode("cp949", "replace")
    if "웹 공격 차단 페이지" in page or "웹 방화벽에 의해 차단" in page:
        raise ValueError("학교 방화벽 차단")
    return html.fromstring(page, base_url=url)


def norm(value):
    return " ".join(value.split())


def text(node):
    return norm(" ".join(node.itertext()))


def iso(value):
    match = re.search(DATE, value)
    if match:
        try:
            return date(*map(int, match.groups())).isoformat()
        except ValueError:
            pass
    return None


_AGE_UNIT = r"(?<![가-힣0-9])(?P<unit>만|연)\s*(?:나이\s*[:：]?\s*)?"
_AGE = re.compile(
    _AGE_UNIT + r"(?P<a>[1-9]\d?)\s*(?:세|살)?\s*(?P<op>이상|초과|이하|미만)?"
    r"(?:\s*(?:[~∼〜～–—-]|부터|에서|(?<=이상)|(?<=이하)|(?<=초과)|(?<=미만))"
    r"\s*(?:[,·]|및|이고|이며)?\s*(?P<unit_b>만|연)?\s*(?:나이\s*)?"
    r"(?P<b>[1-9]\d?)\s*(?:세|살)\s*(?P<op_b>이하|미만|이상|초과|까지)?)?"
)


def age_criteria(body):
    """Only use explicitly labelled age limits. Skip mixed or ambiguous ranges."""
    bands = set()
    for m in _AGE.finditer(body):
        if m["unit_b"] and m["unit_b"] != m["unit"]:
            return {}
        if not (m["b"] or m["op"]) or not re.search(r"세|살", m[0]):
            continue
        # Awards, preferential treatment and disqualifications are not eligibility.
        context = re.split(r"[●■○◇□\n]", body[max(m.start()-150, 0):m.start()])[-1]
        if (re.search(r"(?:신청|지원|선발)\s*제외\s*대상|지원\s*불가|(?:가점|우대)\s*(?:대상|사항)", context)
                or re.search(r"^\s*(?:인\s*경우\s*)?(?:제외|우대|가점|가산점|자녀)", body[m.end():])):
            continue
        unit = "year" if m["unit"] == "연" else "full"
        lo = hi = None
        limits = [(int(m["a"]), m["op"] or "이상")]
        if m["b"]:
            limits.append((int(m["b"]), m["op_b"] or "이하"))
        for num, op in limits:
            if op in ("이상", "초과"):
                if lo is not None:
                    return {}
                lo = num + int(op == "초과")
            else:
                if hi is not None:
                    return {}
                hi = num - int(op == "미만")
        if lo is not None and hi is not None and lo > hi:
            return {}
        bands.add((unit, lo, hi))
    if len(bands) != 1:
        return {}
    unit, lo, hi = bands.pop()
    info = {"ageType": unit}
    if lo is not None:
        info["ageMin"] = lo
    if hi is not None:
        info["ageMax"] = hi
    ref = re.search(DATE + r"\.?\s*(?:일\s*)?기준\s*(?:만|연)\s*(?:나이\s*)?\d", body)
    if ref and iso(ref.group()):
        info["ageAsOf"] = iso(ref.group())
    else:
        # Restrict abbreviated dates to explicit work-start or eligibility labels.
        day = re.search(r"(?:근무\s*시작\s*(?:예정)?일|임용\s*(?:예정)?일|연령\s*기준일)"
                        r"\s*[:(（]?\s*((?:20)?\d\d[./-]\d{1,2}[./-]\d{1,2})\.?\s*[)）]?"
                        r"\s*(?:에|기준)\s*(?:만|연)\s*\d", body)
        if day:
            raw = day[1]
            when = iso(raw if re.match(r"\d{4}", raw) else "20" + raw)
            if when:
                info["ageAsOf"] = when
    if re.search(r"연령.{0,12}연장|제대군인|군복무", body):
        info["ageException"] = True
    return info


def criteria(body):
    """Do not infer age limits from labels such as 청년 or infer deadlines from D-day."""
    out = {}
    # Only recognize dates explicitly tied to an application interval.
    for m in re.finditer(r"(?:접수|모집|신청|지원)\s*기간\s*[:：]?\s*.{0,30}?[~∼〜～]\s*"
                         + DATE, body):
        until = iso(m.group()[m.start(1) - m.start():])
        if until:
            out["deadline"] = until
            break
    out.update(age_criteria(body))
    return out


@dataclass(frozen=True)
class Source:
    name: str
    url: str
    parser: Callable
    limit: int = 10


def entry(kind, title, base, href, source, **values):
    url = urljoin(base, href)
    if not allowed(url) or not title.strip():
        return None
    uid = hashlib.sha256(url.encode()).hexdigest()[:18]
    return {"id": uid, "type": kind, "title": norm(title)[:200], "url": url, "source": source,
            **{k: v for k, v in values.items() if v is not None and v != ""}}


def page_body(doc):
    fields = doc.xpath('//*[@class="view-con" or @class="activity-detail-content" or '
                       'contains(@class,"artl_content_form") or @class="view-cont"]')
    if not fields:
        return ""
    field = fields[0]
    if field.get("class") == "activity-detail-content":
        # Avoid job-seeker age statistics, other people's CVs and related posts.
        content = field.xpath('.//section[h2[normalize-space(.)="상세내용"]]'
                              '/div[contains(@class,"responsive-element")]')
        if not content:
            return ""
        field = content[0]
    body = norm(" ".join(field.xpath(".//text()[not(ancestor::script or ancestor::style)]")))
    # Remove addresses and phone numbers before the optional OpenAI request.
    body = re.sub(r"[\w.+-]+@[\w.-]+|0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}", "", body)
    return body[:12000]


def parse_board(doc, source, *, departments=None, scope=None):
    seen = {}
    for row in doc.xpath('//tr[.//td[contains(@class,"td-subject")]]'):
        links = row.xpath('.//td[contains(@class,"td-subject")]//a[@href]')
        if not links:
            continue
        a = next((link for link in links if link.xpath(".//strong")), links[0])
        href = a.get("href")
        # KU's combined boards post to this official route. Never run page scripts.
        combined = re.fullmatch(r"javascript:jf_combBbs_view\('([\w-]+)','(\d+)','(\d+)','(\d+)'\);?", href)
        if combined:
            href = "/combBbs/" + "/".join(combined.groups()) + "/view.do"
        elif "artclView.do" not in href:
            continue
        t = a.xpath(".//strong")
        title = text(t[0] if t else a)
        when = row.xpath('.//td[contains(@class,"td-date")]')
        item = entry("department" if departments else "school", title, source.url, href,
                     source.name, publishedAt=iso(text(when[0])) if when else None,
                     departments=departments, scope=scope, **criteria(title))
        if item:
            seen[item["id"]] = item
    return sorted(seen.values(), key=lambda v: v.get("publishedAt", ""), reverse=True)


def relative_date(string):
    if iso(string):
        return iso(string)
    today = datetime.now(KST).date()
    m = re.match(r"(\d+)일 전", string)
    if m:
        return (today - timedelta(days=int(m[1]))).isoformat()
    m = re.match(r"(\d{1,2})\.(\d{1,2})(?!\d)", string)
    if m:
        result = iso(f"{today.year}.{m.group()}")
        if result and result > today.isoformat():
            result = iso(f"{today.year - 1}.{m.group()}")
        return result
    return None
