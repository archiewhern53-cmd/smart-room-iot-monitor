#include <WiFi.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

const char* WIFI_SSID = "ARCH IPHONE 11";
const char* WIFI_PASSWORD = "ARCHAARON";
const char* API_HOST = "http://172.20.10.3:3000";
const char* DEVICE_ID = "SMART_ROOM_01";

#define DHTPIN 18
#define DHTTYPE DHT11
#define LED_PIN 19
#define BUZZER_PIN 23
#define FAN_PIN 26

const float MAX_TEMPERATURE_C = 31.0;
const float FAN_OFF_TEMPERATURE_C = 30.0;
const float MAX_HUMIDITY_PERCENT = 70.0;

const unsigned long SENSOR_INTERVAL_MS = 2000;
const unsigned long POST_INTERVAL_MS = 30000;

DHT dht(DHTPIN, DHTTYPE);
LiquidCrystal_I2C lcd(0x27, 16, 2);

unsigned long lastSensorRead = 0;
unsigned long lastPost = 0;
unsigned long lastWifiRetry = 0;
bool fanOn = false;

void applyActuators(bool warning) {
  digitalWrite(LED_PIN, warning ? LOW : HIGH);
  digitalWrite(BUZZER_PIN, warning ? HIGH : LOW);
  digitalWrite(FAN_PIN, fanOn ? LOW : HIGH);
}

void showLcdStatus(const char* line1, const char* line2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(line1);
  lcd.setCursor(0, 1);
  lcd.print(line2);
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiRetry < 5000 && lastWifiRetry != 0) return;
  lastWifiRetry = millis();

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.println("Connecting to WiFi...");
  showLcdStatus("Connecting WiFi", WIFI_SSID);

  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 10000) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi connected! ESP32 IP: ");
    Serial.println(WiFi.localIP());
    String localIp = WiFi.localIP().toString();
    showLcdStatus("WiFi connected", localIp.c_str());
    delay(800);
  } else {
    Serial.println("WiFi not connected yet; will retry.");
    showLcdStatus("WiFi retry...", "Check hotspot");
  }
}

void updateLocalOutput(float temperature, float humidity) {
  bool warning = temperature > MAX_TEMPERATURE_C || humidity > MAX_HUMIDITY_PERCENT;

  if (!fanOn && temperature >= MAX_TEMPERATURE_C) {
    fanOn = true;
  } else if (fanOn && temperature <= FAN_OFF_TEMPERATURE_C) {
    fanOn = false;
  }

  applyActuators(warning);

  Serial.print("Temp: ");
  Serial.print(temperature, 1);
  Serial.print(" C | Hum: ");
  Serial.print(humidity, 1);
  Serial.print("% | FAN_OFF: ");
  Serial.print(FAN_OFF_TEMPERATURE_C, 1);
  Serial.print(" C | fanOn: ");
  Serial.print(fanOn ? "ON" : "OFF");
  Serial.print(" | Status: ");
  Serial.println(warning ? "ALARM" : "OK");

  char line1[17];
  char line2[17];
  snprintf(line1, sizeof(line1), "T:%.1f C F:%s", temperature, fanOn ? "ON" : "OFF");
  snprintf(line2, sizeof(line2), "H:%.1f%% %s", humidity, warning ? "ALARM" : "OK");
  showLcdStatus(line1, line2);
}

void postReading(float temperature, float humidity) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Skipping POST: WiFi disconnected.");
    return;
  }

  String url = String(API_HOST) + "/api/readings";
  HTTPClient http;
  http.setTimeout(5000);
  http.begin(url);
  http.addHeader("Content-Type", "application/json");

  String payload = "{\"device_id\":\"" + String(DEVICE_ID) +
                   "\",\"temperature_c\":" + String(temperature, 2) +
                   ",\"humidity_percent\":" + String(humidity, 2) + "}";

  int statusCode = http.POST(payload);
  if (statusCode > 0) {
    Serial.printf("POST %s -> HTTP %d\n", url.c_str(), statusCode);
  } else {
    Serial.printf("POST %s failed: %s\n", url.c_str(), http.errorToString(statusCode).c_str());
  }
  http.end();
}

void setup() {
  Serial.begin(115200);

  pinMode(LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(FAN_PIN, OUTPUT);

  fanOn = false;
  applyActuators(false);

  dht.begin();
  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();

  showLcdStatus("Smart Room", "Starting...");
  ensureWifiConnected();
}

void loop() {
  ensureWifiConnected();

  if (millis() - lastSensorRead >= SENSOR_INTERVAL_MS) {
    lastSensorRead = millis();

    float humidity = dht.readHumidity();
    float temperature = dht.readTemperature();

    if (isnan(humidity) || isnan(temperature)) {
      fanOn = true;
      applyActuators(true);
      Serial.println("Sensor error (NaN) -> Fail-safe fan ON");
      showLcdStatus("Sensor error", "Fan running");
      return;
    }

    updateLocalOutput(temperature, humidity);

    if (millis() - lastPost >= POST_INTERVAL_MS) {
      lastPost = millis();
      postReading(temperature, humidity);
    }
  }
}
