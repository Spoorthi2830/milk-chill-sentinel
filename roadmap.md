# Current request: integrate the existing dashboard with the standalone FastAPI/SQLite service without redesigning either layer.

- [x] Inspect the existing frontend adapter, dashboard state, backend endpoints/schemas, and operating constraints.
- [x] Add configurable DEMO/LIVE selection, API URL, health check, and explicit connected/disconnected/stale feedback.
- [x] Translate backend readings, runs, and alerts without storing or displaying demo records as LIVE data.
- [x] Connect LIVE run start/stop, history, refresh persistence, and run-detail retrieval.
- [x] Preserve DEMO simulation, local persistence, alert thresholds, trend rules, and CSV export.
- [x] Verify endpoint behavior with an isolated local SQLite database, including empty data and backend disconnection.
- [x] Run frontend and backend suites, production build, route rendering, mode switching, run lifecycle, and CSV export checks.
- [ ] Keep changes local on `smartchill-completion` pending user review (do not commit/push).

## Existing / hardware-dependent work
- [x] Fix the previously identified DEMO scenario-switch trend-counter reset without changing alert rules.
- [x] Prepare configurable ESP32 firmware and hardware setup guidance (`firmware/`); physical GPIO wiring, sensor models, and flashing remain unverified without hardware.
- [x] Prepare historical-data analysis and Isolation Forest workflow (`ml/`); training and validation require real labelled hardware readings.
