#include <Arduino.h>
#include <DHT.h>
#include <DallasTemperature.h>
#include <HTTPClient.h>
#include <LiquidCrystal_I2C.h>
#include <OneWire.h>
#include <Preferences.h>
#include <WiFi.h>
#include <Wire.h>
#include <math.h>
#include <time.h>

#include "config.h"

// ============================================================================
// SmartChill Monitor — ESP32 Dev Module Firmware
// ============================================================================
// Hardware:
//   - DS18B20 milk probe      : GPIO 5  (OneWire + DallasTemperature)
//   - DHT11 ambient/humidity  : GPIO 4  (DHT sensor library)
//   - Relay module (activeLOW): GPIO 26 (LOW = ON, HIGH = OFF)
//   - 16x2 I2C LCD (0x27)     : SDA GPIO 21, SCL GPIO 22
//
// Control guarantees:
//   - Local autonomous cooling hysteresis (> 5.0 C ON, <= 4.0 C OFF, hold between)
//   - Relay defaults to OFF at boot and forces OFF on invalid DS18B20 readings
//   - Never blocks on Wi-Fi, NTP, or FastAPI backend availability
// ============================================================================

struct SensorSnapshot {
  float milkTempC;
  float ambientTempC;
  float humidityPercent;
  bool milkValid;
  bool ambientValid;
  bool humidityValid;
};

static OneWire oneWire(PIN_DS18B20_MILK);
static DallasTemperature milkSensor(&oneWire);
static DHT dht(PIN_DHT11, DHT11);
static LiquidCrystal_I2C lcd(LCD_I2C_ADDR, LCD_COLS, LCD_ROWS);
static Preferences prefs;

static uint64_t sequenceId = 0;
static bool relayCommandedOn = false;
static bool deviceRegistered = false;
static bool ntpConfigured = false;
static unsigned long lastSampleMs = 0;
static unsigned long lastWifiAttemptMs = 0;
static unsigned long nextHttpRetryAtMs = 0;
static unsigned long currentBackoffMs = SAMPLE_INTERVAL_MS;

static void writeRelay(bool on) {
  const uint8_t onLevel = RELAY_ACTIVE_LOW ? LOW : HIGH;
  const uint8_t offLevel = RELAY_ACTIVE_LOW ? HIGH : LOW;
  relayCommandedOn = on;
  digitalWrite(PIN_COOLING_RELAY, on ? onLevel : offLevel);
}

static bool isValidMilkTemp(float value) {
  return value != DEVICE_DISCONNECTED_C &&
         !isnan(value) &&
         isfinite(value) &&
         value >= MILK_SENSOR_MIN_C &&
         value <= MILK_SENSOR_MAX_C;
}

static bool isValidAmbientTemp(float value) {
  return !isnan(value) &&
         isfinite(value) &&
         value >= AMBIENT_MIN_C &&
         value <= AMBIENT_MAX_C;
}

static bool isValidHumidity(float value) {
  return !isnan(value) &&
         isfinite(value) &&
         value >= 0.0f &&
         value <= 100.0f;
}

static SensorSnapshot readAllSensors() {
  SensorSnapshot snap{};

  milkSensor.requestTemperatures();
  snap.milkTempC = milkSensor.getTempCByIndex(0);
  snap.milkValid = isValidMilkTemp(snap.milkTempC);

  snap.ambientTempC = dht.readTemperature();
  snap.humidityPercent = dht.readHumidity();
  snap.ambientValid = isValidAmbientTemp(snap.ambientTempC);
  snap.humidityValid = isValidHumidity(snap.humidityPercent);

  return snap;
}

// Local autonomous cooling control using exact 5.0 C / 4.0 C hysteresis.
static void updateLocalCoolingControl(const SensorSnapshot& snap) {
  if (!snap.milkValid) {
    writeRelay(false);
    return;
  }

  if (snap.milkTempC > COOLING_ON_ABOVE_C) {
    writeRelay(true);
  } else if (snap.milkTempC <= COOLING_OFF_BELOW_EQ_C) {
    writeRelay(false);
  }
  // Between 4.0 C and 5.0 C inclusive of (4.0, 5.0]: retain previous state.
}

