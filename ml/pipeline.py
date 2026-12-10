"""Historical cooling analysis and experimental Isolation Forest workflow.

This module prepares real recorded readings from the SmartChill SQLite
database (or LIVE CSV exports) for cooling-performance analysis and optional
Isolation Forest anomaly detection. It refuses to treat DEMO_SIMULATED rows
as real sensor measurements and does not claim trained/validated ML models
without sufficient real labelled hardware data.
"""

from __future__ import annotations

import argparse
import csv
import json
import sqlite3
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Sequence


DEFAULT_MIN_TRAINING_SAMPLES = 100

FEATURE_COLUMNS = (
    "milk_temperature_c",
    "ambient_temperature_c",
    "humidity_percent",
    "cooling_on",
    "delta_milk_temp_c",
    "dt_seconds",
    "cooling_rate_c_per_min",
)


@dataclass(frozen=True)
class ReadingRecord:
    run_id: str | None
    device_id: str
    timestamp: datetime
    milk_temperature_c: float
    ambient_temperature_c: float
    humidity_percent: float | None
    hot_side_temperature_c: float | None
    current_a: float | None
    cooling_on: bool


@dataclass(frozen=True)
class RunSummary:
    run_id: str
    device_id: str
    status: str
    reading_count: int
    target_temperature_c: float
    initial_temperature_c: float | None
    final_temperature_c: float | None
    temperature_reduction_c: float | None
    duration_minutes: float | None
    average_cooling_rate_c_per_min: float | None
    actual_minutes_to_target: float | None
    midpoint_predicted_minutes_to_target: float | None
    prediction_error_minutes: float | None


def _parse_iso_utc(raw: str) -> datetime:
    return datetime.fromisoformat(raw.replace("Z", "+00:00"))


def load_readings_from_sqlite(db_path: str | Path, device_id: str | None = None) -> list[ReadingRecord]:
    """Load persisted sensor readings from the SmartChill SQLite database."""
    path = Path(db_path)
    if not path.exists():
        raise FileNotFoundError(f"SQLite database not found: {path}")

    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    try:
        query = (
            "SELECT run_id, device_id, timestamp, milk_temperature_c, hot_side_temperature_c, "
            "ambient_temperature_c, humidity_percent, current_a, cooling_on FROM readings"
        )
        params: tuple[Any, ...] = ()
        if device_id:
            query += " WHERE device_id = ?"
            params = (device_id,)
        query += " ORDER BY timestamp ASC, sequence_id ASC"
        rows = connection.execute(query, params).fetchall()
    finally:
        connection.close()

    return [
        ReadingRecord(
            run_id=row["run_id"],
            device_id=row["device_id"],
            timestamp=_parse_iso_utc(row["timestamp"]),
            milk_temperature_c=float(row["milk_temperature_c"]),
            ambient_temperature_c=float(row["ambient_temperature_c"]),
            humidity_percent=float(row["humidity_percent"]) if row["humidity_percent"] is not None else None,
            hot_side_temperature_c=float(row["hot_side_temperature_c"]) if row["hot_side_temperature_c"] is not None else None,
            current_a=float(row["current_a"]) if row["current_a"] is not None else None,
            cooling_on=bool(row["cooling_on"]),
        )
        for row in rows
    ]


def load_live_readings_from_csv(csv_path: str | Path, device_id: str = "unknown") -> list[ReadingRecord]:
    """Load LIVE_BACKEND readings from an exported dashboard CSV, rejecting DEMO rows."""
    path = Path(csv_path)
    records: list[ReadingRecord] = []
    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            source = (row.get("data_source") or "").strip()
            if source == "DEMO_SIMULATED":
                raise ValueError("Refusing to ingest DEMO_SIMULATED rows as real training data.")
            if source and source != "LIVE_BACKEND":
                raise ValueError(f"Unsupported data_source value: {source}")
            if row.get("sensor_connected", "true").lower() == "false":
                continue
            records.append(
                ReadingRecord(
                    run_id=row.get("run_id") or None,
                    device_id=device_id,
                    timestamp=_parse_iso_utc(row["timestamp_utc"]),
                    milk_temperature_c=float(row["milk_temperature_c"]),
                    ambient_temperature_c=float(row["ambient_temperature_c"]),
                    humidity_percent=float(row["humidity_percent"]) if row.get("humidity_percent") else None,
                    hot_side_temperature_c=float(row["hot_side_temperature_c"]) if row.get("hot_side_temperature_c") else None,
                    current_a=float(row["current_draw_a"]) if row.get("current_draw_a") else None,
                    cooling_on=row["cooling_on"].strip().lower() == "true",
                )
            )
    records.sort(key=lambda item: item.timestamp)
    return records


