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

Additional requirements before implementation:

1. Ensure active runs restored after refresh do not create duplicate simulation intervals or duplicate sensor readings.
2. In LIVE HTTP MODE, add a Test Connection button that verifies the configured API endpoint and displays the actual connection result.
3. Validate device IDs, run IDs, timestamps and sequence numbers in the backend. Reject duplicate or invalid sensor readings appropriately.
4. Include device configuration and ML model version metadata in the database where relevant.
5. For ESP32 firmware, document relay fail-safe behaviour, sensor calibration, invalid sensor handling and configurable GPIO assignments. Do not invent confirmed hardware pin connections.
6. For cooling-time prediction, compare predicted and actual completion times using recorded runs. Report evaluation metrics only when supported by actual data.
7. For Isolation Forest, document precision, recall, F1-score and false-positive rate when labelled evaluation data is available. Do not claim validated model performance without real experimental data.
8. Every dashboard report and export must distinguish DEMO DATA from ACTUAL SENSOR DATA.
9. Keep the configured cooling target separate from the 6°C demonstration alert threshold. The project's prototype cooling target should remain configurable around 12–15°C.
10. Add a complete local installation guide covering frontend, Python backend, database, ESP32 firmware and machine-learning dependencies.
11. Preserve the existing Git commit history and verify the final commit. Do not claim a GitHub backup unless an external repository is actually connected and synchronized.
12. Work in the stated priority order. Do not leave critical dashboard defects unresolved in favour of optional features.

At the end, provide a feature-by-feature completion matrix with IMPLEMENTED, TESTED, PENDING and HARDWARE-DEPENDENT statuses.