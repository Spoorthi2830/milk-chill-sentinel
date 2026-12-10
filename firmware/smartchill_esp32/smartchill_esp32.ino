#include <Arduino.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <math.h>
#include <time.h>

#include "config.h"

// ============================================================================
// SmartChill Monitor — ESP32 Firmware
// ============================================================================
// Design guarantees:
// 1. Local autonomous cooling control: relay decisions execute purely from
//    validated local sensor readings and never wait on Wi-Fi or HTTP.
// 2. Fail-safe default: relay starts OFF on boot and immediately turns OFF if
//    the milk or hot-side temperature sensor is invalid/out-of-range or if the
//    hot side overheats.
// 3. Monotonic sequence_id persisted in NVS Preferences to prevent duplicate
//    submissions across reboots, plus 409 Conflict handling.
// 4. Placeholder sensor drivers: replace readTemperatureC() with your verified
//    hardware driver (e.g., DS18B20 OneWire, thermistor Steinhart-Hart, DHT/BME).
// ============================================================================

struct SensorSnapshot {
  float milkTempC;
  float hotSideTempC;
  float ambientTempC;
  float currentA;
  bool milkValid;
  bool hotSideValid;
  bool ambientValid;
};

static Preferences prefs;
static uint64_t sequenceId = 0;
static bool relayCommandedOn = false;
static bool hotSideTripped = false;
static bool deviceRegistered = false;
static unsigned long lastRelayOffMs = 0;
static unsigned long lastSampleMs = 0;
static unsigned long lastWifiAttemptMs = 0;
static unsigned long nextHttpRetryAtMs = 0;
static unsigned long currentBackoffMs = SAMPLE_INTERVAL_MS;

static void writeRelay(bool on) {
  if (PIN_COOLING_RELAY < 0) {
    relayCommandedOn = false;
    return;
  }
  const uint8_t onLevel = RELAY_ACTIVE_LOW ? LOW : HIGH;
  const uint8_t offLevel = RELAY_ACTIVE_LOW ? HIGH : LOW;
  if (relayCommandedOn && !on) {
    lastRelayOffMs = millis();
  }
  relayCommandedOn = on;
  digitalWrite(PIN_COOLING_RELAY, on ? onLevel : offLevel);
}

static bool isCoolingRelayActive() {
  if (PIN_RELAY_STATUS_SENSE >= 0) {
    return digitalRead(PIN_RELAY_STATUS_SENSE) == (RELAY_ACTIVE_LOW ? LOW : HIGH);
  }
  return relayCommandedOn;
}

static bool isPlausibleTemp(float value) {
  return !isnan(value) && isfinite(value) &&
         value >= SENSOR_MIN_VALID_C && value <= SENSOR_MAX_VALID_C;
}

// Placeholder sensor reader.
// Replace this stub with your verified sensor library (e.g. DallasTemperature
// for DS18B20, Steinhart-Hart ADC conversion for NTC thermistors, or I2C).
// Returning NAN safely triggers the firmware's sensor-fault fail-safe!
static float readTemperatureStub(int pin, float offsetC) {
  if (pin < 0) return NAN;
  // Intentionally returns NAN until a verified hardware sensor driver is wired.
  (void)offsetC;
  return NAN;
}

static float readCurrentAmps() {
#if CURRENT_SENSOR_AVAILABLE
  if (PIN_CURRENT_SENSOR_ADC < 0) return 0.0f;
  const int raw = analogRead(PIN_CURRENT_SENSOR_ADC);
  const float voltage = (raw / ADC_MAX_COUNTS) * ADC_REF_VOLTAGE;
  const float amps = fabsf((voltage - CURRENT_ZERO_OFFSET_V) / CURRENT_SENSITIVITY_V_A);
  return amps < CURRENT_NOISE_FLOOR_A ? 0.0f : amps;
#else
  return 0.0f;
#endif
}

static SensorSnapshot readAllSensors() {
  SensorSnapshot snap{};
  snap.milkTempC = readTemperatureStub(PIN_MILK_TEMP_SENSOR, MILK_TEMP_OFFSET_C);
  snap.hotSideTempC = readTemperatureStub(PIN_HOT_SIDE_TEMP_SENSOR, HOT_SIDE_TEMP_OFFSET_C);
  snap.ambientTempC = readTemperatureStub(PIN_AMBIENT_TEMP_SENSOR, AMBIENT_TEMP_OFFSET_C);
  snap.currentA = readCurrentAmps();

  snap.milkValid = isPlausibleTemp(snap.milkTempC);
  snap.hotSideValid = isPlausibleTemp(snap.hotSideTempC);
  snap.ambientValid = isPlausibleTemp(snap.ambientTempC);
  return snap;
}

// Local autonomous relay control with fail-safe protection.
static void updateLocalCoolingControl(const SensorSnapshot& snap) {
  // Fail-safe: require valid milk and hot-side readings before energizing relay.
  if (!snap.milkValid || !snap.hotSideValid) {
    writeRelay(false);
    return;
  }

  // Hot-side thermal protection with hysteresis.
  if (snap.hotSideTempC >= HOT_SIDE_CUTOFF_C) {
    hotSideTripped = true;
    writeRelay(false);
    return;
  }
  if (hotSideTripped && snap.hotSideTempC <= HOT_SIDE_RESUME_C) {
    hotSideTripped = false;
  }
  if (hotSideTripped) {
    writeRelay(false);
    return;
  }

  // Target temperature hysteresis control + compressor anti-short-cycle delay.
  if (relayCommandedOn) {
    if (snap.milkTempC <= TARGET_MILK_TEMP_C) {
      writeRelay(false);
    }
  } else {
    const unsigned long offElapsed = millis() - lastRelayOffMs;
    if (snap.milkTempC >= TARGET_MILK_TEMP_C + COOLING_HYSTERESIS_C &&
        offElapsed >= RELAY_MIN_OFF_TIME_MS) {
      writeRelay(true);
    }
  }
}