def summarize_runs_from_sqlite(db_path: str | Path) -> list[RunSummary]:
    """Compute historical cooling metrics and predicted-vs-actual comparisons for recorded runs."""
    path = Path(db_path)
    if not path.exists():
        raise FileNotFoundError(f"SQLite database not found: {path}")

    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    try:
        runs = connection.execute("SELECT * FROM runs ORDER BY started_at DESC").fetchall()
        summaries: list[RunSummary] = []
        for run in runs:
            rows = connection.execute(
                "SELECT * FROM readings WHERE run_id = ? ORDER BY timestamp ASC, sequence_id ASC",
                (run["run_id"],),
            ).fetchall()
            count = len(rows)
            if count == 0:
                summaries.append(
                    RunSummary(
                        run_id=run["run_id"],
                        device_id=run["device_id"],
                        status=run["status"],
                        reading_count=0,
                        target_temperature_c=float(run["target_temperature_c"]),
                        initial_temperature_c=None,
                        final_temperature_c=None,
                        temperature_reduction_c=None,
                        duration_minutes=None,
                        average_cooling_rate_c_per_min=None,
                        actual_minutes_to_target=None,
                        midpoint_predicted_minutes_to_target=None,
                        prediction_error_minutes=None,
                    )
                )
                continue

            start_ts = _parse_iso_utc(run["started_at"])
            first_ts = _parse_iso_utc(rows[0]["timestamp"])
            last_ts = _parse_iso_utc(rows[-1]["timestamp"])
            baseline_ts = start_ts if first_ts >= start_ts else first_ts
            initial_temp = float(rows[0]["milk_temperature_c"])
            final_temp = float(rows[-1]["milk_temperature_c"])
            target_temp = float(run["target_temperature_c"])
            reduction = initial_temp - final_temp
            elapsed_min = (last_ts - first_ts).total_seconds() / 60.0
            rate = (reduction / elapsed_min) if elapsed_min > 0 else None

            actual_min_to_target: float | None = None
            for row in rows:
                if float(row["milk_temperature_c"]) <= target_temp:
                    actual_min_to_target = (_parse_iso_utc(row["timestamp"]) - baseline_ts).total_seconds() / 60.0
                    break

            # Evaluate a linear forecast made after the first 6 readings (if cooling > 0)
            midpoint_predicted: float | None = None
            prediction_error: float | None = None
            if count >= 6:
                sample = rows[:6]
                sample_elapsed = (_parse_iso_utc(sample[-1]["timestamp"]) - _parse_iso_utc(sample[0]["timestamp"])).total_seconds() / 60.0
                if sample_elapsed > 0:
                    sample_rate = (float(sample[0]["milk_temperature_c"]) - float(sample[-1]["milk_temperature_c"])) / sample_elapsed
                    sample_last_temp = float(sample[-1]["milk_temperature_c"])
                    if sample_rate > 0 and sample_last_temp > target_temp:
                        elapsed_until_sample = (_parse_iso_utc(sample[-1]["timestamp"]) - baseline_ts).total_seconds() / 60.0
                        midpoint_predicted = elapsed_until_sample + (sample_last_temp - target_temp) / sample_rate
                        if actual_min_to_target is not None:
                            prediction_error = midpoint_predicted - actual_min_to_target

            summaries.append(
                RunSummary(
                    run_id=run["run_id"],
                    device_id=run["device_id"],
                    status=run["status"],
                    reading_count=count,
                    target_temperature_c=target_temp,
                    initial_temperature_c=initial_temp,
                    final_temperature_c=final_temp,
                    temperature_reduction_c=reduction,
                    duration_minutes=elapsed_min if elapsed_min > 0 else None,
                    average_cooling_rate_c_per_min=rate,
                    actual_minutes_to_target=actual_min_to_target,
                    midpoint_predicted_minutes_to_target=midpoint_predicted,
                    prediction_error_minutes=prediction_error,
                )
            )
    finally:
        connection.close()
    return summaries


