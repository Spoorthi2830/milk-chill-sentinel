from fastapi.testclient import TestClient

from app.main import create_app
from conftest import reading_payload, register_device, start_run


def test_database_records_survive_application_restart(tmp_path) -> None:
    database_path = tmp_path / "persistent.sqlite3"
    with TestClient(create_app(database_path)) as first_client:
        register_device(first_client)
        start_run(first_client)
        posted = first_client.post("/api/readings", json=reading_payload(1))
        assert posted.status_code == 201

    with TestClient(create_app(database_path)) as restarted_client:
        assert restarted_client.get("/api/health").status_code == 200
        assert restarted_client.get("/api/devices").json()[0]["device_id"] == "milk-chiller-01"
        assert restarted_client.get("/api/runs/RUN-001").json()["status"] == "RUNNING"
        assert restarted_client.get("/api/readings/latest", params={"device_id": "milk-chiller-01"}).json()[
            "reading_id"
        ] == posted.json()["reading_id"]


def test_automatic_run_id_and_device_configuration_are_stored(client: TestClient) -> None:
    device = client.post(
        "/api/devices",
        json={"device_id": "chiller-configured", "configuration": {"firmware_version": "prototype"}},
    )
    assert device.status_code == 201
    run = client.post(
        "/api/runs/start",
        json={"device_id": "chiller-configured", "target_temperature_c": 14.0},
    )
    assert run.status_code == 201
    assert run.json()["run_id"].startswith("RUN-")
    assert run.json()["device_id"] == "chiller-configured"


def test_legacy_sqlite_database_migrates_safely_preserving_records(tmp_path) -> None:
    import sqlite3

    database_path = tmp_path / "legacy-smartchill.sqlite3"
    conn = sqlite3.connect(database_path)
    conn.executescript(
        """
        PRAGMA foreign_keys = ON;
        CREATE TABLE devices (
            device_id TEXT PRIMARY KEY,
            name TEXT,
            configuration_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        CREATE TABLE runs (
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
        CREATE TABLE readings (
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
        CREATE TABLE alerts (
            alert_id TEXT PRIMARY KEY,
            device_id TEXT NOT NULL REFERENCES devices(device_id) ON DELETE RESTRICT,
            related_run_id TEXT REFERENCES runs(run_id) ON DELETE RESTRICT,
            type TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            severity TEXT NOT NULL,
            explanation TEXT NOT NULL,
            status TEXT NOT NULL,
            acknowledged_at TEXT,
            resolved_at TEXT,
            manually_resolved INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        INSERT INTO devices VALUES ('legacy-dev', 'Legacy', '{}', '2026-12-01T00:00:00Z');
        INSERT INTO runs VALUES ('RUN-LEG-1', 'legacy-dev', 'RUNNING', '2026-12-01T00:00:00Z', NULL, 4.0, 10.0, 10.0, NULL);
        INSERT INTO readings VALUES (
            'rd-leg-1', 'legacy-dev', 'RUN-LEG-1', 1, '2026-12-01T00:01:00Z',
            10.0, 35.0, 22.0, 3.2, 1, '2026-12-01T00:01:00Z'
        );
        INSERT INTO alerts VALUES (
            'al-leg-1', 'legacy-dev', 'RUN-LEG-1', 'high-temperature', '2026-12-01T00:01:00Z',
            'warning', 'Legacy alert', 'active', NULL, NULL, 0, '2026-12-01T00:01:00Z'
        );
        """
    )
    conn.commit()
    conn.close()

    with TestClient(create_app(database_path)) as migrated_client:
        assert migrated_client.get("/api/devices").json()[0]["device_id"] == "legacy-dev"
        legacy_readings = migrated_client.get("/api/readings", params={"device_id": "legacy-dev"}).json()
        assert len(legacy_readings) == 1
        assert legacy_readings[0]["humidity_percent"] is None
        assert legacy_readings[0]["hot_side_temperature_c"] == 35.0
        assert len(migrated_client.get("/api/alerts", params={"device_id": "legacy-dev"}).json()) == 1

        new_reading = migrated_client.post(
            "/api/readings",
            json={
                "device_id": "legacy-dev",
                "run_id": "RUN-LEG-1",
                "sequence_id": 2,
                "timestamp": "2026-12-01T00:02:00Z",
                "milk_temperature_c": 4.9,
                "ambient_temperature_c": 23.1,
                "humidity_percent": 58.0,
                "cooling_on": True,
            },
        )
        assert new_reading.status_code == 201, new_reading.text
        assert new_reading.json()["humidity_percent"] == 58.0
        assert new_reading.json()["hot_side_temperature_c"] is None
        assert new_reading.json()["current_a"] is None
