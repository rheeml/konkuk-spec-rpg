"""Public contest list. Use only activity metadata displayed on public pages."""
from datetime import datetime
import json
import re

from common import KST, Source, entry, norm


def parse_activities(doc, source, *, kind="contest"):
    meta = {}
    listings = []
    for script in doc.xpath('//script[@type="application/ld+json"]/text()'):
        try:
            data = json.loads(script)
        except ValueError:
            continue
        if isinstance(data, dict) and data.get("@type") == "ItemList":
            listings = [r.get("item", r) for r in data.get("itemListElement", [])]
    page = doc.xpath('//script[@id="__NEXT_DATA__"]/text()')
    if page:
        props = json.loads(page[0]).get("props", {}).get("pageProps", {})
        meta = props.get("__APOLLO_STATE__", {})
        listings = props.get("activityItems", []) or listings
    if not listings:
        listings = [{"url": a.get("href"), "name": norm(a.text_content())} for a in
                    doc.xpath('//a[starts-with(@href,"/activity/") and normalize-space(.)]')]
    items = {}
    for listing in listings:
        if not isinstance(listing, dict):
            continue
        href = listing.get("url", "")
        match = re.fullmatch(r"(?:https://linkareer.com)?/activity/(\d+)/?", href)
        if not match:
            continue
        info = meta.get("Activity:" + match[1], {})
        title = info.get("title") or listing.get("name", "")
        category = []
        for ref in info.get("categories", []):
            value = meta.get(ref.get("__ref"), {})
            if value.get("name") == "전체":
                value = meta.get((value.get("parent") or {}).get("__ref"), {})
            if value.get("name"):
                category.append(value["name"])
        deadline = None
        cutoff = info.get("recruitCloseAt")
        if info.get("recruitType") == "NORMAL" and isinstance(cutoff, (int, float)):
            deadline = datetime.fromtimestamp(cutoff / 1000, KST).date().isoformat()
        item = entry(kind, title, source.url, href, source.name, deadline=deadline,
                     organization=info.get("organizationName", "")[:100] if info.get("organizationName") else None,
                     tags=category[:3], rolling=info.get("recruitType") == "ASAP")
        if item:
            items[item["id"]] = item
    return list(items.values())


def sources():
    yield Source("링커리어 공모전", "https://linkareer.com/list/contest", parse_activities, 20)