def build_feature_rows(readings: Sequence[ReadingRecord]) -> list[dict[str, float]]:
    """Extract consecutive telemetry feature dictionaries for anomaly modeling."""
    if len(readings) < 2:
        return []
    ordered = sorted(readings, key=lambda r: r.timestamp)
    features: list[dict[str, float]] = []
    for prev, curr in zip(ordered, ordered[1:]):
        if prev.run_id != curr.run_id:
            continue
        dt_seconds = (curr.timestamp - prev.timestamp).total_seconds()
        if dt_seconds <= 0:
            continue
        delta_milk = prev.milk_temperature_c - curr.milk_temperature_c
        cooling_rate = delta_milk / (dt_seconds / 60.0)
        if curr.humidity_percent is None:
            continue
        features.append(
            {
                "milk_temperature_c": curr.milk_temperature_c,
                "ambient_temperature_c": curr.ambient_temperature_c,
                "humidity_percent": curr.humidity_percent,
                "cooling_on": 1.0 if curr.cooling_on else 0.0,
                "delta_milk_temp_c": delta_milk,
                "dt_seconds": dt_seconds,
                "cooling_rate_c_per_min": cooling_rate,
            }
        )
    return features


def compute_classification_metrics(y_true: Sequence[int], y_pred: Sequence[int]) -> dict[str, float]:
    """Compute precision, recall, F1-score, and false-positive rate (1 = anomaly, 0 = normal)."""
    if len(y_true) != len(y_pred) or not y_true:
        raise ValueError("y_true and y_pred must have matching non-zero length.")
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)

    precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    return {
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "false_positive_rate": round(fpr, 4),
    }


def run_isolation_forest_workflow(
    features: Sequence[dict[str, float]],
    *,
    min_samples: int = DEFAULT_MIN_TRAINING_SAMPLES,
    contamination: float = 0.05,
    model_output_path: str | Path | None = None,
) -> dict[str, Any]:
    """Train an experimental Isolation Forest only when real samples meet min_samples."""
    if len(features) < min_samples:
        return {
            "status": "insufficient_real_data",
            "validated": False,
            "feature_rows": len(features),
            "required_min_samples": min_samples,
            "message": (
                f"Only {len(features)} real feature rows available; at least {min_samples} "
                "real hardware samples are required before fitting an experimental Isolation Forest."
            ),
        }

    try:
        import joblib
        from sklearn.ensemble import IsolationForest
    except ImportError as error:
        return {
            "status": "ml_dependencies_missing",
            "validated": False,
            "feature_rows": len(features),
            "message": f"Optional ML dependencies not installed ({error}). Install ml/requirements.txt.",
        }

    matrix = [[row[col] for col in FEATURE_COLUMNS] for row in features]
    model = IsolationForest(contamination=contamination, random_state=42)
    raw_preds = model.fit_predict(matrix)
    anomalies = sum(1 for pred in raw_preds if pred == -1)

    if model_output_path is not None:
        out_path = Path(model_output_path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump({"model": model, "features": FEATURE_COLUMNS, "version": "experimental-v1"}, out_path)

    return {
        "status": "experimental_unvalidated",
        "validated": False,
        "feature_rows": len(features),
        "flagged_anomalies": anomalies,
        "message": "Experimental Isolation Forest fitted on unlabelled real data; labelled evaluation is still required.",
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="SmartChill historical analysis & experimental ML pipeline.")
    parser.add_argument("--db", default="backend/data/smartchill.sqlite3", help="Path to SQLite database.")
    parser.add_argument("--device-id", default=None, help="Optional device_id filter.")
    parser.add_argument("--min-samples", type=int, default=DEFAULT_MIN_TRAINING_SAMPLES)
    parser.add_argument("--save-model", default=None, help="Optional output path for joblib artifact.")
    args = parser.parse_args(argv)

    readings = load_readings_from_sqlite(args.db, args.device_id)
    runs = summarize_runs_from_sqlite(args.db)
    features = build_feature_rows(readings)
    ml_result = run_isolation_forest_workflow(
        features,
        min_samples=args.min_samples,
        model_output_path=args.save_model,
    )
    report = {
        "database": str(args.db),
        "reading_count": len(readings),
        "run_count": len(runs),
        "runs": [asdict(run) for run in runs],
        "ml_workflow": ml_result,
    }
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
