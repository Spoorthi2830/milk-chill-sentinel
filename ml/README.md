# SmartChill Analytics & Machine Learning Preparation

This directory organizes historical cooling-performance analysis and an experimental **Isolation Forest** anomaly-detection workflow for real recorded SmartChill data.

> [!IMPORTANT]
> **No ML model is trained or validated in this repository.** Real physical sensor datasets have not been collected yet, and simulated DEMO readings (`DEMO_SIMULATED`) are explicitly rejected by [pipeline.py](pipeline.py) so synthetic curves are never reported as hardware validation.

## Data Format

`pipeline.py` reads directly from the SQLite database (`backend/data/smartchill.sqlite3`, tables `runs` and `readings`) or from LIVE dashboard CSV exports (`data_source == "LIVE_BACKEND"`). Extracted feature columns per consecutive reading pair within the same run:

- `milk_temperature_c`
- `hot_side_temperature_c`
- `ambient_temperature_c`
- `current_a`
- `cooling_on` (`1.0` / `0.0`)
- `delta_milk_temp_c` (`previous - current`)
- `dt_seconds`
- `cooling_rate_c_per_min`
- `hot_ambient_delta_c` (`hot_side - ambient`)

## Collecting Training Data & Validation Steps

1. Run the FastAPI backend + ESP32 hardware in **LIVE** mode across multiple full cooling sessions (normal cooling, compressor off/idle, and controlled fault/stalled-cooling tests).
2. Label anomaly intervals in a separate ground-truth dataset (`1 = anomaly`, `0 = normal`).
3. Install optional ML packages in a Python environment:
   ```sh
   python -m pip install -r ml/requirements.txt
   ```
4. Run the pipeline against your recorded SQLite database:
   ```sh
   python ml/pipeline.py --db backend/data/smartchill.sqlite3 --min-samples 100
   ```
5. Evaluate with `compute_classification_metrics(y_true, y_pred)` to measure **precision**, **recall**, **F1-score**, and **false-positive rate** on held-out labelled runs before integrating model outputs into the dashboard or backend.

## Tests

From the repository root using the backend virtual environment:

```sh
backend\.venv\Scripts\python.exe -m pytest ml\tests\test_pipeline.py -v
```
