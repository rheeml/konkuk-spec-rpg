"""Read the Seoul Youth Portal's current policy announcements."""
from common import Source, entry, text, iso


def parse_policy(doc, source):
    items = []
    for link in doc.xpath('//div[@class="notice-item"]/a[contains(@href,"/bbs/view.do")]'):
        title = link.xpath(".//strong")
        if not title or "선정결과" in text(title[0]):
            continue
        item = entry("policy", text(title[0]), source.url, link.get("href"), source.name,
                     publishedAt=iso(text(link)), tags=["서울", "청년정책"])
        if item:
            items.append(item)
    # Prefer the original notice to a syndicated copy of the same call.
    return list({i["title"].removeprefix("(서울청년정책)").strip(): i for i in items}.values())


def sources():
    yield Source("서울시 청년몽땅정보통", "https://youth.seoul.go.kr/mainA.do", parse_policy)
