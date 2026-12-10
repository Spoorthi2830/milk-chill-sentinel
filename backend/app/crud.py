"""Database operations and domain validation for SmartChill API routes."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any

from .database import Database
from .schemas import AlertCreate, DeviceCreate, RunStart, RunStop, SensorReadingCreate


class NotFoundError(Exception):
    """Requested device, run, or reading does not exist."""


class ConflictError(Exception):
    """A unique or lifecycle constraint prevents the requested operation."""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _stamp(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")


def _datetime(value: str | None) -> datetime | None:
    if value is None:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _device(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "device_id": row["device_id"],
        "name": row["name"],
        "configuration": json.loads(row["configuration_json"]),
        "created_at": _datetime(row["created_at"]),
    }


def _reading(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "reading_id": row["reading_id"],
        "device_id": row["device_id"],
        "run_id": row["run_id"],
        "sequence_id": row["sequence_id"],
        "timestamp": _datetime(row["timestamp"]),
        "milk_temperature_c": row["milk_temperature_c"],
        "hot_side_temperature_c": row["hot_side_temperature_c"],
        "ambient_temperature_c": row["ambient_temperature_c"],
        "humidity_percent": row["humidity_percent"],
        "current_a": row["current_a"],
        "cooling_on": bool(row["cooling_on"]),
    }


def _run(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "run_id": row["run_id"],
        "device_id": row["device_id"],
        "status": row["status"],
        "started_at": _datetime(row["started_at"]),
        "ended_at": _datetime(row["ended_at"]),
        "target_temperature_c": row["target_temperature_c"],
        "initial_temperature_c": row["initial_temperature_c"],
        "final_temperature_c": row["final_temperature_c"],
        "target_reached_at": _datetime(row["target_reached_at"]),
        "reading_count": row["reading_count"],
    }


def _alert(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "alert_id": row["alert_id"],
        "device_id": row["device_id"],
        "related_run_id": row["related_run_id"],
        "type": row["type"],
        "timestamp": _datetime(row["timestamp"]),
        "severity": row["severity"],
        "explanation": row["explanation"],
        "status": row["status"],
        "acknowledged_at": _datetime(row["acknowledged_at"]),
        "resolved_at": _datetime(row["resolved_at"]),
        "manually_resolved": bool(row["manually_resolved"]),
    }


class Repository:
    def __init__(self, database: Database):
        self.database = database

    @staticmethod
    def _require_device(connection: sqlite3.Connection, device_id: str) -> sqlite3.Row:
        row = connection.execute("SELECT * FROM devices WHERE device_id = ?", (device_id,)).fetchone()
        if row is None:
            raise NotFoundError(f"Device '{device_id}' is not registered.")
        return row

    @staticmethod
    def _require_run(connection: sqlite3.Connection, run_id: str) -> sqlite3.Row:
        row = connection.execute("SELECT * FROM runs WHERE run_id = ?", (run_id,)).fetchone()
        if row is None:
            raise NotFoundError(f"Run '{run_id}' was not found.")
        return row

    def register_device(self, payload: DeviceCreate) -> dict[str, Any]:
        created_at = _stamp(_now())
        try:
            with self.database.connection() as connection:
                connection.execute(
                    "INSERT INTO devices (device_id, name, configuration_json, created_at) VALUES (?, ?, ?, ?)",
                    (payload.device_id, payload.name, json.dumps(payload.configuration), created_at),
                )
                row = connection.execute(
                    "SELECT * FROM devices WHERE device_id = ?", (payload.device_id,)
                ).fetchone()
                if row is None:
                    raise RuntimeError("Device insert was not available for retrieval.")
                result = _device(row)
        except sqlite3.IntegrityError as error:
            raise ConflictError(f"Device '{payload.device_id}' is already registered.") from error
        return result

    def list_devices(self) -> list[dict[str, Any]]:
        with self.database.connection() as connection:
            rows = connection.execute("SELECT * FROM devices ORDER BY created_at ASC").fetchall()
        return [_device(row) for row in rows]

    def create_run(self, payload: RunStart) -> dict[str, Any]:
        run_id = payload.run_id or f"RUN-{uuid.uuid4().hex[:12].upper()}"
        started_at = _stamp(_now())
        connection = self.database.connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            self._require_device(connection, payload.device_id)
            active = connection.execute(
                "SELECT run_id FROM runs WHERE device_id = ? AND status = 'RUNNING'",
                (payload.device_id,),
            ).fetchone()
            if active is not None:
                raise ConflictError(f"Device '{payload.device_id}' already has active run '{active['run_id']}'.")
            connection.execute(
                "INSERT INTO runs (run_id, device_id, status, started_at, target_temperature_c) VALUES (?, ?, 'RUNNING', ?, ?)",
                (run_id, payload.device_id, started_at, payload.target_temperature_c),
            )
            row = connection.execute(
                "SELECT r.*, 0 AS reading_count FROM runs r WHERE r.run_id = ?", (run_id,)
            ).fetchone()
            if row is None:
                raise RuntimeError("Run insert was not available for retrieval.")
            result = _run(row)
            connection.commit()
        except sqlite3.IntegrityError as error:
            connection.rollback()
            raise ConflictError(f"Run '{run_id}' already exists or violates a database constraint.") from error
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()
        return result

    def stop_run(self, run_id: str, payload: RunStop) -> dict[str, Any]:
        ended_at = _stamp(_now())
        with self.database.connection() as connection:
            run = self._require_run(connection, run_id)
            if run["status"] != "RUNNING":
                raise ConflictError(f"Run '{run_id}' is not active.")
            latest = connection.execute(
                "SELECT milk_temperature_c FROM readings WHERE run_id = ? ORDER BY timestamp DESC, sequence_id DESC LIMIT 1",
                (run_id,),
            ).fetchone()
            final_temperature = latest["milk_temperature_c"] if latest is not None else None
            connection.execute(
                "UPDATE runs SET status = ?, ended_at = ?, final_temperature_c = COALESCE(?, final_temperature_c) WHERE run_id = ?",
                (payload.status, ended_at, final_temperature, run_id),
            )
            row = connection.execute(
                "SELECT r.*, (SELECT COUNT(*) FROM readings WHERE run_id = r.run_id) AS reading_count FROM runs r WHERE r.run_id = ?",
                (run_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Run '{run_id}' was not found.")
            result = _run(row)
        return result

    def get_run(self, run_id: str) -> dict[str, Any]:
        with self.database.connection() as connection:
            row = connection.execute(
                "SELECT r.*, (SELECT COUNT(*) FROM readings WHERE run_id = r.run_id) AS reading_count FROM runs r WHERE r.run_id = ?",
                (run_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"Run '{run_id}' was not found.")
        return _run(row)

    def list_runs(
        self, device_id: str | None, status: str | None, limit: int, offset: int
    ) -> list[dict[str, Any]]:
        filters: list[str] = []
        values: list[Any] = []
        with self.database.connection() as connection:
            if device_id is not None:
                self._require_device(connection, device_id)
                filters.append("r.device_id = ?")
                values.append(device_id)
            if status is not None:
                filters.append("r.status = ?")
                values.append(status)
            where = f"WHERE {' AND '.join(filters)}" if filters else ""
            rows = connection.execute(
                f"SELECT r.*, (SELECT COUNT(*) FROM readings WHERE run_id = r.run_id) AS reading_count "
                f"FROM runs r {where} ORDER BY r.started_at DESC LIMIT ? OFFSET ?",
                (*values, limit, offset),
            ).fetchall()
        return [_run(row) for row in rows]

    def create_reading(self, payload: SensorReadingCreate) -> dict[str, Any]:
        reading_id = str(uuid.uuid4())
        created_at = _stamp(_now())
        try:
            with self.database.connection() as connection:
                self._require_device(connection, payload.device_id)
                if payload.run_id is not None:
                    run = self._require_run(connection, payload.run_id)
                    if run["device_id"] != payload.device_id:
                        raise ConflictError("Reading device_id does not match the device that owns run_id.")
                    if run["status"] != "RUNNING":
                        raise ConflictError(f"Run '{payload.run_id}' is not active and cannot receive readings.")
                connection.execute(
                    "INSERT INTO readings (reading_id, device_id, run_id, sequence_id, timestamp, milk_temperature_c, "
                    "hot_side_temperature_c, ambient_temperature_c, humidity_percent, current_a, cooling_on, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        reading_id,
                        payload.device_id,
                        payload.run_id,
                        payload.sequence_id,
                        _stamp(payload.timestamp),
                        payload.milk_temperature_c,
                        payload.hot_side_temperature_c,
                        payload.ambient_temperature_c,
                        payload.humidity_percent,
                        payload.current_a,
                        int(payload.cooling_on),
                        created_at,
                    ),
                )
                if payload.run_id is not None:
                    run = self._require_run(connection, payload.run_id)
                    first_reading = connection.execute(
                        "SELECT milk_temperature_c FROM readings WHERE run_id = ? "
                        "ORDER BY timestamp ASC, sequence_id ASC LIMIT 1",
                        (payload.run_id,),
                    ).fetchone()
                    latest_reading = connection.execute(
                        "SELECT milk_temperature_c FROM readings WHERE run_id = ? "
                        "ORDER BY timestamp DESC, sequence_id DESC LIMIT 1",
                        (payload.run_id,),
                    ).fetchone()
                    first_target_reading = connection.execute(
                        "SELECT timestamp FROM readings WHERE run_id = ? AND milk_temperature_c <= ? "
                        "ORDER BY timestamp ASC, sequence_id ASC LIMIT 1",
                        (payload.run_id, run["target_temperature_c"]),
                    ).fetchone()
                    connection.execute(
                        "UPDATE runs SET initial_temperature_c = ?, final_temperature_c = ?, target_reached_at = ? "
                        "WHERE run_id = ?",
                        (
                            first_reading["milk_temperature_c"] if first_reading is not None else None,
                            latest_reading["milk_temperature_c"] if latest_reading is not None else None,
                            first_target_reading["timestamp"] if first_target_reading is not None else None,
                            payload.run_id,
                        ),
                    )
                row = connection.execute(
                    "SELECT * FROM readings WHERE reading_id = ?", (reading_id,)
                ).fetchone()
                if row is None:
                    raise RuntimeError("Reading insert was not available for retrieval.")
                result = _reading(row)
        except sqlite3.IntegrityError as error:
            if "readings.device_id, readings.sequence_id" in str(error):
                raise ConflictError(
                    f"Sequence ID {payload.sequence_id} has already been used by device '{payload.device_id}'."
                ) from error
            raise ConflictError("Reading could not be stored because a related record is invalid.") from error
        return result

    def latest_reading(self, device_id: str) -> dict[str, Any]:
        with self.database.connection() as connection:
            self._require_device(connection, device_id)
            row = connection.execute(
                "SELECT * FROM readings WHERE device_id = ? ORDER BY timestamp DESC, sequence_id DESC LIMIT 1",
                (device_id,),
            ).fetchone()
            if row is None:
                raise NotFoundError(f"No readings are available for device '{device_id}'.")
        return _reading(row)

    def list_readings(
        self, device_id: str | None, run_id: str | None, limit: int, offset: int
    ) -> list[dict[str, Any]]:
        filters: list[str] = []
        values: list[Any] = []
        with self.database.connection() as connection:
            if device_id is not None:
                self._require_device(connection, device_id)
                filters.append("device_id = ?")
                values.append(device_id)
            if run_id is not None:
                run = self._require_run(connection, run_id)
                if device_id is not None and run["device_id"] != device_id:
                    raise ConflictError("The supplied device_id does not own the supplied run_id.")
                filters.append("run_id = ?")
                values.append(run_id)
            where = f"WHERE {' AND '.join(filters)}" if filters else ""
            rows = connection.execute(
                f"SELECT * FROM readings {where} ORDER BY timestamp ASC, sequence_id ASC LIMIT ? OFFSET ?",
                (*values, limit, offset),
            ).fetchall()
        return [_reading(row) for row in rows]

    def create_alert(self, payload: AlertCreate) -> dict[str, Any]:
        alert_id = str(uuid.uuid4())
        created_at = _stamp(_now())
        try:
            with self.database.connection() as connection:
                self._require_device(connection, payload.device_id)
                if payload.related_run_id is not None:
                    run = self._require_run(connection, payload.related_run_id)
                    if run["device_id"] != payload.device_id:
                        raise ConflictError("related_run_id belongs to a different device.")
                connection.execute(
                    "INSERT INTO alerts (alert_id, device_id, related_run_id, type, timestamp, severity, explanation, "
                    "status, acknowledged_at, resolved_at, manually_resolved, created_at) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        alert_id,
                        payload.device_id,
                        payload.related_run_id,
                        payload.type,
                        _stamp(payload.timestamp),
                        payload.severity,
                        payload.explanation,
                        payload.status,
                        _stamp(payload.acknowledged_at) if payload.acknowledged_at else None,
                        _stamp(payload.resolved_at) if payload.resolved_at else None,
                        int(payload.manually_resolved),
                        created_at,
                    ),
                )
                row = connection.execute("SELECT * FROM alerts WHERE alert_id = ?", (alert_id,)).fetchone()
                if row is None:
                    raise RuntimeError("Alert insert was not available for retrieval.")
                result = _alert(row)
        except sqlite3.IntegrityError as error:
            raise ConflictError("Alert could not be stored because a related record is invalid.") from error
        return result

    def list_alerts(
        self, device_id: str | None, run_id: str | None, status: str | None, limit: int, offset: int
    ) -> list[dict[str, Any]]:
        filters: list[str] = []
        values: list[Any] = []
        with self.database.connection() as connection:
            if device_id is not None:
                self._require_device(connection, device_id)
                filters.append("device_id = ?")
                values.append(device_id)
            if run_id is not None:
                run = self._require_run(connection, run_id)
                if device_id is not None and run["device_id"] != device_id:
                    raise ConflictError("The supplied device_id does not own the supplied run_id.")
                filters.append("related_run_id = ?")
                values.append(run_id)
            if status is not None:
                filters.append("status = ?")
                values.append(status)
            where = f"WHERE {' AND '.join(filters)}" if filters else ""
            rows = connection.execute(
                f"SELECT * FROM alerts {where} ORDER BY timestamp DESC, alert_id ASC LIMIT ? OFFSET ?",
                (*values, limit, offset),
            ).fetchall()
        return [_alert(row) for row in rows]

    def analytics(self, run_id: str) -> dict[str, Any]:
        run = self.get_run(run_id)
        readings = self.list_readings(None, run_id, 100_000, 0)
        count = len(readings)
        starting = readings[0]["milk_temperature_c"] if readings else None
        latest = readings[-1]["milk_temperature_c"] if readings else None
        duration: float | None = None
        rate: float | None = None
        message: str | None = None
        sufficient = False
        if count < 2:
            message = "At least two timestamped readings are required to calculate cooling duration and rate."
        else:
            elapsed = (readings[-1]["timestamp"] - readings[0]["timestamp"]).total_seconds()
            if elapsed <= 0:
                message = "Readings must span a positive time interval to calculate cooling rate."
            else:
                duration = elapsed
                rate = (starting - latest) / (elapsed / 60) if starting is not None and latest is not None else None
                sufficient = True
        reduction = starting - latest if starting is not None and latest is not None else None
        humidities = [r["humidity_percent"] for r in readings if r["humidity_percent"] is not None]
        avg_humidity = (sum(humidities) / len(humidities)) if humidities else None
        return {
            "run_id": run["run_id"],
            "reading_count": count,
            "sufficient_data": sufficient,
            "message": message,
            "starting_temperature_c": starting,
            "latest_temperature_c": latest,
            "total_temperature_reduction_c": reduction,
            "cooling_duration_seconds": duration,
            "cooling_rate_c_per_minute": rate,
            "average_humidity_percent": avg_humidity,
        }