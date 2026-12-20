"""Validate KU Seoul graduation rows. Optional online comparison uses the public KU form."""

import argparse
import json
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen

FILE = Path(__file__).resolve().parents[1] / "data" / "bulletins.json"
OLD = ("basic", "advanced", "designatedRequired", "designated", "majorRequired", "majorElective")
NEW = ("basic", "advanced", "foundation", "majorFoundation", "majorRequired", "majorCombined")


def summarize(year, parts):
    if year < 2025:
        general = parts["common"] if year < 2021 else parts["basic"] + parts["advanced"]
        return (general + parts["designatedRequired"] + parts["designated"],
                parts["majorRequired"] + parts["majorElective"])
    # 전필 is already included in 전필+전선.
    return (parts["basic"] + parts["advanced"] + parts["foundation"],
            parts["majorFoundation"] + parts["majorCombined"])


def read_table(year, html):
    from lxml.html import fromstring

    page = fromstring(html)
    if page.xpath('//input[@name="srchYear"]/@value') != [str(year)]:
        raise ValueError("조회 연도 불일치")
    name = page.xpath('//select[@id="srchMjr"]/option[@selected]/text()')[0].strip()
    college = page.xpath('//select[@id="srchClg"]/option[@selected]/text()')[0].strip()
    table = page.xpath('//table')[0]
    labels = ["".join(el.text_content().split()) for el in table.xpath("thead/tr/th")]
    expected = (["기교", "심교", "지필", "지교", "전필", "전선"] if year < 2025 else
                ["기교", "심교", "반교", "전기", "전필", "전필+전선"])
    if labels[-6:] != expected or name not in labels[0]:
        raise ValueError(f"{name} 표 제목이나 열 확인 필요")
    mode = "단일전공"
    if year >= 2025:
        mode = "주전공/단일전공" if college in ("사범대학", "수의과대학") else "심화전공"
    for tr in table.xpath("tbody/tr"):
        cells = ["".join(cell.text_content().split()) for cell in tr.xpath("./td|./th")]
        if not cells or cells[0] != mode:
            continue
        if len(cells) != 8 or not all(v.isdecimal() for v in cells[1:]) or not 86 <= int(cells[-1]) <= 249:
            raise ValueError(f"{name} 최저이수학점 미확정")
        parts = dict(zip(OLD if year < 2025 else NEW, map(int, cells[1:-1])))
        liberal, major = summarize(year, parts)
        return dict(officialName=name, college=college, mode=mode, total=int(cells[-1]),
                    major=major, liberal=liberal, breakdown=parts)
    raise ValueError(f"{name} {mode} 행 없음")


def check(year, row):
    url = urlsplit(row["url"])
    if url.scheme != "https" or url.netloc != "www.konkuk.ac.kr":
        raise ValueError("요람 출처 오류")
    if year >= 2021:
        if parse_qs(url.query).get("srchYear") != [str(year)] or f"/bulletins{year % 100}/" not in url.path:
            raise ValueError("연도별 URL 오류")
    elif not url.path.endswith(f"/{year}_yoram_20230419.pdf"):
        raise ValueError("요람 PDF 오류")
    parts = row["breakdown"]
    if not all(type(v) is int and v >= 0 for v in parts.values()):
        raise ValueError("세부 학점 오류")
    if year >= 2025 and parts["majorCombined"] < parts["majorRequired"]:
        raise ValueError("전필+전선이 전필보다 작음")
    if summarize(year, parts) != (row["liberal"], row["major"]):
        raise ValueError("전공/교양 합계 오류")
    if not (0 < row["major"] + row["liberal"] <= row["total"] <= 249):
        raise ValueError("총학점 오류")
    for key in ("engCourses", "msc", "design"):
        if row[key] is not None and (type(row[key]) is not int or row[key] < 0):
            raise ValueError(f"{key} 오류")
    if row["msc"] is not None or row["design"] is not None:
        if not row["isAbeek"] or not row.get("abeekUrl"):
            raise ValueError("공학인증 출처 누락")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compare", nargs=2, metavar=("YEAR", "MAJOR"),
                        help="2021년 이후 지정 학과의 요람 원문 한 건을 대조")
    args = parser.parse_args()
    data = json.loads(FILE.read_text(encoding="utf-8"))
    for year, record in data.items():
        for name, row in record["majors"].items():
            try:
                check(int(year), row)
            except (TypeError, KeyError, ValueError) as exc:
                raise SystemExit(f"{year} {name} 검증 실패 · {exc}") from exc
        print(f"{year} · {len(record['majors'])}개 행 확인")
    if args.compare:
        year, name = args.compare
        if year not in data or int(year) < 2021 or name not in data[year]["majors"]:
            parser.error("2021년 이후 자료에 포함된 학과를 선택하세요.")
        row = data[year]["majors"][name]
        request = Request(row["url"], headers={"User-Agent": "KU-StudentFeed/1.0"})
        with urlopen(request, timeout=20) as response:
            content = response.read().decode(response.headers.get_content_charset() or "utf-8")
        live = read_table(int(year), content)
        differences = {k: (row.get(k), v) for k, v in live.items() if row.get(k) != v}
        if differences:
            raise SystemExit(f"요람 변경 확인 필요 · {differences}")
        print(f"{year} {name} · 요람 학점표 일치")


if __name__ == "__main__":
    main()
