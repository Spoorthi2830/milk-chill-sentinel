import csv
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import tempfile
import unittest

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
BACKEND_ROOT = PROJECT_ROOT.parent / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.crud import Repository
from app.database import Database
from app.schemas import DeviceCreate, RunStart, SensorReadingCreate
from pipeline import (
    ReadingRecord,
    build_feature_rows,
    compute_classification_metrics,
    load_live_readings_from_csv,
    load_readings_from_sqlite,
    run_isolation_forest_workflow,
    summarize_runs_from_sqlite,
)


class MlPipelineTests(unittest.TestCase):
    def _create_sample_db(self, db_path: Path) -> None:
        db = Database(db_path)
        db.initialize()
        repo = Repository(db)
        repo.register_device(DeviceCreate(device_id="milk-chiller-01", name="Lab"))
        run_info = repo.create_run(RunStart(device_id="milk-chiller-01", run_id="RUN-100", target_temperature_c=13.0))

        start = run_info["started_at"]
        temps = [18.0, 17.0, 16.0, 15.0, 14.0, 13.5, 13.0]
        for idx, temp in enumerate(temps):
            repo.create_reading(
                SensorReadingCreate(
                    device_id="milk-chiller-01",
                    run_id="RUN-100",
                    sequence_id=idx + 1,
                    timestamp=start + timedelta(minutes=idx),
                    milk_temperature_c=temp,
                    hot_side_temperature_c=38.0,
                    ambient_temperature_c=24.0,
                    current_a=4.0,
                    cooling_on=True,
                )
            )

    def test_sqlite_loading_and_run_summary(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "test.sqlite3"
            self._create_sample_db(db_path)

            readings = load_readings_from_sqlite(db_path)
            self.assertEqual(len(readings), 7)

            summaries = summarize_runs_from_sqlite(db_path)
            self.assertEqual(len(summaries), 1)
            run = summaries[0]
            self.assertEqual(run.run_id, "RUN-100")
            self.assertAlmostEqual(run.temperature_reduction_c or 0.0, 5.0)
            self.assertAlmostEqual(run.actual_minutes_to_target or 0.0, 6.0)
            self.assertIsNotNone(run.midpoint_predicted_minutes_to_target)
            self.assertIsNotNone(run.prediction_error_minutes)

            features = build_feature_rows(readings)
            self.assertEqual(len(features), 6)
            self.assertIn("cooling_rate_c_per_min", features[0])

    def test_csv_loader_rejects_demo_rows(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            csv_path = Path(tmp) / "demo.csv"
            with csv_path.open("w", encoding="utf-8", newline="") as handle:
                writer = csv.writer(handle)
                writer.writerow(
                    [
                        "data_source",
                        "run_id",
                        "timestamp_utc",
                        "milk_temperature_c",
                        "hot_side_temperature_c",
                        "ambient_temperature_c",
                        "current_draw_a",
                        "cooling_on",
                        "sensor_connected",
                        "communication_connected",
                    ]
                )
                writer.writerow(
                    ["DEMO_SIMULATED", "RUN-1", "2026-12-01T10:00:00Z", "8.0", "34.0", "19.0", "4.1", "true", "true", "true"]
                )
            with self.assertRaises(ValueError):
                load_live_readings_from_csv(csv_path)

    def test_isolation_forest_refuses_insufficient_real_data(self) -> None:
        now = datetime(2026, 12, 1, 10, 0, 0, tzinfo=timezone.utc)
        rows = [
            ReadingRecord("RUN-1", "dev-1", now, 18.0, 35.0, 24.0, 4.0, True),
            ReadingRecord("RUN-1", "dev-1", now + timedelta(seconds=5), 17.9, 35.1, 24.0, 4.0, True),
        ]
        result = run_isolation_forest_workflow(build_feature_rows(rows), min_samples=100)
        self.assertEqual(result["status"], "insufficient_real_data")
        self.assertFalse(result["validated"])

    def test_classification_metrics_calculation(self) -> None:
        metrics = compute_classification_metrics([1, 1, 0, 0], [1, 0, 1, 0])
        self.assertAlmostEqual(metrics["precision"], 0.5)
        self.assertAlmostEqual(metrics["recall"], 0.5)
        self.assertAlmostEqual(metrics["f1_score"], 0.5)
        self.assertAlmostEqual(metrics["false_positive_rate"], 0.5)


if __name__ == "__main__":
    unittest.main()
