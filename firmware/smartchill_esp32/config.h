#ifndef SMARTCHILL_CONFIG_H
#define SMARTCHILL_CONFIG_H

// ============================================================================
// SmartChill Monitor — Configurable ESP32 Hardware & Network Configuration
// ============================================================================
// IMPORTANT:
// - Pin numbers below are UNVERIFIED PLACEHOLDERS. Confirm every GPIO
//   assignment against your actual ESP32 board, sensor wiring, and relay
//   module datasheet before flashing hardware.
// - Never connect AC mains or high-current DC loads without proper isolation,
//   fusing, flyback/snubber protection, and qualified electrical review.
// ============================================================================

// --- Wi-Fi & Backend API ---
#define WIFI_SSID               "YOUR_WIFI_SSID"
#define WIFI_PASSWORD           "YOUR_WIFI_PASSWORD"
#define WIFI_CONNECT_TIMEOUT_MS 15000UL
#define WIFI_RETRY_INTERVAL_MS  10000UL

// Replace with your host machine's LAN IP where uvicorn is bound with --host 0.0.0.0
#define BACKEND_BASE_URL        "http://192.168.1.100:8000"
#define DEVICE_ID               "SMC-ESP32-014"
#define DEVICE_NAME             "Smart Milk Chiller Prototype"

// --- NTP Time Synchronization (required for ISO-8601 UTC timestamps) ---
#define NTP_SERVER_1            "pool.ntp.org"
#define NTP_SERVER_2            "time.nist.gov"
#define NTP_SYNC_TIMEOUT_MS     10000UL

// --- Configurable GPIO Assignments (UNVERIFIED — SET FOR YOUR HARDWARE) ---
// Set to -1 if a channel/sensor is not physically wired yet.
#define PIN_MILK_TEMP_SENSOR     4    // e.g., OneWire / NTC / digital probe pin (UNVERIFIED)
#define PIN_HOT_SIDE_TEMP_SENSOR 5    // e.g., Condenser/hot-side sensor pin (UNVERIFIED)
#define PIN_AMBIENT_TEMP_SENSOR  18   // e.g., Ambient sensor pin (UNVERIFIED)
#define PIN_CURRENT_SENSOR_ADC   34   // Analog input-only GPIO on ESP32 (UNVERIFIED)
#define PIN_COOLING_RELAY        26   // Output GPIO driving relay/SSR module (UNVERIFIED)
#define PIN_RELAY_STATUS_SENSE   -1   // Optional feedback pin (-1 = use commanded state)

// --- Relay Polarity & Safe Defaults ---
// Many opto-isolated relay boards are active-LOW (LOW energizes relay).
// Set to 1 for active-LOW relays, 0 for active-HIGH relays/SSR.
#define RELAY_ACTIVE_LOW         1

// --- Sensor Calibration & Plausibility Bounds ---
// Adjust offsets after calibrating against a reference thermometer / clamp meter.
#define MILK_TEMP_OFFSET_C       0.0f
#define HOT_SIDE_TEMP_OFFSET_C   0.0f
#define AMBIENT_TEMP_OFFSET_C    0.0f

// Plausible physical range checks to catch disconnected/shorted probes
#define SENSOR_MIN_VALID_C      -20.0f
#define SENSOR_MAX_VALID_C      125.0f

// Current sensor parameters (e.g., ACS712 / CT on ADC)
#define CURRENT_SENSOR_AVAILABLE 0    // Set to 1 when a calibrated current sensor is wired
#define ADC_REF_VOLTAGE          3.3f
#define ADC_MAX_COUNTS           4095.0f
#define CURRENT_ZERO_OFFSET_V    1.65f
#define CURRENT_SENSITIVITY_V_A  0.100f  // Example: 100 mV/A (verify with your sensor datasheet)
#define CURRENT_NOISE_FLOOR_A    0.05f

// --- Local Autonomous Control & Safety Limits ---
// Cooling control runs locally on the ESP32 and NEVER depends on Wi-Fi or the dashboard.
// Prototype target examples: 4.0 C (dashboard default) or 12.0–15.0 C (early prototype).
// Confirm food-safety and refrigeration operating limits before real milk trials.
#define TARGET_MILK_TEMP_C       13.0f
#define COOLING_HYSTERESIS_C     0.5f   // Turn ON above TARGET + HYSTERESIS, OFF at <= TARGET

// Hot-side thermal protection (prevents Peltier/compressor overheating)
#define HOT_SIDE_CUTOFF_C        55.0f  // Force relay OFF at or above this temperature
#define HOT_SIDE_RESUME_C        45.0f  // Re-enable cooling only after cooling below this

// Minimum compressor/relay off-time to prevent rapid cycling (milliseconds)
#define RELAY_MIN_OFF_TIME_MS    10000UL

// --- Telemetry Cadence & Retry ---
#define SAMPLE_INTERVAL_MS       5000UL
#define HTTP_TIMEOUT_MS          4000UL
#define MAX_BACKOFF_MS           60000UL

#endif // SMARTCHILL_CONFIG_H
