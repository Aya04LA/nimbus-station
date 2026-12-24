// The virtual board: answers the firmware's calls to pins, sensors, Wi-Fi and the broker.
// Everything that decides anything (src/ and lib/nimbus_core/) is the real firmware, unchanged.
// Not simulated: battery mode, and the local web page of web.cpp.
#include <Adafruit_BMP280.h>
#include <Arduino.h>
#include <DHT.h>
#include <MQTT.h>
#include <WiFi.h>
#include <esp_random.h>

#include "config.h"
#include "station.h"
#include "web.h"

#define EXPORT(name) extern "C" __attribute__((export_name(#name)))
#define IMPORT(name) extern "C" __attribute__((import_module("board"), import_name(#name)))
IMPORT(serial) void hostSerial(const char* text, int length);
IMPORT(mqtt) void hostMqtt(const char* topic, int tl, const char* payload, int pl, int retained, int qos);

void setup();
void loop();

namespace {
constexpr uint32_t LOOP_DELAY_MS = 5;  // the delay at the end of loop() in main.cpp

struct {
  float t = 18, h = 60, p = 1013;
  float light = 0.6f, water = 0;  // 0..1
  bool dht = true, bmp = true, wifi = true, broker = true;
} in;

uint64_t nowMs = 0;
uint32_t loopStepMs = LOOP_DELAY_MS;  // larger when fast-forwarding
double epochAtBoot = 0;
bool clockSet = false;
uint32_t duty[4] = {0, 0, 0, 0};
uint32_t toneHz = 0;
uint32_t noise = 1;
char configMessage[96] = "";
bool configPending = false;

float jitter(float amplitude) {  // small sensor noise
  return amplitude * ((float)(esp_random() % 2001) / 1000.0f - 1.0f);
}
}  // namespace

SerialPort Serial;
WiFiStation WiFi;
TwoWire Wire;

// ---------------------------------------------------------------- Arduino core
uint32_t millis() { return (uint32_t)nowMs; }
void delay(uint32_t ms) { nowMs += ms == LOOP_DELAY_MS ? loopStepMs : ms; }
void pinMode(int, int) {}
void digitalWrite(int, int) {}
void analogReadResolution(int) {}
void ledcSetup(uint8_t, uint32_t, uint8_t) {}
void ledcAttachPin(uint8_t, uint8_t) {}
void ledcWrite(uint8_t channel, uint32_t value) { duty[channel & 3] = value; }
void ledcWriteTone(uint8_t, uint32_t hz) { toneHz = hz; }

int digitalRead(int pin) {
  if (pin == PIN_RAIN_DO) return in.water > 0.3f ? LOW : HIGH;  // the comparator module
  return HIGH;                                                  // PIN_MODE: no jumper, USB mode
}

uint32_t analogReadMilliVolts(int pin) {
  float mv = 0;
  if (pin == PIN_LDR) mv = LDR_MV_DARK + in.light * (LDR_MV_BRIGHT - LDR_MV_DARK);
  if (pin == PIN_RAIN_AO) mv = RAIN_MV_DRY + in.water * (RAIN_MV_WET - RAIN_MV_DRY);
  mv += jitter(8);
  return mv > 0 ? (uint32_t)mv : 0;
}

uint32_t esp_random() {  // xorshift: the same run every time
  noise ^= noise << 13;
  noise ^= noise >> 17;
  noise ^= noise << 5;
  return noise;
}

void SerialPort::printf(const char* format, ...) {
  char line[400];
  va_list args;
  va_start(args, format);
  const int n = vsnprintf(line, sizeof line, format, args);
  va_end(args);
  if (n > 0) hostSerial(line, n < (int)sizeof line ? n : (int)sizeof line - 1);
}
void SerialPort::println(const char* line) { printf("%s\n", line); }

// ---------------------------------------------------------------- clock (set by NTP over Wi-Fi)
void configTzTime(const char*, const char*, const char*) {}
time_t simTime(time_t* out) {
  if (in.wifi) clockSet = true;
  const time_t t = (time_t)((clockSet ? epochAtBoot : 0) + nowMs / 1000);
  if (out) *out = t;
  return t;
}
struct tm* simLocaltime(const time_t* t, struct tm* out) {
  const time_t local = *t + 3600;  // TZ_INFO "<+01>-1"
  return gmtime_r(&local, out);
}

