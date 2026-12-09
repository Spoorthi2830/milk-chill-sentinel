# Milk Chill Sentinel

# Project: Smart Milk Chiller – Complete IoT Monitoring Dashboard

Build a professional, modern, responsive web application for an AIoT-based Smart Milk Chiller system.

This is a college engineering prototype that monitors milk cooling, monitors sensor readings, detects abnormal cooling behaviour, predicts cooling time and provides early warnings.

## 1. Existing project

I already have these files:

- index.html
- style.css
- script.js
- alert_logic_test.js

Inspect all existing files before modifying anything.

Important:
- Preserve the existing temperature alert logic.
- Preserve the cooling trend detection logic.
- Preserve the alert recovery and hysteresis logic.
- Preserve sensor timeout detection.
- Do not remove existing working functionality.
- Improve the existing implementation and organize it into a professional application.
- Keep the existing alert test scenarios working.
- Do not present simulated readings as actual hardware readings.

The existing JavaScript uses:
- 6°C demonstration temperature threshold.
- Six-reading cooling trend evaluation window.
- Cooling failure confirmation across two windows.
- Cooling recovery confirmation across two windows.
- 20-second sensor timeout.

Keep these configurable. Do not treat the demonstration threshold as the final milk safety or operating setpoint.

## 2. Design requirements

Create a premium industrial IoT dashboard.

Design style:
- Professional industrial monitoring interface.
- Dark navy blue sidebar.
- White or very light grey content background.
- Teal and cyan accent colours.
- Clean typography.
- Rounded KPI cards.
- Subtle shadows.
- Modern charts.
- Responsive layout for laptop, tablet and mobile.
- Consistent icons.
- Professional data tables.

The dashboard must look like a real industrial monitoring product, not a basic student HTML project.

Application name: SMART MILK CHILLER.

Subtitle: AIoT-Based Intelligent Milk Cooling and Monitoring System.

## 3. Sidebar navigation

Create these pages:

1. Overview
2. Live Monitoring
3. Run Management
4. Analytics & Prediction
5. Alerts & Warnings
6. Cooling History
7. Device & Settings

All navigation links must work.

## 4. Overview dashboard

Display these KPI cards:

- Milk Temperature (°C)
- Target Temperature (°C)
- Hot-Side Temperature (°C)
- Ambient Temperature (°C)
- Current Draw (A)
- Cooling Status
- Sensor Status
- Active Alerts

Include:

- Large milk temperature display.
- Current cooling status.
- Temperature trend graph.
- Recent alerts.
- Device connection status.
- Last received sensor reading.
- Current run information.
- Cooling performance summary.

## 5. Live Monitoring

Create real-time monitoring charts for:

- Milk temperature.
- Hot-side temperature.
- Ambient temperature.
- Electrical current.

Show the cooling ON/OFF state.

Include:
- Latest readings.
- Reading timestamps.
- Temperature trend.
- Sensor health.
- Data freshness indicator.
- Connection status.

Use Recharts or an equivalent charting library.

For now, implement a simulated data provider that updates every five seconds.

Keep the data provider separate so that it can later be replaced by an ESP32 API connection.

## 6. Run Management

Implement:

- Start Run button.
- Stop Run button.
- Unique run ID.
- Run start time.
- Initial milk temperature.
- Target temperature.
- Current temperature.
- Run duration.
- Cooling status.
- Run completion status.

Each run must have its own historical readings.

Run statuses:
- IDLE
- RUNNING
- COMPLETED
- ABORTED
- FAULT

Create a detailed run page with temperature graphs and cooling analysis.

Do not allow multiple active runs for the same device.

## 7. Analytics and prediction

Implement calculations for:

- Average cooling rate.
- Recent cooling rate.
- Initial temperature.
- Current temperature.
- Total temperature reduction.
- Cooling duration.
- Predicted time to target.
- Actual time to target.
- Expected versus actual cooling performance.

Use actual time-series data for calculations.

If there is insufficient data for a prediction, show Prediction Unavailable.

Create a dedicated cooling analysis page with graphs and summary cards.

Prepare the architecture for future Python machine-learning integration using Isolation Forest.

Do not fabricate AI predictions or anomaly detection results.

## 8. Alerts and warnings

Preserve the existing alert logic from script.js.

Support:
- High-temperature warning.
- Cooling trend warning.
- Cooling trend recovery.
- Sensor timeout.
- Sensor fault.
- Hot-side overheating.
- Communication failure.

Each alert must show:
- Alert type.
- Timestamp.
- Severity.
- Explanation.
- Related run ID.
- Active or resolved status.

Add alert acknowledgement and resolution functionality.

Use separate warning and critical severity levels.

Avoid generating duplicate alerts for the same continuously active condition.

## 9. Cooling History

Create a historical run table with:

- Run ID.
- Date.
- Start time.
- End time.
- Initial temperature.
- Final temperature.
- Target temperature.
- Cooling duration.
- Run status.
- Number of alerts.

Allow users to:
- Search runs.
- Filter by date.
- Filter by run status.
- Open run details.
- Export readings as CSV.

## 10. Device and Settings

Create configurable settings for:

- Device ID.
- Target temperature.
- Temperature warning threshold.
- Cooling failure threshold.
- Sensor timeout.
- Data update interval.
- API connection status.

Clearly distinguish demonstration settings from validated operating limits.

## 11. Demo mode

Create a fully working simulation mode.

The simulation should generate plausible readings for:
- Milk temperature.
- Hot-side temperature.
- Ambient temperature.
- Current draw.
- Cooling ON/OFF.

Add a DEMO MODE indicator.

Add controls to simulate:
- Normal cooling.
- Slow cooling.
- Temperature increase.
- Sensor disconnection.
- Communication failure.
- Cooling recovery.

These controls are for testing the software only.

Never label simulated values as actual sensor measurements.

## 12. Architecture

Organize the application into reusable components.

Separate:
- UI components.
- Pages.
- Sensor data provider.
- Alert engine.
- Cooling calculations.
- API services.
- Data storage.

Prepare the frontend for future integration with Python FastAPI.

The intended future hardware communication is:

ESP32 → Wi-Fi → HTTP API → Python FastAPI → Database → Dashboard.

Do not require physical hardware for the initial frontend demonstration.

Do not replace the planned Python backend with Supabase without asking first.

## 13. Final quality requirements

- All pages must work.
- All navigation must work.
- All charts must render.
- All buttons must have actual functionality.
- No placeholder pages.
- No broken links.
- No fabricated hardware connection.
- Responsive mobile design.
- Persistent demo data where appropriate.
- Clear loading, empty and error states.
- Preserve existing alert behaviour.

First build the complete frontend in demo mode. Then allow future integration with the ESP32 and Python backend.

Before finishing, test the application and report which functions work and which still need implementation.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/31bebd16-957e-4c3b-8d40-7cf03fe74774).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
