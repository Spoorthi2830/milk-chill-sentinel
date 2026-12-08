# Current request: integrate the existing dashboard with the standalone FastAPI/SQLite service without redesigning either layer.

- [x] Inspect the existing frontend adapter, dashboard state, backend endpoints/schemas, and operating constraints.
- [ ] Add configurable DEMO/LIVE selection, API URL, health check, and explicit connected/disconnected/stale feedback.
- [ ] Translate backend readings, runs, and alerts without storing or displaying demo records as LIVE data.
- [ ] Connect LIVE run start/stop, history, refresh persistence, and run-detail retrieval.
- [ ] Preserve DEMO simulation, local persistence, alert thresholds, trend rules, and CSV export.
- [ ] Verify endpoint behavior with an isolated local SQLite database, including empty data and backend disconnection.
- [ ] Run frontend and backend suites, production build, seven-page navigation, mode switching, run lifecycle, CSV, and responsive browser checks.
- [ ] Commit the integration changes and report exact test results and limitations.

## Existing out-of-scope work
- [ ] Fix the previously identified DEMO scenario-switch trend-counter reset without changing alert rules.
- [ ] Build ESP32 firmware and hardware setup guidance; hardware pins and physical behavior remain unverified.
- [ ] Validate forecasts/anomaly detection against real historical readings.
