"""PostgreSQL persistence and transactional schema setup."""

import os
from pathlib import Path

import psycopg
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"


def connect():
    url = os.environ.get("DATABASE_URL") or make_conninfo(
        "postgresql://signalforge@127.0.0.1:55432/signalforge",
        password=os.environ.get("SIGNALFORGE_DB_PASSWORD"),
    )
    return psycopg.connect(url, row_factory=dict_row, connect_timeout=5)


def migrate(conn):
    conn.execute("SELECT pg_advisory_xact_lock(12403145)")
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)")
    for path in sorted(MIGRATIONS.glob("*.sql")):
        if not conn.execute("SELECT name FROM schema_migrations WHERE name = %s", (path.name,)).fetchone():
            conn.execute(path.read_text(encoding="utf-8"))
            conn.execute("INSERT INTO schema_migrations VALUES (%s)", (path.name,))
