"""Normalized notice model, 3-line summary extractor, and PII sanitizer."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
import html as html_lib
import re
from typing import Iterable

from lxml import html as lxml_html

KST = timezone(timedelta(hours=9))

PHONE_RE = re.compile(
    r"(?:02|010|043|031|070|15\d\d|16\d\d)[-\s.)]*\d{3,4}[-\s.]*\d{4}|(?:450|2049|840)[-\s.]\d{4}"
)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
STUDENT_ID_RE = re.compile(r"\b20[12]\d{5,7}\b")
DATE_RE = re.compile(r"(?<!\d)(20\d\d)\s*[.년/-]\s*(\d{1,2})\s*[.월/-]\s*(\d{1,2})(?!\d)")

GREETING_OR_NOISE_RE = re.compile(
    r"^(?:"
    r"안녕하십니까|안녕하세요|반갑습니다|감사합니다|고맙습니다|수고하십시오|"
    r"건국대학교\s+\S+입니다|"
    r"문의\s*[:：]|문의처\s*[:：]|담당자\s*[:：]|연락처\s*[:：]|"
    r"붙임\s*[:：]?|첨부\s*[:：]?|첨부파일|"
    r"아래와\s*같이\s*안내|다음과\s*같이\s*안내|자세한\s*내용은\s*첨부|"
    r"[-=_~*·•━─═□■◆◇★☆※\s]{3,}$"
    r")",
    re.IGNORECASE,
)

SEPARATOR_ONLY_RE = re.compile(r"^[\s\-=_~*·•━─═|/\\.,:;!?()\[\]{}<>※★☆◆◇■□○●▲△▶▷☞]+$")


def now_kst_iso() -> str:
    return datetime.now(KST).isoformat(timespec="seconds")


def mask_pii_text(value: str) -> str:
    if not value:
        return ""
    s = PHONE_RE.sub("***", value)
    s = EMAIL_RE.sub("***@***", s)
    s = STUDENT_ID_RE.sub("***", s)
    return s


def normalize_date(raw: str | None) -> str | None:
    if not raw:
        return None
    s = raw.strip()
    m = DATE_RE.search(s)
    if m:
        y, mo, d = map(int, m.groups())
        try:
            return datetime(y, mo, d).strftime("%Y-%m-%d")
        except ValueError:
            pass
    today = datetime.now(KST).date()
    if "오늘" in s or re.fullmatch(r"\d{1,2}:\d{2}(?:\s*[AP]M)?", s, re.IGNORECASE):
        return today.isoformat()
    if "어제" in s:
        return (today - timedelta(days=1)).isoformat()
    m_ago = re.search(r"(\d+)\s*일\s*전", s)
    if m_ago:
        return (today - timedelta(days=int(m_ago.group(1)))).isoformat()
    m_md = re.search(r"(?<!\d)(\d{1,2})\.(\d{1,2})(?!\d)", s)
    if m_md:
        mo, d = int(m_md.group(1)), int(m_md.group(2))
        try:
            cand = datetime(today.year, mo, d).date()
            if cand > today:
                cand = datetime(today.year - 1, mo, d).date()
            return cand.isoformat()
        except ValueError:
            pass
    return None


def _html_to_lines(raw_html: str) -> list[str]:
    if not raw_html:
        return []
    # Preserve line breaks from block tags / <br> before parsing text
    prepared = re.sub(r"(?i)<br\s*/?>", "\n", raw_html)
    prepared = re.sub(r"(?i)</(?:p|div|li|tr|h[1-6]|dt|dd|blockquote)>", "\n", prepared)
    try:
        doc = lxml_html.fromstring(f"<div>{prepared}</div>")
        for bad in doc.xpath(".//script|.//style|.//noscript|.//iframe|.//img"):
            bad.drop_tree()
        text = doc.text_content()
    except Exception:
        text = re.sub(r"<[^>]+>", "\n", prepared)
    text = html_lib.unescape(text)
    return [re.sub(r"[ \t\xa0]+", " ", line).strip() for line in text.splitlines()]


def extract_summary_lines(
    raw_content: str | None,
    *,
    title: str = "",
    is_html: bool = True,
    max_lines: int = 3,
    max_chars: int = 110,
) -> list[str]:
    """Extract up to 3 clean, PII-masked core summary lines from a notice body."""
    if not raw_content:
        return []
    lines = _html_to_lines(raw_content) if is_html else [
        re.sub(r"[ \t\xa0]+", " ", ln).strip() for ln in raw_content.splitlines()
    ]
    norm_title = re.sub(r"\s+", "", title).lower()
    result: list[str] = []
    seen: set[str] = set()

    for line in lines:
        if not line or len(line) < 6:
            continue
        if SEPARATOR_ONLY_RE.match(line):
            continue
        cleaned = mask_pii_text(line).strip()
        if not cleaned or len(cleaned) < 6:
            continue
        if GREETING_OR_NOISE_RE.search(cleaned):
            continue
        # Skip boilerplate ending lines
        if re.search(r"(?:감사합니다|부탁드립니다|바랍니다)\s*[.!]?$", cleaned) and len(cleaned) < 28:
            continue
        # Skip exact duplicate of title
        norm_line = re.sub(r"\s+", "", cleaned).lower()
        if norm_title and (norm_line == norm_title or norm_line in norm_title):
            continue
        if norm_line in seen:
            continue
        seen.add(norm_line)
        if len(cleaned) > max_chars:
            cleaned = cleaned[: max_chars - 1].rstrip() + "…"
        result.append(cleaned)
        if len(result) >= max_lines:
            break

    return result


@dataclass
class NoticeItem:
    source: str
    source_id: str
    category: str
    title: str
    summary_lines: list[str] = field(default_factory=list)
    url: str = ""
    published_at: str | None = None
    created_at: str = field(default_factory=now_kst_iso)

    def to_dict(self) -> dict:
        return {
            "source": self.source,
            "source_id": self.source_id,
            "category": self.category,
            "title": mask_pii_text(self.title).strip(),
            "summary_lines": [mask_pii_text(s).strip() for s in self.summary_lines if s and s.strip()][:3],
            "url": self.url,
            "published_at": self.published_at,
            "created_at": self.created_at,
        }


def dedupe_notices(items: Iterable[NoticeItem]) -> list[NoticeItem]:
    """Deduplicate by (source, source_id), preserving first-seen order (pinned + regular safe)."""
    seen: set[tuple[str, str]] = set()
    unique: list[NoticeItem] = []
    for item in items:
        key = (item.source, item.source_id)
        if not item.source or not item.source_id or not item.title or key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique
