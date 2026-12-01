"""Initialize the configured SQLite database without starting the web server."""

from .config import load_settings
from .database import Database


def main() -> None:
    database_path = load_settings().database_path
    Database(database_path).initialize()
    print(f"SmartChill database initialized at {database_path}")


if __name__ == "__main__":
    main()