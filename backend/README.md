# SmartChill FastAPI + SQLite backend

This is a separate local service for persistent device registration, sensor readings, cooling runs, alerts, and basic run analytics. It does not generate readings, run the dashboard's alert rules, provide machine-learning predictions, or change the frontend.

## Requirements

- Python 3.10 or newer (tested with Python 3.13).
- `pip` and a virtual-environment module.

## Install and configure

From the project root:

```sh
cd backend
python3 -m venv .venv
```

Activate the environment:

```sh
# macOS / Linux
source .venv/bin/activate

# Windows PowerShell
# .venv\Scripts\Activate.ps1
```

Install the service and test dependencies:

```sh
python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
```

Optional environment settings:

| Variable | Default | Purpose |
| --- | --- | --- |
| `SMARTCHILL_DB_PATH` | `backend/data/smartchill.sqlite3` | SQLite file path; relative overrides resolve from the current directory. |
| `SMARTCHILL_ALLOWED_ORIGINS` | `http://localhost:8080,http://127.0.0.1:8080` | Comma-separated browser origins permitted by CORS. |

For example, set the database location before starting:

```sh
# macOS / Linux
export SMARTCHILL_DB_PATH="$PWD/data/smartchill.sqlite3"

# Windows PowerShell
# $env:SMARTCHILL_DB_PATH = "$PWD\data\smartchill.sqlite3"
```

The database and tables are created automatically when the app starts. To initialize without running the service:

```sh
python -m app.init_db
```

## Start and inspect the API

Run the development server from `backend/`:

```sh
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The default bind is local-only. Open the interactive API documentation at <http://127.0.0.1:8000/docs> or the OpenAPI document at <http://127.0.0.1:8000/openapi.json>.

Check health:

```sh
curl http://127.0.0.1:8000/api/health
```

## Register a device and post a reading

Devices must be registered before they can submit data. A run is optional for a reading; when provided, it must belong to that device and still be running.

```sh
curl -X POST http://127.0.0.1:8000/api/devices \
  -H 'Content-Type: application/json' \
  -d '{"device_id":"milk-chiller-01","name":"Lab prototype","configuration":{"firmware_version":"prototype"}}'

curl -X POST http://127.0.0.1:8000/api/runs/start \
  -H 'Content-Type: application/json' \
  -d '{"device_id":"milk-chiller-01","run_id":"RUN-001","target_temperature_c":13.0}'

curl -X POST http://127.0.0.1:8000/api/readings \
  -H 'Content-Type: application/json' \
  -d '{"device_id":"milk-chiller-01","run_id":"RUN-001","sequence_id":12,"timestamp":"2026-11-30T12:30:00Z","milk_temperature_c":18.6,"hot_side_temperature_c":42.3,"ambient_temperature_c":28.4,"current_a":4.1,"cooling_on":true}'

curl 'http://127.0.0.1:8000/api/readings/latest?device_id=milk-chiller-01'
```

## API endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service and SQLite health. |
| POST / GET | `/api/devices` | Register a device and list registered devices. |
| POST | `/api/readings` | Validate and persist a sensor reading. |
| GET | `/api/readings/latest?device_id=...` | Latest reading for a registered device. |
| GET | `/api/readings` | Read history; optional `device_id`, `run_id`, `limit`, and `offset`. |
| POST | `/api/runs/start` | Start a unique run for a registered device. |
| POST | `/api/runs/{run_id}/stop` | Stop a run; defaults to `ABORTED`, or submit `{"status":"COMPLETED"}` / `{"status":"FAULT"}`. |
| GET | `/api/runs` | List runs; optional device, status, limit, and offset filters. |
| GET | `/api/runs/{run_id}` | Retrieve run state and reading count. |
| GET | `/api/runs/{run_id}/readings` | Retrieve timestamp-ordered readings for a run. |
| POST | `/api/alerts` | Persist an alert using the existing dashboard alert type names. |
| GET | `/api/alerts` | Retrieve alerts; optional device, run, status, limit, and offset filters. |
| GET | `/api/analytics/{run_id}` | Calculate temperature reduction and rate from recorded timestamps. |

Unknown devices and runs return `404`; duplicate device or sequence IDs and invalid run transitions return `409`; malformed or missing fields return `422`. Database failures return a generic `503` without exposing SQLite details.

## Data validation and units

- IDs use 1–64 ASCII letters, digits, dots, underscores, or hyphens; the first character must be a letter or digit.
- `sequence_id` is a non-negative integer and unique across all readings for one device.
- `timestamp` must be an ISO 8601 date-time containing a timezone (`Z` or an offset); it is normalized to UTC.
- Temperatures are finite JSON numbers in degrees Celsius (`°C`); numeric strings are rejected. No milk-safety, alert, or operating threshold is imposed by the backend.
- `current_a` is a finite non-negative value in amperes (`A`); `cooling_on` must be a JSON boolean.
- Extra fields, invalid numbers, missing values, naive timestamps, unregistered devices, unknown runs, cross-device run assignments, and readings posted to stopped runs are rejected.
- The first stored reading populates a run's initial temperature; each later reading updates the latest temperature. `target_reached_at` records the first ingested reading at or below that run's configured target.
- Cooling rate is [0m[0mcalculated only when at least two readings span a positive interval. Values are derived from measurements and timestamps in SQLite; no missing data is synthesized.

## Storage, access, and ESP32 boundary

The default database file is `backend/data/smartchill.sqlite3`. Tables are `devices`, `runs`, `readings`, and `alerts`, with foreign keys, checks, indexes, and a per-device single-active-run constraint. Data remains after application restarts.

The service has no authentication and is intended for a trusted local prototype. Keep the default `127.0.0.1` bind for local use. An ESP32 on the same trusted LAN would require a deliberate LAN bind (for example `--host 0.0.0.0`) and the host computer's LAN address; do not expose this unauthenticated service to the public internet. Production hardware deployment needs an authenticated transport and deployment security review.

The current dashboard adapter is unchanged and requests `/api/v1/chiller/readings/latest`, expecting camelCase fields and a millisecond timestamp. This backend provides the specified `/api/readings/latest?device_id=...` endpoint with snake_case fields and an ISO timestamp. A later LIVE-mode integration must update the adapter or add an explicit translation layer; no frontend-to-backend connection is claimed here. The ESP32 should register its device, start a run when appropriate, then POST each validated reading with a monotonically increasing per-device sequence ID.

## Tests

From `backend/` with the virtual environment active:

```sh
python -m pytest -q
```

The automated suite exercises API startup, health and database creation, device/run lifecycle, valid and invalid readings, device/run association, duplicate sequences, history/latest retrieval, alerts, analytics, pagination, safe database errors, and persistence across application restarts. No physical device is required.