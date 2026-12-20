"""Department-specific boards. Shared channels are requested just once."""
from collections import defaultdict
from functools import partial
from urllib.parse import urlsplit

from common import Source, entry, iso, parse_board, text


def parse_dept(doc, source, *, departments, scope):
    if urlsplit(source.url).hostname != "www.xr.ac.kr":
        return parse_board(doc, source, departments=departments, scope=scope)
    items = []
    for row in doc.xpath('//li[contains(@class,"tbody")]'):
        a = row.xpath('.//a[contains(@href,"/notice/view/")]')
        if not a:
            continue
        when = row.xpath('.//time/@datetime')
        item = entry("department", text(a[0]), source.url, a[0].get("href").split("?")[0],
                     source.name, departments=departments, scope=scope,
                     publishedAt=iso(when[0]) if when else None)
        if item:
            items.append(item)
    return sorted(items, key=lambda i: i.get("publishedAt", ""), reverse=True)


def sources(boards, selected=None):
    groups = defaultdict(list)
    for name, board in boards.items():
        # School-wide links are still visible via their school source. Never label
        # those general posts as official departmental announcements.
        if board.get("scope") != "university" and board.get("url"):
            groups[board["url"]].append(name)
    for url, names in groups.items():
        if selected and selected not in names:
            continue
        cfg = boards[names[0]]
        parser = partial(parse_dept, departments=names, scope=cfg["scope"])
        yield Source(cfg["label"], url, parser, 5)
