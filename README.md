# SmartChill Monitor — Smart Milk Chiller Dashboard & Backend

AIoT prototype for monitoring milk cooling telemetry, detecting abnormal cooling trends, managing cooling runs, and storing real sensor readings in SQLite via a standalone FastAPI backend.

## Architecture

```text
DS18B20 (GPIO 5) + DHT11 (GPIO 4) + Relay (GPIO 26, active LOW) + LCD (SDA 21, SCL 22, 0x27)
        │
        ▼ (local 5.0°C ON / 4.0°C OFF cooling control; never depends on Wi-Fi)
   ESP32 Firmware  (firmware/smartchill_esp32/)
        │  Wi-Fi HTTP POST (/api/devices, /api/readings)
        ▼
  Python FastAPI   (backend/app/)
        │  SQLite (backend/data/smartchill.sqlite3)
        ▼
  TanStack / React Dashboard  (src/)
   ├── DEMO MODE: local 5s simulator + localStorage (smart-milk-chiller-demo-v1)
   └── LIVE HTTP: FastAPI DTO adapter (src/lib/chiller/api.ts)
```

Offline historical analysis and experimental Isolation Forest preparation live in `ml/`.

## Dashboard Pages

1. **Overview** (`/`) — Current milk temperature, KPI cards, cooling trend chart, recent alerts, active run summary, and cooling performance.
2. **Live Monitoring** (`/live`) — Real-time charts for milk temperature, ambient temperature, relative humidity (plus optional hot-side/current channels when reported), cooling ON/OFF state, sensor freshness, and latest samples.
3. **Run Management** (`/runs`) — Start/stop runs (enforcing one active run per device), run records table, and links to **Run Details** (`/runs/$runId`).
4. **Analytics & Prediction** (`/analytics`) — Average/recent cooling rate, total reduction, duration, and linear time-to-target estimate (`Prediction unavailable` when `< 6` valid samples or non-positive rate).
5. **Alerts & Warnings** (`/alerts`) — Preserves the 6°C demo warning threshold, 6-reading trend window, 2-window failure/recovery confirmation, 20s sensor timeout, hot-side overheating, sensor fault, and communication failure alerts. Interactive acknowledge/resolve is active in DEMO mode; LIVE mode displays backend alerts from SQLite (`POST`/`GET /api/alerts`).
6. **Cooling History** (`/history`) — Search, status/date filters, run detail links, and CSV export (`data_source` column separates `DEMO_SIMULATED` from `LIVE_BACKEND`).
7. **Device & Settings** (`/settings`) — DEMO/LIVE mode switch, FastAPI base URL (`http://127.0.0.1:8000`), **Test connection** button, and configurable device ID, target temperature, warning threshold, cooling failure threshold, sensor timeout, and update interval.

> [!NOTE]
> The `6.0°C` demonstration warning threshold and `4.0°C` default UI target (earlier prototype notes also referenced `12–15°C`) are configurable prototype limits, not validated food-safety or refrigeration operating setpoints.

## Local Setup & Run Commands

### 1. Frontend (Node.js 20+ / npm)

```sh
npm install
npm run dev
```

Production build & preview:

```sh
npm run build
npm run preview
```

### 2. Backend (Python 3.10+ + SQLite)

From `backend/`:

```sh
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

python -m pip install --upgrade pip
python -m pip install -r requirements-dev.txt
```

Initialize SQLite explicitly (optional; the FastAPI app also initializes tables on startup):

```sh
python -m app.init_db
```

Start the FastAPI server (from `backend/`):

```sh
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Environment variables (optional):
- `SMARTCHILL_DB_PATH` — SQLite path (default `backend/data/smartchill.sqlite3`).
- `SMARTCHILL_ALLOWED_ORIGINS` — Comma-separated CORS origins (default `http://localhost:8080,http://127.0.0.1:8080,http://localhost:5173,http://127.0.0.1:5173`).

Interactive API docs: <http://127.0.0.1:8000/docs> — see [backend/README.md](backend/README.md) for full endpoint schemas and validation rules.

### 3. Using DEMO Mode vs LIVE Mode

- **DEMO MODE**: Active by default. Use the header scenario selector (`Normal cooling`, `Slow cooling`, `Temperature rise`, `Sensor disconnected`, `Communication failure`, `Cooling recovery`) to exercise alert rules. State persists in browser `localStorage`.
- **LIVE HTTP**: Open **Device & settings** (`/settings`), enter the backend URL (`http://127.0.0.1:8000`), click **Test connection**, and switch to **LIVE HTTP** (or use the header mode selector). DEMO records are never shown or stored as LIVE data.

### 4. ESP32 Firmware & Hardware Setup

See [firmware/README.md](firmware/README.md) and [firmware/smartchill_esp32/config.h](firmware/smartchill_esp32/config.h).
- Verified ESP32 Dev Module connections: DS18B20 (`GPIO 5`), DHT11 (`GPIO 4`), active-LOW relay (`GPIO 26`), 16x2 I2C LCD `0x27` (`SDA 21`, `SCL 22`).
- Local autonomous hysteresis (`> 5.0°C` ON, `<= 4.0°C` OFF, retain previous state between `4.0°C` and `5.0°C`, OFF on invalid DS18B20) runs independently of Wi-Fi and the dashboard.
- **Compilation status**: Neither `arduino-cli` nor `PlatformIO` is installed in this environment, so compile/flash (`pio run -t upload` or Arduino IDE) must be executed on your workstation with the hardware connected.

### 5. Analytics & ML Preparation

See [ml/README.md](ml/README.md) and [ml/pipeline.py](ml/pipeline.py).
- **ML limitation**: No Isolation Forest model is trained or validated in this repository because real labelled hardware datasets have not yet been collected.

## Testing Commands

```sh
# Frontend unit, routing, adapter, and UI tests
npm test

# TypeScript check & ESLint
npx tsc --noEmit
npm run lint

# Backend API, validation, persistence, and ML pipeline tests
backend\.venv\Scripts\python.exe -m pytest backend\tests ml\tests -v
```

## Troubleshooting

- **LIVE mode shows "Backend disconnected"**: Verify `uvicorn app.main:app --host 127.0.0.1 --port 8000` is running from `backend/` and check `SMARTCHILL_ALLOWED_ORIGINS` if running Vite on a custom port.
- **LIVE mode shows "LIVE sensor data is stale"**: No reading has been posted to `POST /api/readings` for the selected `device_id` within `sensorTimeoutSeconds` (default 20s).
- **409 Conflict on `POST /api/readings`**: Either `sequence_id` was already used for that `device_id` or the referenced `run_id` is not `RUNNING`.
- **422 Unprocessable Entity on `POST /api/readings`**: Ensure `timestamp` includes a timezone (`Z` or `+00:00`), numbers are finite JSON numbers (not strings), and `cooling_on` is a JSON boolean.

## Remaining Limitations

- Physical ESP32 hardware wiring, sensor drivers, and firmware compilation/flashing have not been executed (no ESP32 toolchain or physical hardware connected).
- Backend alert endpoints support creation and listing (`POST`/`GET /api/alerts`); alert acknowledgement and resolution are not persisted on the backend.
- Isolation Forest anomaly detection has not been trained or validated against real hardware runs.
