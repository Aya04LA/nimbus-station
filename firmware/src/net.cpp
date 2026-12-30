#include "net.h"

#include <Arduino.h>
#include <MQTT.h>
#include <WiFi.h>
#include <esp_random.h>
#include <time.h>

#include "config.h"
#include "nimbus_contract.h"
#include "secrets.h"
#include "ui_state.h"

namespace net {

namespace {
WiFiClient tcp;
MQTTClient mqtt(768);  // read/write buffer: telemetry is ~230 bytes, config far less
ConfigHandler configHandler = nullptr;

char topicTelemetry[64], topicStatus[64], topicAlert[64], topicConfig[64];
char clientId[48];

uint8_t attempts = 0;
uint32_t nextAttemptMs = 0;
bool wasOnline = false;

void onMessage(MQTTClient*, char topic[], char bytes[], int length) {
  if (configHandler && strcmp(topic, topicConfig) == 0) configHandler(bytes, (size_t)length);
}

bool mqttConnect() {
  mqtt.setWill(topicStatus, "offline", NIMBUS_RETAIN_STATUS, NIMBUS_QOS_STATUS);
  if (!mqtt.connect(clientId, MQTT_USER, MQTT_PASSWORD)) {
    Serial.printf("[net] MQTT connect failed: error %d, return code %d\n", (int)mqtt.lastError(),
                  (int)mqtt.returnCode());
    return false;
  }
  mqtt.publish(topicStatus, "online", NIMBUS_RETAIN_STATUS, NIMBUS_QOS_STATUS);
  mqtt.subscribe(topicConfig, NIMBUS_QOS_CONFIG);
  Serial.printf("[net] MQTT connected to %s:%d as %s\n", MQTT_HOST, MQTT_PORT, clientId);
  return true;
}

const char* topicFor(Topic t) {
  switch (t) {
    case TELEMETRY: return topicTelemetry;
    case STATUS: return topicStatus;
    default: return topicAlert;
  }
}
}  // namespace

void begin(ConfigHandler onConfig) {
  configHandler = onConfig;
  snprintf(topicTelemetry, sizeof topicTelemetry, NIMBUS_TOPIC_TELEMETRY, STATION_ID);
  snprintf(topicStatus, sizeof topicStatus, NIMBUS_TOPIC_STATUS, STATION_ID);
  snprintf(topicAlert, sizeof topicAlert, NIMBUS_TOPIC_ALERT, STATION_ID);
  snprintf(topicConfig, sizeof topicConfig, NIMBUS_TOPIC_CONFIG, STATION_ID);
  snprintf(clientId, sizeof clientId, "nimbus-%s", STATION_ID);

  WiFi.mode(WIFI_STA);
  WiFi.setHostname(clientId);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  // Time survives deep sleep in the RTC; NTP corrects it whenever we are online. The broker's
  // machine comes last: with an NTP server on it (chrony), the clock also works without internet.
  configTzTime(TZ_INFO, "pool.ntp.org", "time.google.com", MQTT_HOST);

  mqtt.begin(MQTT_HOST, MQTT_PORT, tcp);
  mqtt.setOptions(30 /* keep-alive s */, true /* clean session */, 2000 /* command timeout ms */);
  mqtt.dropOverflow(true);  // skip a message larger than the buffer instead of disconnecting
  mqtt.onMessageAdvanced(onMessage);
}

bool connectBlocking() {
  const uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED) {
    if (millis() - start > WIFI_TIMEOUT_MS) {
      Serial.println("[net] Wi-Fi timeout, staying offline this cycle");
      return false;
    }
    delay(50);
  }
  // First boot: wait (briefly) for NTP so readings get a real timestamp.
  while (!timeValid() && millis() - start < WIFI_TIMEOUT_MS) delay(50);
  const uint32_t mqttStart = millis();
  while (!mqttConnect()) {
    if (millis() - mqttStart > MQTT_TIMEOUT_MS) return false;
    delay(250);
  }
  return true;
}

void loop() {
  if (mqtt.connected()) {
    mqtt.loop();
    wasOnline = true;
    return;
  }
  if (wasOnline) {
    Serial.println("[net] connection lost");
    wasOnline = false;
    attempts = 0;
    nextAttemptMs = millis();
  }
  if (WiFi.status() != WL_CONNECTED) return;  // the Wi-Fi stack reconnects by itself
  if ((int32_t)(millis() - nextAttemptMs) < 0) return;
  if (mqttConnect()) {
    attempts = 0;
    wasOnline = true;
  } else {
    const uint32_t wait = nimbus::backoffMs(attempts, (esp_random() % 1000) / 1000.0f);
    if (attempts < 10) ++attempts;
    nextAttemptMs = millis() + wait;
    Serial.printf("[net] retrying MQTT in %lu ms\n", (unsigned long)wait);
  }
}

uint32_t retryInMs() {
  const int32_t left = (int32_t)(nextAttemptMs - millis());
  return online() || WiFi.status() != WL_CONNECTED || left < 0 ? 0 : (uint32_t)left;
}

bool online() { return WiFi.status() == WL_CONNECTED && mqtt.connected(); }

bool timeValid() { return time(nullptr) >= NIMBUS_TELEMETRY_TS_MIN; }

int8_t rssi() {
  if (WiFi.status() != WL_CONNECTED) return -120;
  const int v = WiFi.RSSI();
  return (int8_t)(v < -120 ? -120 : (v > 0 ? 0 : v));
}

bool publish(Topic t, const char* payload) {
  if (!mqtt.connected()) return false;
  const bool retain = t == STATUS ? NIMBUS_RETAIN_STATUS : false;
  const int qos = t == TELEMETRY ? NIMBUS_QOS_TELEMETRY : (t == STATUS ? NIMBUS_QOS_STATUS : NIMBUS_QOS_ALERT);
  return mqtt.publish(topicFor(t), payload, retain, qos);
}

void pump(uint32_t ms) {
  const uint32_t start = millis();
  while (millis() - start < ms && mqtt.connected()) {
    mqtt.loop();
    delay(10);
  }
}

void disconnect() {
  if (mqtt.connected()) mqtt.disconnect();
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
}

}  // namespace net
