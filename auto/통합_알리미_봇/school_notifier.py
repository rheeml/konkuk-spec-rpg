"""KU central bulletin channels and eCampus announcements."""
import re

from common import Source, entry, parse_board, relative_date, text

BOARDS = {
    2238: "학사", 2239: "장학", 2240: "취창업", 2241: "국제", 2242: "학생",
    2244: "일반", 19329: "산학", 19564: "채용", 2246: "에너지 절약",
}


def parse_ecampus(doc, source):
    items = []
    for row in doc.xpath('//tr[.//a[contains(@href,"notice_view_form.acl")]]'):
        a = row.xpath('.//a[contains(@href,"notice_view_form.acl")]')[0]
        title = text(a)
        cells = row.xpath("./td")
        if not title or len(cells) < 5 or text(cells[1]) == "교수자":
            continue
        kind = "contest" if re.search("공모전|경진대회|해커톤", title) else "school"
        item = entry(kind, title, source.url, a.get("href").split("&SCH_KEY")[0],
                     source.name, publishedAt=relative_date(text(cells[-2])))
        if item:
            items.append(item)
    return sorted(items, key=lambda v: v.get("publishedAt", ""), reverse=True)


def sources():
    yield Source("건국대 eCampus", "https://ecampus.konkuk.ac.kr/ilos/community/notice_list.acl",
                 parse_ecampus, 20)
    for number, topic in BOARDS.items():
        yield Source("건국대 " + topic, f"https://www.konkuk.ac.kr/konkuk/{number}/subview.do",
                     parse_board, 8)
