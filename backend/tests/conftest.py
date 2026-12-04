from collections.abc import Iterator
from pathlib import Path
import sys

import pytest
from fastapi.testclient import TestClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import create_app


@pytest.fixture
def client(tmp_path) -> Iterator[TestClient]:
    app = create_app(tmp_path / "smartchill-test.sqlite3")
    with TestClient(app) as test_client:
        yield test_client


def register_device(client: TestClient, device_id: str = "milk-chiller-01") -> dict:
    response = client.post(
        "/api/devices",
        json={"device_id": device_id, "name": "Test chiller", "configuration": {"site": "lab"}},
    )
    assert response.status_code == 201, response.text
    return response.json()


def start_run(client: TestClient, run_id: str = "RUN-001", device_id: str = "milk-chiller-01") -> dict:
    response = client.post(
        "/api/runs/start",
        json={"device_id": device_id, "run_id": run_id, "target_temperature_c": 13.0},
    )
    assert response.status_code == 201, response.text
    return response.json()


def reading_payload(
    sequence_id: int = 1,
    *,
    device_id: str = "milk-chiller-01",
    run_id: str | None = "RUN-001",
    timestamp: str = "2026-11-30T12:30:00Z",
    milk_temperature_c: float = 18.6,
) -> dict:
    return {
        "device_id": device_id,
        "run_id": run_id,
        "sequence_id": sequence_id,
        "timestamp": timestamp,
        "milk_temperature_c": milk_temperature_c,
        "hot_side_temperature_c": 42.3,
        "ambient_temperature_c": 28.4,
        "current_a": 4.1,
        "cooling_on": True,
    }