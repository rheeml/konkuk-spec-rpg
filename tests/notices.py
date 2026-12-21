"""End-to-end verification for modular Konkuk notices: model, dedupe, SQLite, /api/notices, and UI."""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from auto.notices.models import NoticeItem, dedupe_notices, extract_summary_lines
from auto.notices.store import query_sqlite, upsert_sqlite


def test_summary_and_dedupe():
    raw_html = """
    <p>안녕하십니까. 건국대학교 학사팀입니다.</p>
    <p>====================</p>
    <p>1. 신청 기간: 2027. 1. 15.(금) ~ 1. 22.(금)</p>
    <p>2. 대상: 서울캠퍼스 재학생 및 휴학생 전원</p>
    <p>3. 제출 방법: KUIS 포털에서 온라인 신청 (학번 202312345 예시)</p>
    <p>문의: 02-450-1234 / test@konkuk.ac.kr</p>
    <p>감사합니다.</p>
    """
    lines = extract_summary_lines(raw_html, title="휴학 및 복학 신청 안내", is_html=True, max_lines=3)
    assert len(lines) == 3, lines
    assert not any("안녕하십니까" in l or "감사합니다" in l or "문의:" in l for l in lines), lines
    assert "***" in lines[2] and "202312345" not in lines[2], lines

    # Dedupe pinned + regular duplicate by (source, source_id)
    a = NoticeItem(source="field:notice", source_id="dup1", category="현장실습", title="중요 공지", summary_lines=["요약 1"], url="https://field.konkuk.ac.kr/", published_at="2026-12-20")
    b = NoticeItem(source="field:notice", source_id="dup1", category="현장실습", title="중요 공지", summary_lines=["요약 1"], url="https://field.konkuk.ac.kr/", published_at="2026-12-20")
    assert len(dedupe_notices([a, b])) == 1

    with tempfile.TemporaryDirectory() as tmp:
        db = Path(tmp) / "test.db"
        upsert_sqlite([a, b], db_path=db)
        upsert_sqlite([a], db_path=db)
        res = query_sqlite(db_path=db, category="현장실습", q="중요", page=1, limit=5)
        assert res["total"] == 1 and len(res["items"]) == 1, res


def test_api_and_ui():
    from playwright.sync_api import sync_playwright

    proc = subprocess.Popen(
        [sys.executable, str(ROOT / "auto" / "server.py"), "--port", "0"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        cwd=str(ROOT),
    )
    try:
        base_url = proc.stdout.readline().strip().rstrip("/")
        assert base_url.startswith("http://127.0.0.1:"), f"Unexpected server output: {base_url}"

        # 1) Test GET /api/notices
        with urlopen(f"{base_url}/api/notices?page=1&limit=10", timeout=8) as r:
            assert r.status == 200
            data = json.loads(r.read().decode("utf-8"))
        assert data["total"] >= 20, data["total"]
        cat_names = {c["name"] for c in data["categories"]}
        for expected in ("학사", "장학", "취창업", "도서관", "현장실습", "eCampus"):
            assert expected in cat_names, f"Missing category {expected} in {cat_names}"

        # Category filter
        qs = urlencode({"category": "도서관", "page": "1", "limit": "5"})
        with urlopen(f"{base_url}/api/notices?{qs}", timeout=8) as r:
            lib = json.loads(r.read().decode("utf-8"))
        assert lib["total"] >= 1 and all(i["category"] == "도서관" for i in lib["items"]), lib

        # Keyword search
        qs2 = urlencode({"q": "현장실습", "page": "1", "limit": "5"})
        with urlopen(f"{base_url}/api/notices?{qs2}", timeout=8) as r:
            searched = json.loads(r.read().decode("utf-8"))
        assert searched["total"] >= 1, searched

        # 2) Test Frontend UI & Widget via Playwright
        shot_dir = Path(os.getenv("NOTICE_SHOT_DIR", "")) if os.getenv("NOTICE_SHOT_DIR") else None
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=os.getenv("CHROMIUM_PATH") or None,
                args=["--use-gl=angle", "--use-angle=swiftshader", "--disable-dev-shm-usage"],
            )
            page = browser.new_page(viewport={"width": 390, "height": 844}, locale="ko-KR")
            page.set_default_timeout(12000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.route("**/*", lambda r: r.abort() if r.request.url.startswith("https://") else r.continue_())
            page.goto(f"{base_url}/index.html", wait_until="domcontentloaded")
            if page.is_visible("#authDialog"):
                page.click(".auth-guest-btn")
            if page.is_visible("#profileDialog"):
                page.click("#dismissProfile")

            # Home widget visible on #viewGrad
            page.wait_for_selector("#homeNoticeWidget .notice-widget-row")
            assert page.locator("#homeNoticeWidget .notice-widget-row").count() == 3

            # Open Unified Notices page via widget button
            page.click('#homeNoticeWidget [data-open="viewNotices"]')
            page.wait_for_selector("#viewNotices.active .uniNoticeItem")
            assert page.locator("#uniNoticeList .uniNoticeItem").count() >= 5
            assert page.locator("#uniNoticeList .notice-summary-list li").count() >= 3

            if shot_dir:
                shot_dir.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(shot_dir / "unified_notices.png"))

            # Filter by category (도서관)
            page.click('[data-uni-cat="도서관"]')
            page.wait_for_function("() => document.getElementById('uniNoticeCount').textContent.startsWith('도서관')")
            assert page.locator("#uniNoticeList .uniNoticeItem").count() >= 1

            # Filter by 현장실습 (login-required guide check)
            page.click('[data-uni-cat="현장실습"]')
            page.wait_for_function("() => document.getElementById('uniNoticeCount').textContent.startsWith('현장실습')")
            assert "통합로그인" in page.inner_text("#uniNoticeList")

            # Add notice to quest
            page.click("#uniNoticeList [data-uni-quest]")
            assert "✓ 퀘스트 추가됨" in page.inner_text("#uniNoticeList")

            # Zero horizontal overflow at 320px and 390px
            for w in (320, 390):
                page.set_viewport_size({"width": w, "height": 844})
                overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
                assert overflow <= 1, (w, overflow)

            assert not errors, errors
            browser.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    test_summary_and_dedupe()
    test_api_and_ui()
    print("notices collector model/dedupe, /api/notices, widget & unified UI: PASS")
