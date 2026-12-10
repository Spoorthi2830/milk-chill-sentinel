"""Environment-based configuration for the standalone backend."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    database_path: Path
    allowed_origins: tuple[str, ...]


def load_settings() -> Settings:
    raw_database_path = os.environ.get("SMARTCHILL_DB_PATH")
    if raw_database_path:
        database_path = Path(raw_database_path).expanduser()
        if not database_path.is_absolute():
            database_path = (Path.cwd() / database_path).resolve()
    else:
        database_path = Path(__file__).resolve().parents[1] / "data" / "smartchill.sqlite3"

    raw_origins = os.environ.get(
        "SMARTCHILL_ALLOWED_ORIGINS",
        "http://localhost:8080,http://127.0.0.1:8080,http://localhost:5173,http://127.0.0.1:5173",
    )
    allowed_origins = tuple(origin.strip() for origin in raw_origins.split(",") if origin.strip())
    return Settings(database_path=database_path, allowed_origins=allowed_origins)