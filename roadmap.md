# Current request: complete and verify the standalone FastAPI/SQLite backend only; leave all frontend code untouched.

- [x] Build shared demo data, run lifecycle, persistence, alert evaluation, and cooling calculations.
- [x] Build responsive navigation and all seven dashboard views plus run details.
- [x] Re-run current tests and complete baseline browser verification: seven pages, 66-second run/13 updates, persistence, CSV export, and 375/768/1366px layouts.
- [ ] Fix the confirmed scenario-switching counter reset defect and verify alert acknowledgement/resolution without changing alert thresholds or rules.
- [ ] Add only the requested DEMO/LIVE HTTP selector, connection test, connected/disconnected/connecting/stale states, and preserve DEMO records when switching.
- [x] Implement and verify the backend-only FastAPI/SQLite service, requested endpoints, validation, run/alert persistence, analytics, local startup, documentation, and 20 automated tests; keep the frontend unconnected.
- [ ] Connect LIVE mode to backend readings, runs, and alerts; prevent duplicate polling/readings and verify refresh persistence and error handling.
- [ ] Prepare configurable ESP32 firmware and setup guidance with safe local relay behavior; document unverified pins and hardware-dependent checks.
- [ ] Preserve current analytics; document prediction/anomaly validation as pending until real historical data is available.
- [ ] Complete focused frontend/backend tests, build checks, and installation/startup instructions for the existing project.
- [x] Review and commit the backend-only changes while preserving history; report implementation, test, hardware-dependent, and data-dependent statuses accurately.
