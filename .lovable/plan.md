# SmartChill completion plan

## Goal
Finish the existing prototype in the order from the uploaded brief, preserving its seven pages, alert behavior, and clear separation between demonstration and real measurements.

## Work
1. Re-run the existing tests and production build, then verify the actual dashboard in a browser: all seven pages, a 60-second run with 12 updates, run controls, elapsed time, navigation and refresh persistence, all simulation/alert paths, charts, history and CSV, and mobile/tablet/desktop layouts. Fix only reproduced defects.
2. Complete dashboard gaps: DEMO/LIVE HTTP selection with connection, stale-data, and error states; non-repeating alert notifications and optional user-enabled sound; and a printable Run Performance Report.
3. Add a separate FastAPI/SQLite service with the requested API, validated sensor contract, persistence, and automated tests. Integrate the dashboard through its existing adapter while preserving DEMO MODE; verify against a running local backend when available.
4. Add configurable ESP32 firmware and wiring guidance without asserting unverified pin assignments or physical tests. Add a historical-data cooling-prediction pipeline and Isolation Forest workflow without training claims absent real readings. Complete rule-based early-warning explanations.
5. Add setup/testing documentation, run the available automated checks, review and commit the changes, and report completed, tested, pending, and hardware-dependent work honestly.

## Technical details
- Keep simulator, alert rules, analytics, browser storage, and API access in replaceable modules; do not alter the 6°C demo warning, six-reading trend windows, two-window failure/recovery confirmation, or 20-second timeout.
- Keep Python services and firmware separate from the TanStack frontend. No real hardware, safety certification, model validation, or external backup will be claimed without evidence.
- Update the architecture note to reflect the expanded project only when those new deliverables are implemented.