// ---------------------------------------------------------------- sensors
float DHT::readTemperature(bool, bool) { return in.dht ? roundf((in.t + jitter(0.1f)) * 10) / 10 : NAN; }
float DHT::readHumidity(bool) {
  return in.dht ? fminf(100, fmaxf(0, roundf((in.h + jitter(0.3f)) * 10) / 10)) : NAN;
}
bool Adafruit_BMP280::begin(uint8_t address) { return address == 0x76; }
bool Adafruit_BMP280::takeForcedMeasurement() { return in.bmp; }
float Adafruit_BMP280::readTemperature() { return in.t + 0.4f + jitter(0.05f); }
float Adafruit_BMP280::readPressure() { return (in.p + jitter(0.03f)) * 100; }

// ---------------------------------------------------------------- Wi-Fi and broker
int WiFiStation::status() { return in.wifi ? WL_CONNECTED : WL_DISCONNECTED; }
int WiFiStation::RSSI() { return -58 + (int)jitter(4); }

static void sent(const char* topic, const char* payload, bool retained, int qos) {
  hostMqtt(topic, (int)strlen(topic), payload, (int)strlen(payload), retained, qos);
}
void MQTTClient::setWill(const char* topic, const char* payload, bool, int) {
  strlcpy(willTopic_, topic, sizeof willTopic_);
  strlcpy(will_, payload, sizeof will_);
}
bool MQTTClient::connect(const char*, const char*, const char*) { return connected_ = in.wifi && in.broker; }
bool MQTTClient::connected() {
  if (connected_ && !(in.wifi && in.broker)) {
    connected_ = false;
    if (in.broker) sent(willTopic_, will_, true, 1);  // the broker notices and publishes the will
  }
  return connected_;
}
void MQTTClient::disconnect() { connected_ = false; }
bool MQTTClient::publish(const char* topic, const char* payload, bool retained, int qos) {
  if (!connected()) return false;
  sent(topic, payload, retained, qos);
  return true;
}
bool MQTTClient::subscribe(const char* topic, int) {
  strlcpy(configTopic_, topic, sizeof configTopic_);
  configPending = configMessage[0] != '\0';  // a retained message arrives on subscribe
  return true;
}
bool MQTTClient::loop() {
  if (configPending && callback_) {
    configPending = false;
    callback_(this, configTopic_, configMessage, (int)strlen(configMessage));
  }
  return connected();
}

// ---------------------------------------------------------------- web.cpp is not simulated
void web::begin() {}
void web::loop() {}

// ---------------------------------------------------------------- called by the page
EXPORT(boot) void boot(double epoch_s, uint32_t interval_s) {
  epochAtBoot = epoch_s;
  noise = (uint32_t)epoch_s | 1;
  snprintf(configMessage, sizeof configMessage, "{\"interval_s\":%u}", (unsigned)interval_s);
  setup();
}
// Runs the firmware for `ms` of its own time. A larger step is faster but coarser.
EXPORT(run) void run(uint32_t ms, uint32_t step_ms) {
  loopStepMs = step_ms;
  const uint64_t end = nowMs + ms;
  while (nowMs < end) loop();
  loopStepMs = LOOP_DELAY_MS;
}
EXPORT(weather) void weather(float t, float h, float p, float light, float water) {
  in.t = t;
  in.h = h;
  in.p = p;
  in.light = light;
  in.water = water;
}
EXPORT(plugs) void plugs(int dht, int bmp, int wifi, int broker) {
  in.dht = dht;
  in.bmp = bmp;
  in.wifi = wifi;
  in.broker = broker;
}
EXPORT(led) uint32_t led() { return duty[0] << 16 | duty[1] << 8 | duty[2]; }
EXPORT(tone) uint32_t tone() { return toneHz; }
EXPORT(clock) double clock_s() { return epochAtBoot + (double)nowMs / 1000; }
EXPORT(queued) int queued() { return station::outboxSize(); }
EXPORT(rain_p) float rainP() { return station::snapshot().rain_p; }
EXPORT(tendency) float tendency() { return station::snapshot().tend3h; }
EXPORT(pattern) int pattern() { return nimbus::choosePattern(station::uiState()); }
