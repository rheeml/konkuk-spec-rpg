"""SQLite + static JSON snapshot + optional Supabase REST persistence for notices."""
from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
from typing import Iterable
from urllib.request import Request, urlopen

from .models import NoticeItem, now_kst_iso

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB = ROOT / "data" / "notices.db"
DEFAULT_JSON = ROOT / "data" / "notices.json"

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    source_id TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    summary_lines TEXT NOT NULL DEFAULT '[]',
    url TEXT NOT NULL,
    published_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_notices_pub ON notices (published_at DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notices_cat ON notices (category);
"""


def init_db(db_path: Path = DEFAULT_DB) -> sqlite3.Connection:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA_SQL)
    return conn


def upsert_sqlite(items: Iterable[NoticeItem], db_path: Path = DEFAULT_DB) -> tuple[int, int]:
    """Insert new notices (ignoring duplicates by (source, source_id)). Returns (inserted, total_seen)."""
    conn = init_db(db_path)
    inserted = 0
    total = 0
    try:
        with conn:
            for item in items:
                total += 1
                d = item.to_dict()
                cur = conn.execute(
                    """
                    INSERT INTO notices (source, source_id, category, title, summary_lines, url, published_at, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(source, source_id) DO UPDATE SET
                        title = excluded.title,
                        category = excluded.category,
                        summary_lines = CASE
                            WHEN json_array_length(excluded.summary_lines) > 0 THEN excluded.summary_lines
                            ELSE notices.summary_lines
                        END,
                        url = excluded.url,
                        published_at = COALESCE(excluded.published_at, notices.published_at)
                    """,
                    (
                        d["source"],
                        d["source_id"],
                        d["category"],
                        d["title"],
                        json.dumps(d["summary_lines"], ensure_ascii=False),
                        d["url"],
                        d["published_at"],
                        d["created_at"],
                    ),
                )
                if cur.rowcount == 1:
                    inserted += 1
    finally:
        conn.close()
    return inserted, total


def query_sqlite(
    *,
    db_path: Path = DEFAULT_DB,
    category: str = "",
    q: str = "",
    page: int = 1,
    limit: int = 10,
) -> dict:
    """Query notices from SQLite with category filter, keyword search, and pagination."""
    page = max(1, int(page))
    limit = max(1, min(50, int(limit)))
    conn = init_db(db_path)
    try:
        where = []
        params: list = []
        if category and category != "전체":
            where.append("category = ?")
            params.append(category)
        if q and q.strip():
            like = f"%{q.strip()}%"
            where.append("(title LIKE ? OR summary_lines LIKE ? OR category LIKE ? OR source LIKE ?)")
            params.extend([like, like, like, like])
        clause = ("WHERE " + " AND ".join(where)) if where else ""

        total = conn.execute(f"SELECT COUNT(*) FROM notices {clause}", params).fetchone()[0]
        cat_rows = conn.execute(
            "SELECT category, COUNT(*) AS cnt FROM notices GROUP BY category ORDER BY cnt DESC"
        ).fetchall()
        categories = [{"name": r["category"], "count": r["cnt"]} for r in cat_rows]

        offset = (page - 1) * limit
        rows = conn.execute(
            f"""
            SELECT source, source_id, category, title, summary_lines, url, published_at, created_at
            FROM notices
            {clause}
            ORDER BY COALESCE(published_at, '') DESC, created_at DESC, id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        items = [
            {
                "source": r["source"],
                "source_id": r["source_id"],
                "category": r["category"],
                "title": r["title"],
                "summary_lines": json.loads(r["summary_lines"] or "[]"),
                "url": r["url"],
                "published_at": r["published_at"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
        total_pages = max(1, (total + limit - 1) // limit)
        return {
            "updatedAt": now_kst_iso(),
            "total": total,
            "page": page,
            "limit": limit,
            "totalPages": total_pages,
            "categories": categories,
            "items": items,
        }
    finally:
        conn.close()


def export_snapshot_json(
    db_path: Path = DEFAULT_DB,
    json_path: Path = DEFAULT_JSON,
    max_items: int = 200,
) -> dict:
    """Export latest notices from SQLite to static JSON snapshot for GitHub Pages / offline mode."""
    conn = init_db(db_path)
    try:
        rows = conn.execute(
            """
            SELECT source, source_id, category, title, summary_lines, url, published_at, created_at
            FROM notices
            ORDER BY COALESCE(published_at, '') DESC, created_at DESC, id DESC
            LIMIT ?
            """,
            (max_items,),
        ).fetchall()
        items = [
            {
                "source": r["source"],
                "source_id": r["source_id"],
                "category": r["category"],
                "title": r["title"],
                "summary_lines": json.loads(r["summary_lines"] or "[]"),
                "url": r["url"],
                "published_at": r["published_at"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
        snapshot = {
            "updatedAt": now_kst_iso(),
            "total": len(items),
            "items": items,
        }
        json_path.parent.mkdir(parents=True, exist_ok=True)
        json_path.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
        return snapshot
    finally:
        conn.close()


def upsert_supabase(items: Iterable[NoticeItem]) -> int:
    """Optional Supabase REST upsert when SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY are set."""
    sb_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    sb_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not sb_url or not sb_key:
        return 0
    rows = [item.to_dict() for item in items]
    if not rows:
        return 0
    endpoint = f"{sb_url}/rest/v1/notices?on_conflict=source,source_id"
    req = Request(
        endpoint,
        data=json.dumps(rows, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
    )
    with urlopen(req, timeout=20) as resp:
        if resp.status not in (200, 201, 204):
            raise RuntimeError(f"Supabase upsert failed with HTTP {resp.status}")
    return len(rows)
