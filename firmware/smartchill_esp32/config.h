#ifndef SMARTCHILL_CONFIG_H
#define SMARTCHILL_CONFIG_H

// ============================================================================
// SmartChill Monitor — ESP32 Dev Module Hardware & Network Configuration
// ============================================================================

// --- Wi-Fi & FastAPI Backend (Configure before flashing; never commit secrets) ---
#define WIFI_SSID               "YOUR_WIFI_SSID"
#define WIFI_PASSWORD           "YOUR_WIFI_PASSWORD"
#define WIFI_RETRY_INTERVAL_MS  10000UL

// Set to the LAN URL of the machine running FastAPI (e.g. "http://192.168.1.50:8000")
#define BACKEND_BASE_URL        "http://YOUR_BACKEND_HOST_IP:8000"
#define DEVICE_ID               "SMC-ESP32-014"
#define DEVICE_NAME             "Smart Milk Chiller ESP32"

// --- NTP Time Synchronization (required for ISO-8601 UTC timestamps) ---
#define NTP_SERVER_1            "pool.ntp.org"
#define NTP_SERVER_2            "time.nist.gov"

// --- Verified ESP32 Dev Module Pinout ---
#define PIN_DS18B20_MILK        5     // DS18B20 OneWire milk probe on GPIO 5
#define PIN_DHT11               4     // DHT11 temperature & humidity on GPIO 4
#define PIN_COOLING_RELAY       26    // Active-LOW relay module on GPIO 26
#define PIN_LCD_SDA             21    // I2C LCD SDA on GPIO 21
#define PIN_LCD_SCL             22    // I2C LCD SCL on GPIO 22

// --- 16x2 I2C LCD Configuration ---
#define LCD_I2C_ADDR            0x27
#define LCD_COLS                16
#define LCD_ROWS                2

// --- Relay Polarity (Active LOW: LOW = ON, HIGH = OFF) ---
#define RELAY_ACTIVE_LOW        1

// --- Local Autonomous Cooling Hysteresis (DO NOT CHANGE) ---
// - Cooling ON  when milk temperature > 5.0 C
// - Cooling OFF when milk temperature <= 4.0 C
// - Between 4.0 C and 5.0 C: retain previous cooling state
// - Invalid/disconnected DS18B20 reading: force cooling OFF
#define COOLING_ON_ABOVE_C      5.0f
#define COOLING_OFF_BELOW_EQ_C  4.0f

// Plausible DS18B20 / DHT11 validity bounds
#define MILK_SENSOR_MIN_C      -20.0f
#define MILK_SENSOR_MAX_C       80.0f
#define AMBIENT_MIN_C          -10.0f
#define AMBIENT_MAX_C           60.0f

// --- Telemetry Cadence & Non-blocking HTTP Retry ---
#define SAMPLE_INTERVAL_MS      5000UL
#define HTTP_TIMEOUT_MS         4000UL
#define MAX_BACKOFF_MS          60000UL

#endif // SMARTCHILL_CONFIG_H
