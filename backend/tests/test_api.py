from fastapi.testclient import TestClient

from conftest import reading_payload, register_device, start_run


def test_health_and_database_initialization(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["database"] == "ok"
    assert client.get("/api/devices").json() == []


def test_device_registration_and_duplicate_handling(client: TestClient) -> None:
    registered = register_device(client)
    assert registered["device_id"] == "milk-chiller-01"
    assert registered["configuration"] == {"site": "lab"}
    assert client.get("/api/devices").json()[0]["device_id"] == "milk-chiller-01"
    duplicate = client.post("/api/devices", json={"device_id": "milk-chiller-01"})
    assert duplicate.status_code == 409
    assert "already registered" in duplicate.json()["detail"]


def test_run_lifecycle_and_reading_assignment(client: TestClient) -> None:
    register_device(client)
    started = start_run(client)
    assert started["status"] == "RUNNING"
    assert started["reading_count"] == 0

    first = client.post("/api/readings", json=reading_payload(1))
    second = client.post(
        "/api/readings",
        json=reading_payload(
            2,
            timestamp="2026-11-30T12:31:00Z",
            milk_temperature_c=17.1,
        ),
    )
    assert first.status_code == second.status_code == 201
    assert first.json()["run_id"] == "RUN-001"
    current = client.get("/api/runs/RUN-001").json()
    assert current["initial_temperature_c"] == 18.6
    assert current["final_temperature_c"] == 17.1
    assert current["reading_count"] == 2

    stopped = client.post("/api/runs/RUN-001/stop", json={"status": "COMPLETED"})
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "COMPLETED"
    assert stopped.json()["ended_at"] is not None
    assert stopped.json()["final_temperature_c"] == 17.1
    assert client.get("/api/runs", params={"device_id": "milk-chiller-01"}).json()[0]["run_id"] == "RUN-001"
    assert len(client.get("/api/runs/RUN-001/readings").json()) == 2


def test_one_active_run_per_device(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    conflict = client.post(
        "/api/runs/start",
        json={"device_id": "milk-chiller-01", "run_id": "RUN-002", "target_temperature_c": 14},
    )
    assert conflict.status_code == 409
    assert "already has active run" in conflict.json()["detail"]


def test_stop_defaults_to_aborted_and_cannot_stop_twice(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    stopped = client.post("/api/runs/RUN-001/stop")
    assert stopped.status_code == 200
    assert stopped.json()["status"] == "ABORTED"
    assert client.post("/api/runs/RUN-001/stop").status_code == 409


def test_unknown_device_and_run_are_rejected(client: TestClient) -> None:
    unknown_device = client.post("/api/readings", json=reading_payload(device_id="unknown-device"))
    assert unknown_device.status_code == 404
    assert "not registered" in unknown_device.json()["detail"]

    register_device(client)
    unknown_run = client.post("/api/readings", json=reading_payload(run_id="RUN-MISSING"))
    assert unknown_run.status_code == 404
    assert "was not found" in unknown_run.json()["detail"]
    assert client.get("/api/runs/RUN-MISSING").status_code == 404
    assert client.get("/api/readings/latest", params={"device_id": "milk-chiller-01"}).status_code == 404


def test_reading_for_wrong_device_or_stopped_run_is_rejected(client: TestClient) -> None:
    register_device(client)
    register_device(client, "milk-chiller-02")
    start_run(client)
    wrong_device = client.post(
        "/api/readings",
        json=reading_payload(device_id="milk-chiller-02"),
    )
    assert wrong_device.status_code == 409
    assert "does not match" in wrong_device.json()["detail"]

    client.post("/api/runs/RUN-001/stop", json={"status": "COMPLETED"})
    stopped_run = client.post("/api/readings", json=reading_payload(2))
    assert stopped_run.status_code == 409
    assert "not active" in stopped_run.json()["detail"]


def test_duplicate_sequence_id_is_conflict(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    assert client.post("/api/readings", json=reading_payload(12)).status_code == 201
    duplicate = client.post("/api/readings", json=reading_payload(12, milk_temperature_c=17.9))
    assert duplicate.status_code == 409
    assert "Sequence ID 12" in duplicate.json()["detail"]


def test_readings_list_and_latest_are_persistent_and_ordered(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    client.post("/api/readings", json=reading_payload(1))
    client.post(
        "/api/readings",
        json=reading_payload(2, timestamp="2026-11-30T12:31:00Z", milk_temperature_c=17.8),
    )
    listed = client.get("/api/readings", params={"device_id": "milk-chiller-01"}).json()
    latest = client.get("/api/readings/latest", params={"device_id": "milk-chiller-01"}).json()
    assert [reading["sequence_id"] for reading in listed] == [1, 2]
    assert latest["sequence_id"] == 2
    assert latest["milk_temperature_c"] == 17.8
    assert len(client.get("/api/readings", params={"run_id": "RUN-001", "limit": 1}).json()) == 1


def test_invalid_reading_fields_are_rejected(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    missing = reading_payload()
    del missing["ambient_temperature_c"]
    assert client.post("/api/readings", json=missing).status_code == 422

    invalid_humidity_high = reading_payload(7)
    invalid_humidity_high["humidity_percent"] = 101.0
    assert client.post("/api/readings", json=invalid_humidity_high).status_code == 422

    invalid_humidity_low = reading_payload(8)
    invalid_humidity_low["humidity_percent"] = -0.5
    assert client.post("/api/readings", json=invalid_humidity_low).status_code == 422

    invalid_current = reading_payload(2)
    invalid_current["current_a"] = -0.1
    assert client.post("/api/readings", json=invalid_current).status_code == 422

    invalid_bool = reading_payload(3)
    invalid_bool["cooling_on"] = "yes"
    assert client.post("/api/readings", json=invalid_bool).status_code == 422

    naive_timestamp = reading_payload(4, timestamp="2026-11-30T12:30:00")
    assert client.post("/api/readings", json=naive_timestamp).status_code == 422

    invalid_id = reading_payload(5, device_id="bad device")
    assert client.post("/api/readings", json=invalid_id).status_code == 422

    numeric_string = reading_payload(6)
    numeric_string["milk_temperature_c"] = "18.6"
    assert client.post("/api/readings", json=numeric_string).status_code == 422

    boolean_sequence = reading_payload(True)
    assert client.post("/api/readings", json=boolean_sequence).status_code == 422


def test_out_of_order_readings_keep_run_summary_in_timestamp_order(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    later = client.post(
        "/api/readings",
        json=reading_payload(2, timestamp="2026-11-30T12:31:00Z", milk_temperature_c=12.9),
    )
    earlier = client.post(
        "/api/readings",
        json=reading_payload(1, timestamp="2026-11-30T12:30:00Z", milk_temperature_c=17.8),
    )
    assert later.status_code == earlier.status_code == 201
    run = client.get("/api/runs/RUN-001").json()
    assert run["initial_temperature_c"] == 17.8
    assert run["final_temperature_c"] == 12.9
    assert run["target_reached_at"] == "2026-11-30T12:31:00Z"


def test_invalid_identifiers_in_paths_and_filters_are_validation_errors(client: TestClient) -> None:
    assert client.get("/api/readings/latest", params={"device_id": "bad device"}).status_code == 422
    assert client.get("/api/analytics/bad%20run").status_code == 422


def test_alert_create_and_filtering(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    payload = {
        "device_id": "milk-chiller-01",
        "related_run_id": "RUN-001",
        "type": "cooling-trend-warning",
        "timestamp": "2026-11-30T12:31:00Z",
        "severity": "warning",
        "explanation": "Cooling trend warning recorded by the existing monitoring rules.",
        "status": "active",
    }
    created = client.post("/api/alerts", json=payload)
    assert created.status_code == 201
    assert created.json()["type"] == "cooling-trend-warning"
    assert created.json()["related_run_id"] == "RUN-001"
    alerts = client.get("/api/alerts", params={"device_id": "milk-chiller-01", "status": "active"})
    assert len(alerts.json()) == 1
    assert client.get("/api/alerts", params={"run_id": "RUN-001"}).json()[0]["alert_id"] == created.json()["alert_id"]


def test_alert_validation_and_wrong_run_device(client: TestClient) -> None:
    register_device(client)
    register_device(client, "milk-chiller-02")
    start_run(client)
    invalid_type = client.post(
        "/api/alerts",
        json={"device_id": "milk-chiller-01", "type": "invented-alert", "severity": "warning", "explanation": "x"},
    )
    assert invalid_type.status_code == 422

    unresolved = client.post(
        "/api/alerts",
        json={
            "device_id": "milk-chiller-01",
            "type": "sensor-timeout",
            "severity": "critical",
            "explanation": "Sensor timeout.",
            "status": "resolved",
        },
    )
    assert unresolved.status_code == 422

    wrong_run = client.post(
        "/api/alerts",
        json={
            "device_id": "milk-chiller-02",
            "related_run_id": "RUN-001",
            "type": "sensor-fault",
            "severity": "critical",
            "explanation": "Sensor fault.",
        },
    )
    assert wrong_run.status_code == 409


def test_analytics_calculates_rate_from_recorded_timestamps(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    client.post("/api/readings", json=reading_payload(1))
    client.post(
        "/api/readings",
        json=reading_payload(2, timestamp="2026-11-30T12:31:00Z", milk_temperature_c=17.1),
    )
    response = client.get("/api/analytics/RUN-001")
    assert response.status_code == 200
    assert response.json()["sufficient_data"] is True
    assert response.json()["reading_count"] == 2
    assert response.json()["total_temperature_reduction_c"] == 1.5
    assert response.json()["cooling_duration_seconds"] == 60
    assert response.json()["cooling_rate_c_per_minute"] == 1.5


def test_esp32_reading_with_humidity_and_omitted_optional_fields(client: TestClient) -> None:
    register_device(client, "SMC-ESP32-014")
    start_run(client, run_id="RUN-ESP32", device_id="SMC-ESP32-014")
    payload = {
        "device_id": "SMC-ESP32-014",
        "run_id": "RUN-ESP32",
        "sequence_id": 1,
        "timestamp": "2026-12-10T08:00:00Z",
        "milk_temperature_c": 4.8,
        "ambient_temperature_c": 26.4,
        "humidity_percent": 64.0,
        "cooling_on": True,
    }
    created = client.post("/api/readings", json=payload)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["milk_temperature_c"] == 4.8
    assert body["ambient_temperature_c"] == 26.4
    assert body["humidity_percent"] == 64.0
    assert body["hot_side_temperature_c"] is None
    assert body["current_a"] is None
    assert body["cooling_on"] is True

    latest = client.get("/api/readings/latest", params={"device_id": "SMC-ESP32-014"}).json()
    assert latest["humidity_percent"] == 64.0
    assert latest["hot_side_temperature_c"] is None
    assert latest["current_a"] is None

    analytics = client.get("/api/analytics/RUN-ESP32").json()
    assert analytics["average_humidity_percent"] == 64.0


def test_analytics_reports_insufficient_data(client: TestClient) -> None:
    register_device(client)
    start_run(client)
    client.post("/api/readings", json=reading_payload(1))
    analytics = client.get("/api/analytics/RUN-001").json()
    assert analytics["sufficient_data"] is False
    assert analytics["cooling_rate_c_per_minute"] is None
    assert "At least two" in analytics["message"]
    assert client.get("/api/analytics/RUN-MISSING").status_code == 404


def test_api_pagination_validation(client: TestClient) -> None:
    assert client.get("/api/readings", params={"limit": 0}).status_code == 422
    assert client.get("/api/runs", params={"limit": 1001}).status_code == 422


def test_database_errors_return_safe_service_error(tmp_path) -> None:
    from app.main import create_app
    import sqlite3

    database_path = tmp_path / "damaged.sqlite3"
    app = create_app(database_path)
    with TestClient(app) as test_client:
        connection = sqlite3.connect(database_path)
        connection.execute("DROP TABLE devices")
        connection.commit()
        connection.close()
        response = test_client.get("/api/devices")
    assert response.status_code == 503
    assert response.json() == {"detail": "Database operation failed; retry later."}