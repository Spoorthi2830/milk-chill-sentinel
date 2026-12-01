# SmartChill backend-only delivery

## Goal
Implement and verify the requested standalone FastAPI and SQLite service without touching the seven-page frontend, simulator, alert rules, styling, or API adapter.

## Work
1. Add an isolated `backend/` package with configuration, SQLite persistence, Pydantic schemas, device/run/reading/alert endpoints, and run analytics.
2. Add automated API, validation, duplicate handling, lifecycle, persistence, alert, analytics, and error tests; document installation and ESP32 connection boundaries.
3. Run the full backend suite, start the production server, verify health/docs and real API flows, restart it to confirm persistence, then review changed paths and commit.

## Technical details
- Use SQLite with foreign keys, indexes, unique per-device sequence IDs, explicit device registration, and no generated sensor readings or invented alert thresholds.
- Keep the existing frontend and its API adapter unchanged; document the adapter path and data-shape compatibility needed for a later integration.
- Bind the service to localhost by default and document that unauthenticated prototype endpoints must not be exposed publicly.