static void updateLcdDisplay(const SensorSnapshot& snap) {
  char line0[17];
  char line1[17];

  char milkBuf[8];
  if (snap.milkValid) {
    snprintf(milkBuf, sizeof(milkBuf), "%5.1fC", snap.milkTempC);
  } else {
    snprintf(milkBuf, sizeof(milkBuf), "  ERR ");
  }

  char ambBuf[8];
  if (snap.ambientValid) {
    snprintf(ambBuf, sizeof(ambBuf), "%4.1fC", snap.ambientTempC);
  } else {
    snprintf(ambBuf, sizeof(ambBuf), " ERR ");
  }

  char humBuf[6];
  if (snap.humidityValid) {
    snprintf(humBuf, sizeof(humBuf), "%3.0f%%", snap.humidityPercent);
  } else {
    snprintf(humBuf, sizeof(humBuf), " --%");
  }

  snprintf(line0, sizeof(line0), "M:%s A:%s", milkBuf, ambBuf);
  snprintf(line1, sizeof(line1), "H:%s  COOL:%-3s", humBuf, relayCommandedOn ? "ON" : "OFF");

  // Pad to 16 chars to overwrite cleanly without flicker.
  for (int i = strlen(line0); i < 16; ++i) line0[i] = ' ';
  line0[16] = '\0';
  for (int i = strlen(line1); i < 16; ++i) line1[i] = ' ';
  line1[16] = '\0';

  lcd.setCursor(0, 0);
  lcd.print(line0);
  lcd.setCursor(0, 1);
  lcd.print(line1);
}

