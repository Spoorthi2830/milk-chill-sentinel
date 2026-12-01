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
