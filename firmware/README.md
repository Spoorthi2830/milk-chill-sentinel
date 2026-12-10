# SmartChill ESP32 Firmware

Arduino / PlatformIO firmware for the **ESP32 Dev Module** milk chiller controller.

> [!NOTE]
> Neither `arduino-cli` nor `PlatformIO` (`pio`) is installed in the current software test environment, so firmware compilation and physical bench testing have not been executed here.

## Verified Hardware Connections

| Component | ESP32 Dev Module Pin / Address | Library |
| --- | --- | --- |
| DS18B20 milk temperature probe | **GPIO 5** (4.7 kΩ pull-up to 3.3 V) | `OneWire`, `DallasTemperature` |
| DHT11 ambient temperature & humidity | **GPIO 4** | `DHT sensor library` + `Adafruit Unified Sensor` |
| Cooling relay module (active LOW) | **GPIO 26** (`LOW` = ON, `HIGH` = OFF) | Built-in GPIO |
| 16x2 I2C LCD | **SDA: GPIO 21**, **SCL: GPIO 22**, Addr **0x27** | `Wire`, `LiquidCrystal_I2C` |

Optional sensors NOT installed on this prototype (and NOT required by backend or dashboard):
- Ultrasonic sensor: not used.
- Hot-side temperature sensor: not installed.
- Current sensor: not installed.

## Local Cooling Control & Safety Logic

Cooling control runs locally on the ESP32 (`updateLocalCoolingControl`) and **never** depends on Wi-Fi, internet, backend, or dashboard availability:

- **Cooling ON**: milk temperature `> 5.0°C` (`relay LOW`)
- **Cooling OFF**: milk temperature `<= 4.0°C` (`relay HIGH`)
- **Hysteresis band (`4.0°C < T <= 5.0°C`)**: retains previous relay state
- **Startup & DS18B20 fault**: relay defaults to `OFF` (`HIGH`) on boot and immediately forces `OFF` if the DS18B20 returns `DEVICE_DISCONNECTED_C`, `NaN`, or an out-of-range temperature
- **Non-blocking Wi-Fi & HTTP backoff**: Wi-Fi reconnection and failed `POST /api/readings` retries use `millis()` timers and exponential backoff (`5s` up to `60s`) so local cooling control continues uninterrupted even if the network or backend drops

## Backend Payload Format

Device registration (`POST /api/devices`) and reading submission (`POST /api/readings`) use:

```json
{
  "device_id": "SMC-ESP32-014",
  "run_id": null,
  "sequence_id": 1,
  "timestamp": "2026-12-10T08:00:00Z",
  "milk_temperature_c": 4.8,
  "ambient_temperature_c": 26.4,
  "humidity_percent": 64.0,
  "cooling_on": true
}
```

## Configuration & Flashing

1. Edit [smartchill_esp32/config.h](smartchill_esp32/config.h):
   - Replace `YOUR_WIFI_SSID` and `YOUR_WIFI_PASSWORD`.
   - Replace `YOUR_BACKEND_HOST_IP` in `BACKEND_BASE_URL` with the LAN IP of the computer running FastAPI (e.g. `http://192.168.1.50:8000`).
   - Confirm `DEVICE_ID` (`SMC-ESP32-014`) matches the Device ID in dashboard **Device & settings**.
2. Start FastAPI bound to your trusted LAN so the ESP32 can reach it:
   ```powershell
   cd C:\Users\spoor\Documents\milk-chill-sentinel\backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. Compile and flash with **PlatformIO** (dependencies are declared in [platformio.ini](smartchill_esp32/platformio.ini)) or **Arduino IDE** (install `OneWire`, `DallasTemperature`, `DHT sensor library`, `Adafruit Unified Sensor`, and `LiquidCrystal_I2C`):
   ```sh
   cd firmware/smartchill_esp32
   pio run -t upload
   ```
