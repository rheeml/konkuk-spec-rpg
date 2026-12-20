"""Network-free tests for feed integrity, age ambiguity and model failure."""
from datetime import date
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
import json

from lxml.html import fromstring

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import common
import dept_notifier
import main_bot
from recommendations import age_window, ai_summary, eligible


class FeedTests(unittest.TestCase):
    def test_declared_age_and_calendar_boundary(self):
        p = common.criteria("접수기간: 2026. 12. 1.(화) 14:00 ~ 2027.1.3. 10:00, 만 19~39세")
        self.assertEqual(p["deadline"], "2027-01-03")
        today, reference = date(2026,12,20), date(2027,1,1)
        self.assertEqual(age_window(40, "year", "full", today, today), (39,40))
        self.assertEqual(age_window(17, "full", "full", today, reference), (17,18))
        self.assertEqual(age_window(18, "full", "full", today, reference), (18,19))
        self.assertFalse(eligible(p, {"age": 41, "ageType": "year"}))
        self.assertNotIn("ageMin", common.criteria("서울 청년을 모집합니다"))
        self.assertNotIn("ageMin", common.criteria("1부 만 19~25세, 2부 만 26~30세"))
        self.assertNotIn("deadline", common.criteria("행사는 2026.12.03 ~ 2026.12.09"))

    def test_shared_department_board(self):
        info = {"url":"https://www.konkuk.ac.kr/kbs/10489/subview.do", "scope":"college", "label":"경영대학"}
        srcs = list(dept_notifier.sources({"경영학과":info, "기술경영학과":info}))
        self.assertEqual(len(srcs), 1)
        markup = """<table><tr><td class="td-subject"><a href="/bbs/kbs/437/1215149/artclView.do">
        <strong>공지 제목</strong></a></td><td class="td-date">2026.12.18</td></tr>
        <tr><td class="td-subject"><a href="javascript:alert('x')">문제 링크</a></td></tr></table>"""
        rows = srcs[0].parser(fromstring(markup),srcs[0])
        self.assertEqual(len(rows), 1)
        self.assertTrue(eligible(rows[0],{"department":"기술경영학과"}))
        self.assertFalse(eligible(rows[0],{"department":"수학과"}))

    def test_board_failure_does_not_remove_prior_items(self):
        ok = common.Source("정상", "https://www.konkuk.ac.kr/konkuk/2238/subview.do", common.parse_board)
        bad = common.Source("실패", "https://www.konkuk.ac.kr/konkuk/2239/subview.do", common.parse_board)
        cached = common.entry("school","기존 공지",bad.url,"/old",bad.name,boardUrl=bad.url)
        new = common.entry("school","새 공지",ok.url,"/new",ok.name)
        def fake(s):
            if s == bad:
                raise ValueError("실패")
            return [new]
        with patch.object(main_bot, "fetch", fake):
            result = main_bot.build([ok,bad],{"items":[cached]},{})
        self.assertEqual({item["title"] for item in result["items"]},{"기존 공지","새 공지"})
        self.assertEqual([r["source"] for r in result["errors"]],["실패"])
        self.assertTrue(next(i for i in result["items"] if i["title"]=="기존 공지")["stale"])

    def test_model_cannot_rewrite_facts(self):
        item = {"title":"장학생 공고","deadline":"2027-01-07","url":"https://www.konkuk.ac.kr/"}
        def fake(model_result):
            return json.dumps({"choices":[{"message":{"content":json.dumps(model_result)}}]}).encode()
        with patch("recommendations.build_opener") as api:
            r = api.return_value.open.return_value.__enter__.return_value
            r.read.return_value = fake({"score":87,"summary":["주제","지원자","기한"],"tags":["장학"],
                                         "url":"https://example.org","deadline":"2050-01-01"})
            ai_summary(item,"",{},"dummy")
            self.assertEqual((item["deadline"],item["url"]),("2027-01-07","https://www.konkuk.ac.kr/"))
            self.assertEqual(item["score"],87)
            r.read.return_value = fake({"score":500,"summary":["불완전"],"tags":[]})
            with self.assertRaises(ValueError):
                ai_summary(item,"",{},"dummy")
            self.assertEqual(item["score"],87)


if __name__ == "__main__":
    unittest.main()