// Non-blocking Wi-Fi maintenance: never stalls sensor reads or relay control.
static void maintainWifiNonBlocking(unsigned long now) {
  if (WiFi.status() == WL_CONNECTED) {
    if (!ntpConfigured) {
      configTime(0, 0, NTP_SERVER_1, NTP_SERVER_2);
      ntpConfigured = true;
    }
    return;
  }

  ntpConfigured = false;
  if (lastWifiAttemptMs == 0 || now - lastWifiAttemptMs >= WIFI_RETRY_INTERVAL_MS) {
    lastWifiAttemptMs = now;
    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

static bool formatUtcTimestamp(char* out, size_t outSize) {
  struct tm timeinfo{};
  if (!getLocalTime(&timeinfo, 20)) {
    return false;
  }
  if (timeinfo.tm_year + 1900 < 2025) {
    return false;
  }
  strftime(out, outSize, "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  return true;
}

static bool isBackendConfigured() {
  return String(BACKEND_BASE_URL).indexOf("YOUR_BACKEND_HOST_IP") < 0;
}

static bool registerDevice() {
  if (WiFi.status() != WL_CONNECTED || !isBackendConfigured()) return false;
  HTTPClient http;
  const String url = String(BACKEND_BASE_URL) + "/api/devices";
  http.begin(url);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");

  String payload = "{";
  payload += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"name\":\"" + String(DEVICE_NAME) + "\",";
  payload += "\"configuration\":{\"firmware\":\"smartchill_esp32\",\"milk_pin\":5,\"dht11_pin\":4,\"relay_pin\":26,\"hysteresis_on_c\":5.0,\"hysteresis_off_c\":4.0}";
  payload += "}";

  const int code = http.POST(payload);
  http.end();
  return code == 201 || code == 409;
}

static uint64_t nextSequenceId() {
  const uint64_t next = sequenceId + 1;
  sequenceId = next;
  prefs.putULong64("seq_id", sequenceId);
  return next;
}

static bool postReading(const SensorSnapshot& snap, const char* isoTimestamp, uint64_t seq) {
  if (WiFi.status() != WL_CONNECTED || !isBackendConfigured()) return false;
  HTTPClient http;
  const String url = String(BACKEND_BASE_URL) + "/api/readings";
  http.begin(url);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");

  String payload = "{";
  payload += "\"device_id\":\"" + String(DEVICE_ID) + "\",";
  payload += "\"run_id\":null,";
  payload += "\"sequence_id\":" + String((unsigned long long)seq) + ",";
  payload += "\"timestamp\":\"" + String(isoTimestamp) + "\",";
  payload += "\"milk_temperature_c\":" + String(snap.milkTempC, 2) + ",";
  payload += "\"ambient_temperature_c\":" + String(snap.ambientTempC, 1) + ",";
  payload += "\"humidity_percent\":" + String(snap.humidityPercent, 1) + ",";
  payload += "\"cooling_on\":" + String(relayCommandedOn ? "true" : "false");
  payload += "}";

  const int code = http.POST(payload);
  http.end();

  if (code == 201 || code == 409) return true;
  return false;
}

void setup() {
  Serial.begin(115200);

  // Safe startup default: drive relay HIGH (OFF for active-LOW) immediately.
  digitalWrite(PIN_COOLING_RELAY, RELAY_ACTIVE_LOW ? HIGH : LOW);
  pinMode(PIN_COOLING_RELAY, OUTPUT);
  writeRelay(false);

  Wire.begin(PIN_LCD_SDA, PIN_LCD_SCL);
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("SmartChill Boot ");
  lcd.setCursor(0, 1);
  lcd.print("Cooling: OFF    ");

  milkSensor.begin();
  dht.begin();

  prefs.begin("smartchill", false);
  sequenceId = prefs.getULong64("seq_id", 0);

  maintainWifiNonBlocking(millis());
}

void loop() {
  const unsigned long now = millis();
  if (lastSampleMs != 0 && now - lastSampleMs < SAMPLE_INTERVAL_MS) {
    delay(25);
    return;
  }
  lastSampleMs = now;

  // 1. Always read local sensors, enforce 5.0 C / 4.0 C relay safety, and update LCD.
  const SensorSnapshot snap = readAllSensors();
  updateLocalCoolingControl(snap);
  updateLcdDisplay(snap);

  // 2. Maintain Wi-Fi without blocking local cooling control.
  maintainWifiNonBlocking(now);
  if (WiFi.status() != WL_CONNECTED || !isBackendConfigured()) {
    return;
  }

  // 3. Respect HTTP retry backoff on backend failures.
  if (now < nextHttpRetryAtMs) {
    return;
  }

  if (!deviceRegistered) {
    deviceRegistered = registerDevice();
    if (!deviceRegistered) {
      currentBackoffMs = min(currentBackoffMs * 2, MAX_BACKOFF_MS);
      nextHttpRetryAtMs = now + currentBackoffMs;
      return;
    }
  }

  // Only transmit complete, finite sensor readings.
  if (!snap.milkValid || !snap.ambientValid || !snap.humidityValid) {
    Serial.println("[SmartChill] Invalid sensor reading; skipping backend POST.");
    return;
  }

  char timestamp[32];
  if (!formatUtcTimestamp(timestamp, sizeof(timestamp))) {
    Serial.println("[SmartChill] Waiting for NTP UTC sync; skipping backend POST.");
    return;
  }

  const uint64_t seq = nextSequenceId();
  if (postReading(snap, timestamp, seq)) {
    currentBackoffMs = SAMPLE_INTERVAL_MS;
    nextHttpRetryAtMs = 0;
  } else {
    currentBackoffMs = min(currentBackoffMs * 2, MAX_BACKOFF_MS);
    nextHttpRetryAtMs = now + currentBackoffMs;
    Serial.printf("[SmartChill] Backend POST failed; retrying in %lu ms\n", currentBackoffMs);
  }
}