static void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  const unsigned long now = millis();
  if (lastWifiAttemptMs != 0 && now - lastWifiAttemptMs < WIFI_RETRY_INTERVAL_MS) return;

  lastWifiAttemptMs = now;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  const unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < WIFI_CONNECT_TIMEOUT_MS) {
    delay(250);
  }
  if (WiFi.status() == WL_CONNECTED) {
    configTime(0, 0, NTP_SERVER_1, NTP_SERVER_2);
  }
}

static bool formatUtcTimestamp(char* out, size_t outSize) {
  struct tm timeinfo{};
  if (!getLocalTime(&timeinfo, 100)) {
    return false;
  }
  // Reject unsynchronized epoch (before 2025)
  if (timeinfo.tm_year + 1900 < 2025) {
    return false;
  }
  strftime(out, outSize, "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  return true;
}

static bool registerDevice() {
  if (WiFi.status() != WL_CONNECTED) return false;
  HTTPClient http;
  const String url = String(BACKEND_BASE_URL) + "/api/devices";
  http.begin(url);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");

  String payload = String("{\"device_id\":\"") + DEVICE_ID +
                   "\",\"name\":\"" + DEVICE_NAME +
                   "\",\"configuration\":{\"firmware\":\"smartchill_esp32\",\"target_c\":" +
                   String(TARGET_MILK_TEMP_C, 1) + "}}";
  const int code = http.POST(payload);
  http.end();
  // 201 Created or 409 Already Registered both mean device exists on backend.
  return code == 201 || code == 409;
}

static uint64_t nextSequenceId() {
  const uint64_t next = sequenceId + 1;
  sequenceId = next;
  prefs.putULong64("seq_id", sequenceId);
  return next;
}

static bool postReading(const SensorSnapshot& snap, const char* isoTimestamp, uint64_t seq) {
  if (WiFi.status() != WL_CONNECTED) return false;
  HTTPClient http;
  const String url = String(BACKEND_BASE_URL) + "/api/readings";
  http.begin(url);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");

  // Note: Backend rejects NaN/Inf. Only transmit finite validated numbers.
  String payload = "{";
  payload += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"run_id\":null,";
  payload += "\"sequence_id\":" + String((unsigned long long)seq) + ",";
  payload += "\"timestamp\":\"" + String(isoTimestamp) + "\",";
  payload += "\"milk_temperature_c\":" + String(snap.milkTempC, 2) + ",";
  payload += "\"hot_side_temperature_c\":" + String(snap.hotSideTempC, 2) + ",";
  payload += "\"ambient_temperature_c\":" + String(snap.ambientTempC, 2) + ",";
  payload += "\"current_a\":" + String(snap.currentA, 2) + ",";
  payload += "\"cooling_on\":" + String(isCoolingRelayActive() ? "true" : "false");
  payload += "}";

  const int code = http.POST(payload);
  http.end();

  if (code == 201) return true;
  // 409 Conflict indicates duplicate sequence_id or inactive run; do not retry same seq.
  if (code == 409) return true;
  return false;
}

void setup() {
  Serial.begin(115200);

  if (PIN_COOLING_RELAY >= 0) {
    pinMode(PIN_COOLING_RELAY, OUTPUT);
  }
  if (PIN_RELAY_STATUS_SENSE >= 0) {
    pinMode(PIN_RELAY_STATUS_SENSE, INPUT);
  }
  // Safe default on boot: relay OFF.
  writeRelay(false);

  prefs.begin("smartchill", false);
  sequenceId = prefs.getULong64("seq_id", 0);

  ensureWifiConnected();
}

void loop() {
  const unsigned long now = millis();
  if (lastSampleMs != 0 && now - lastSampleMs < SAMPLE_INTERVAL_MS) {
    delay(50);
    return;
  }
  lastSampleMs = now;

  // 1. Always read sensors & enforce local cooling safety first.
  const SensorSnapshot snap = readAllSensors();
  updateLocalCoolingControl(snap);

  // 2. Maintain Wi-Fi without blocking local control on future cycles.
  ensureWifiConnected();
  if (WiFi.status() != WL_CONNECTED) return;

  if (!deviceRegistered) {
    deviceRegistered = registerDevice();
    if (!deviceRegistered) return;
  }

  // 3. Respect HTTP retry backoff on transient backend failures.
  if (now < nextHttpRetryAtMs) return;

  // Do not send invalid/NaN readings to the backend.
  if (!snap.milkValid || !snap.hotSideValid || !snap.ambientValid) {
    Serial.println("[SmartChill] Invalid or unwired sensor reading; relay OFF, skipping POST.");
    return;
  }

  char timestamp[32];
  if (!formatUtcTimestamp(timestamp, sizeof(timestamp))) {
    Serial.println("[SmartChill] Waiting for NTP UTC time sync; skipping POST.");
    return;
  }

  const uint64_t seq = nextSequenceId();
  if (postReading(snap, timestamp, seq)) {
    currentBackoffMs = SAMPLE_INTERVAL_MS;
    nextHttpRetryAtMs = 0;
  } else {
    currentBackoffMs = min(currentBackoffMs * 2, MAX_BACKOFF_MS);
    nextHttpRetryAtMs = now + currentBackoffMs;
    Serial.printf("[SmartChill] POST /api/readings failed; next retry in %lu ms\n", currentBackoffMs);
  }
}
