"""Build a static KU notification feed. Run from any working directory."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
from itertools import zip_longest
import json
import os
from pathlib import Path
import re
import tempfile
from http.client import HTTPException

from lxml.etree import LxmlError

import contest_bot
import dept_notifier
import recruit_notifier
import school_notifier
import subsidy_notifier
from common import KST, allowed, criteria, get_html, page_body, text
from recommendations import ai_summary, annotate, eligible

DATA = Path(__file__).resolve().parents[2] / "data"
PRIVATE = Path(__file__).resolve().parent / ".cache"
INPUT_ERRORS = (OSError, HTTPException, ValueError, TypeError, KeyError, IndexError, AttributeError, LxmlError)


def read(path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write(path, feed):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(feed, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    tmp = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as f:
            tmp = Path(f.name)
            f.write(content + "\n")
        os.replace(tmp, path)
    finally:
        if tmp:
            tmp.unlink(missing_ok=True)


def fetch(source):
    doc = get_html(source.url)
    rows = source.parser(doc, source)
    if not rows and not re.search(r"총\s*0\s*개의\s*게시물|등록된 게시물이 없습니다", text(doc)):
        raise ValueError("공개 게시물 없음")
    return rows[:source.limit]


def fetch_detail(item):
    return page_body(get_html(item["url"]))


def groups(sources, cache, errors):
    """Keep a failed source's last successful slice but replace a successful one."""
    batches = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        tasks = {pool.submit(fetch, src): src for src in sources}
        for job in as_completed(tasks):
            src = tasks[job]
            try:
                batches[src.url] = job.result()
            except INPUT_ERRORS as exc:
                errors.append({"source": src.name, "reason": type(exc).__name__})
                batches[src.url] = [dict(i, stale=True) for i in cache.values() if i.get("boardUrl") == src.url]
    return batches


def build(sources, prev, profile, *, key="", limit=12, detail_limit=2):
    cache = {r["id"]: r for r in prev.get("items", []) if r.get("id") and allowed(r.get("url", ""))}
    errors = []
    batches = groups(sources, cache, errors)
    updated = datetime.now(KST)
    today = updated.date().isoformat()
    earliest = (updated.date() - timedelta(days=180)).isoformat()
    items, need_detail = {}, {}
    candidates = {}
    for src in sources:
        for pos, item in enumerate(batches[src.url]):
            uid = item["id"]
            if uid in items or item.get("deadline", today) < today:
                continue
            if not item.get("deadline") and item.get("publishedAt", today) < earliest:
                continue
            item["boardUrl"] = src.url
            old = cache.get(uid, {})
            same = old.get("title") == item["title"] and (
                not item.get("deadline") or old.get("deadline") == item.get("deadline"))
            if same:
                for field in ("deadline", "ageMin", "ageMax", "ageType", "ageAsOf", "ageException"):
                    if field in old:
                        item.setdefault(field, old[field])
            items[uid] = item
            if item.get("stale"):
                continue
            if same and old.get("summaryMode") == "openai" and not profile.get("age") and not profile.get("department"):
                item.update({k: old[k] for k in ("summary", "tags", "score", "summaryMode")})
                continue
            if key and eligible(item, profile):
                candidates.setdefault(item["type"], []).append(uid)
            # Don't fetch every article from every college on a campus-wide run.
            if (item["type"] == "policy"
                    or (item["type"] == "contest" and "eCampus" in src.name)
                    or (pos < detail_limit and (item["type"] in {"contest", "recruit"}
                                               or item["type"] == "department" and profile.get("department")))):
                need_detail[uid] = item

    # Spread a bounded API budget across categories, not just the first board.
    ai_queue = [uid for group in zip_longest(*candidates.values()) for uid in group if uid][:limit]
    need_detail.update({uid: items[uid] for uid in ai_queue})
    bodies = {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        tasks = {pool.submit(fetch_detail, item): uid for uid, item in need_detail.items()}
        for job in as_completed(tasks):
            uid = tasks[job]
            try:
                body = job.result()
                bodies[uid] = body
                for k, v in criteria(body).items():
                    items[uid].setdefault(k, v)
            except INPUT_ERRORS as exc:
                errors.append({"source": items[uid]["source"], "id": uid, "reason": type(exc).__name__})

    rows = []
    ai_failed = False
    for uid, item in items.items():
        if not eligible(item, profile) or item.get("deadline", today) < today:
            continue
        if not item.get("summaryMode"):
            annotate(item, profile, bodies.get(uid, ""))
            if uid in ai_queue and not ai_failed:
                try:
                    ai_summary(item, bodies.get(uid, ""), profile, key)
                except INPUT_ERRORS as exc:
                    # Invalid keys, rate limits and malformed output do not break public notices.
                    errors.append({"source": "OpenAI", "reason": type(exc).__name__})
                    ai_failed = True
        rows.append(item)
    rows.sort(key=lambda r: (r.get("score", 0), r.get("publishedAt", "")), reverse=True)
    return {"updatedAt": updated.isoformat(timespec="seconds"), "items": rows,
            "errors": sorted(errors, key=lambda e: e["source"])}


def main():
    parser = argparse.ArgumentParser(description="건국대 맞춤 알림 JSON 생성")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--all-departments", action="store_true", help="모든 학과의 공지 수집")
    group.add_argument("--department", help="설정된 학과명(예: 사회환경공학부)")
    parser.add_argument("--age", type=int, help="1~120")
    parser.add_argument("--age-type", choices=["full", "year"], default="full", help="만 나이 또는 연나이")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--no-ai", action="store_true", help="API를 호출하지 않음")
    parser.add_argument("--ai-limit", type=int, default=12, help="실행당 OpenAI 최대 요청 횟수")
    parser.add_argument("--details", type=int, default=2, help="공모전·모집·선택 학과의 상세 조회 건수")
    args = parser.parse_args()
    if args.age is not None and not 1 <= args.age <= 120:
        parser.error("나이는 1~120 사이의 정수여야 합니다.")
    if min(args.details, args.ai_limit) < 0:
        parser.error("요청 횟수는 음수가 될 수 없습니다.")
    majors = read(DATA / "majors.json", {})
    boards = read(DATA / "dept_urls.json", {})
    if args.department and args.department not in boards:
        parser.error("학과명을 data/dept_urls.json과 대조하세요.")
    if args.all_departments and not boards:
        parser.error("학과 공지 게시판 목록이 없습니다.")
    private = args.age is not None or bool(args.department)
    output = args.output or (PRIVATE / "feed.json" if private else DATA / "feed.json")
    profile = {"department": args.department, "age": args.age,
               "ageType": args.age_type, "keywords": majors.get(args.department, {}).get("keywords", [])}
    sources = [*contest_bot.sources(), *recruit_notifier.sources(), *subsidy_notifier.sources(),
               *school_notifier.sources()]
    if args.all_departments or args.department:
        sources.extend(dept_notifier.sources(boards, args.department))
    prev = read(output, {"items": []})
    key = "" if args.no_ai else os.getenv("OPENAI_API_KEY", "").strip()
    result = build(sources, prev, profile, key=key, limit=args.ai_limit, detail_limit=args.details)
    if not any(not i.get("stale") for i in result["items"]):
        raise SystemExit("새로 수집된 게시물이 없어 기존 파일을 보존했습니다.")
    write(output, result)
    print(f"{len(result['items'])}건 · 수집/요약 오류 {len(result['errors'])}건 · {output}")
    for error in result["errors"]:
        print(f"  {error['source']} ({error['reason']})")


if __name__ == "__main__":
    main()
