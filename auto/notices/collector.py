"""CLI runner for periodic Konkuk multi-board notice synchronization.

Examples:
  python -m auto.notices.collector --dry-run --limit 3
  python -m auto.notices.collector --limit 10
  python -m auto.notices.collector --sources k2web,library --sync-supabase
"""
from __future__ import annotations

import argparse
from pathlib import Path
import sys

from .adapters import ADAPTER_REGISTRY
from .models import NoticeItem, dedupe_notices
from .store import DEFAULT_DB, DEFAULT_JSON, export_snapshot_json, upsert_sqlite, upsert_supabase


def run_collection(
    *,
    sources: list[str] | None = None,
    limit: int = 10,
    fetch_detail: bool = True,
    dry_run: bool = False,
    sync_supabase: bool = False,
    db_path: Path = DEFAULT_DB,
    json_path: Path = DEFAULT_JSON,
) -> dict:
    selected = sources or list(ADAPTER_REGISTRY.keys())
    all_items: list[NoticeItem] = []
    report: dict[str, dict] = {}

    for key in selected:
        adapter_cls = ADAPTER_REGISTRY.get(key)
        if not adapter_cls:
            report[key] = {"status": "skipped", "error": "unknown adapter", "count": 0}
            continue
        adapter = adapter_cls()
        try:
            items = adapter.collect(limit=limit, fetch_detail=fetch_detail)
            all_items.extend(items)
            report[key] = {"status": "ok", "count": len(items), "error": None}
            print(f"[ok] {key}: {len(items)}건 수집", flush=True)
        except Exception as exc:
            # Resilient isolation: one failing board must never block the rest.
            report[key] = {"status": "error", "count": 0, "error": str(exc)}
            print(f"[error] {key}: 수집 실패 ({exc}) — 나머지 게시판 계속 진행", flush=True)

    deduped = dedupe_notices(all_items)

    if dry_run:
        print(f"\n=== DRY-RUN RESULT ({len(deduped)} unique notices) ===", flush=True)
        for item in deduped[:25]:
            d = item.to_dict()
            print(f"- [{d['category']}] {d['title']} ({d['published_at'] or '날짜미상'}) [{d['source']}:{d['source_id']}]")
            for idx, line in enumerate(d["summary_lines"], 1):
                print(f"    {idx}) {line}")
        return {"dry_run": True, "unique_count": len(deduped), "report": report, "items": [i.to_dict() for i in deduped]}

    upserted, seen = upsert_sqlite(deduped, db_path=db_path)
    snapshot = export_snapshot_json(db_path=db_path, json_path=json_path)
    sb_count = 0
    if sync_supabase:
        try:
            sb_count = upsert_supabase(deduped)
            print(f"[ok] supabase: {sb_count}건 업서트", flush=True)
        except Exception as exc:
            print(f"[warn] supabase 동기화 실패: {exc}", flush=True)

    print(
        f"[done] unique={seen}, sqlite_upserted={upserted}, snapshot_total={snapshot['total']}, supabase={sb_count}",
        flush=True,
    )
    return {
        "dry_run": False,
        "unique_count": seen,
        "upserted": upserted,
        "snapshot_total": snapshot["total"],
        "supabase_count": sb_count,
        "report": report,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Konkuk University multi-board notice collector")
    parser.add_argument("--dry-run", action="store_true", help="Parse live boards and print preview without saving")
    parser.add_argument("--sources", default="", help="Comma-separated adapter names (k2web,library,field,ecampus)")
    parser.add_argument("--limit", type=int, default=8, help="Max notices per board/channel")
    parser.add_argument("--no-detail", action="store_true", help="Skip fetching detail pages for 3-line summary")
    parser.add_argument("--sync-supabase", action="store_true", help="Also upsert into Supabase public.notices")
    args = parser.parse_args(argv)

    selected = [s.strip() for s in args.sources.split(",") if s.strip()] or None
    result = run_collection(
        sources=selected,
        limit=args.limit,
        fetch_detail=not args.no_detail,
        dry_run=args.dry_run,
        sync_supabase=args.sync_supabase,
    )
    ok_sources = sum(1 for v in result["report"].values() if v["status"] == "ok" and v["count"] > 0)
    return 0 if ok_sources > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
