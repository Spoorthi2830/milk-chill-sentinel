"""SQLite schema and connection management."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator


SCHEMA = """
CREATE TABLE IF NOT EXISTS devices (
    device_id TEXT PRIMARY KEY,
    name TEXT,
    configuration_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
    run_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('RUNNING', 'COMPLETED', 'ABORTED', 'FAULT')),
    started_at TEXT NOT NULL,
    ended_at TEXT,
    target_temperature_c REAL NOT NULL,
    initial_temperature_c REAL,
    final_temperature_c REAL,
    target_reached_at TEXT
);

CREATE TABLE IF NOT EXISTS readings (
    reading_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE RESTRICT,
    run_id TEXT REFERENCES runs(run_id) ON DELETE RESTRICT,
    sequence_id INTEGER NOT NULL CHECK (sequence_id >= 0),
    timestamp TEXT NOT NULL,
    milk_temperature_c REAL NOT NULL,
    hot_side_temperature_c REAL NOT NULL,
    ambient_temperature_c REAL NOT NULL,
    current_a REAL NOT NULL CHECK (current_a >= 0),
    cooling_on INTEGER NOT NULL CHECK (cooling_on IN (0, 1)),
    created_at TEXT NOT NULL,
    UNIQUE (device_id, sequence_id)
);

CREATE TABLE IF NOT EXISTS alerts (
    alert_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE RESTRICT,
    related_run_id TEXT REFERENCES runs(run_id) ON DELETE RESTRICT,
    type TEXT NOT NULL CHECK (type IN (
        'high-temperature', 'cooling-trend-warning', 'cooling-trend-recovery',
        'sensor-timeout', 'sensor-fault', 'hot-side-overheating',
        'communication-failure'
    )),
    timestamp TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('warning', 'critical')),
    explanation TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active', 'resolved')),
    acknowledged_at TEXT,
    resolved_at TEXT,
    manually_resolved INTEGER NOT NULL DEFAULT 0 CHECK (manually_resolved IN (0, 1)),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_runs_device_started ON runs(device_id, started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_one_active_per_device
    ON runs(device_id) WHERE status = 'RUNNING';
CREATE INDEX IF NOT EXISTS idx_readings_device_time ON readings(device_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_readings_run_time ON readings(run_id, timestamp ASC);
CREATE INDEX IF NOT EXISTS idx_alerts_device_time ON alerts(device_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_run ON alerts(related_run_id);
"""


class Database:
    def __init__(self, path: str | Path):
        self.path = Path(path).expanduser()

    def connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA busy_timeout = 5000")
        return connection

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        connection = self.connect()
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def initialize(self) -> None:
        with self.connection() as connection:
            connection.executescript(SCHEMA)

    def check(self) -> bool:
        with self.connection() as connection:
            return connection.execute("SELECT 1").fetchone()[0] == 1