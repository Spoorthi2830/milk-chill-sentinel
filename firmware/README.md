# SmartChill ESP32 Firmware

Configurable Arduino/PlatformIO firmware for an ESP32 milk chiller controller that reports telemetry to the standalone FastAPI backend (`POST /api/devices`, `POST /api/readings`).

> [!WARNING]
> **No physical hardware has been wired, flashed, or tested.** All GPIO pin numbers in `smartchill_esp32/config.h` are unverified placeholders, and `readTemperatureStub()` intentionally returns `NAN` until replaced with a verified sensor library for your actual probes.

## Safety & Control Architecture

1. **Local autonomous relay control**: Cooling ON/OFF logic runs directly on the ESP32 (`updateLocalCoolingControl`) using local sensor readings and hysteresis (`TARGET_MILK_TEMP_C`, `COOLING_HYSTERESIS_C`, `RELAY_MIN_OFF_TIME_MS`). Cooling **never** depends on Wi-Fi, internet access, or the web dashboard.
2. **Fail-safe default**: On boot (`setup()`), the cooling relay is immediately forced `OFF`. If milk or hot-side sensor readings are `NaN`, non-finite, or outside `[SENSOR_MIN_VALID_C, SENSOR_MAX_VALID_C]`, the relay turns `OFF` immediately.
3. **Hot-side thermal protection**: If `hotSideTempC >= HOT_SIDE_CUTOFF_C` (default `55.0°C`), the relay is forced `OFF` until temperature drops to `<= HOT_SIDE_RESUME_C` (`45.0°C`).
4. **Duplicate-submission prevention**: `sequence_id` is stored monotonically in ESP32 NVS (`Preferences` namespace `"smartchill"`). HTTP `409 Conflict` responses are treated as terminal for that sequence number so duplicate packets are not retried forever.
5. **Backoff on backend failure**: Failed `POST /api/readings` attempts use exponential backoff up to `MAX_BACKOFF_MS` (`60s`) without blocking local relay safety checks.

## Electrical & Sensor Requirements (Confirm Physically Before Wiring)

| Component | Requirement / Guidance | Config Constant |
| --- | --- | --- |
| Microcontroller | ESP32 DevKit (3.3 V logic) | `platformio.ini` (`esp32dev`) |
| Milk / Hot-side / Ambient probes | Waterproof probe (e.g., DS18B20 OneWire with 4.7 kΩ pull-up, or calibrated NTC voltage divider to 3.3 V ADC). Confirm model & calibration offset before replacing `readTemperatureStub()`. | `PIN_MILK_TEMP_SENSOR`, `PIN_HOT_SIDE_TEMP_SENSOR`, `PIN_AMBIENT_TEMP_SENSOR` |
| Current sensor (optional) | Hall-effect / CT sensor conditioned for 0–3.3 V ESP32 ADC1 (`GPIO 32–39`, avoid ADC2 when Wi-Fi is active). Set `CURRENT_SENSOR_AVAILABLE = 1` only when wired and calibrated. | `PIN_CURRENT_SENSOR_ADC`, `CURRENT_ZERO_OFFSET_V`, `CURRENT_SENSITIVITY_V_A` |
| Cooling relay / SSR | Opto-isolated relay module or DC/AC SSR rated above peak compressor/Peltier inrush current, with flyback diode / snubber and inline fuse. Verify whether module is active-LOW or active-HIGH. | `PIN_COOLING_RELAY`, `RELAY_ACTIVE_LOW` |
| Power isolation | Keep high-voltage/high-current load wiring physically isolated from 3.3 V ESP32 logic rails and share ground only where required by opto-isolation design. | — |

## Setup & Compilation

1. Edit [smartchill_esp32/config.h](smartchill_esp32/config.h):
   - Set `WIFI_SSID`, `WIFI_PASSWORD`, `BACKEND_BASE_URL` (host LAN IP, e.g. `http://192.168.1.100:8000`), and `DEVICE_ID`.
   - Confirm and update every GPIO pin (`PIN_*`), `RELAY_ACTIVE_LOW`, and sensor calibration offsets.
   - Replace `readTemperatureStub()` in [smartchill_esp32/smartchill_esp32.ino](smartchill_esp32/smartchill_esp32.ino) with your verified sensor driver.
2. Start the backend bound to LAN if ESP32 is on another host (trusted LAN only — no auth is built into the prototype API):
   ```sh
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. Compile with **PlatformIO** (or open `smartchill_esp32/smartchill_esp32.ino` in **Arduino IDE** with the `esp32` board package):
   ```sh
   cd firmware/smartchill_esp32
   pio run
   ```
