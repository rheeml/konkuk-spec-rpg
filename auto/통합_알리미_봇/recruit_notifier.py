"""Student recruiting and extracurricular activities."""
from functools import partial

from common import Source
from contest_bot import parse_activities


def sources():
    for label, suffix in (("인턴", "intern"), ("대외활동", "activity")):
        yield Source("링커리어 " + label, "https://linkareer.com/list/" + suffix,
                     partial(parse_activities, kind="recruit"), 15)
