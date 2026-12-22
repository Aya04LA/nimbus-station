#include "station.h"

#include <Arduino.h>
#include <math.h>
#include <string.h>
#include <time.h>

#include "config.h"
#include "conversions.h"
#include "edge.h"
#include "net.h"
#include "payload.h"
#include "ring_buffer.h"
#include "secrets.h"
#include "sensors.h"
#include "ui.h"
#include "validate.h"

namespace station {

namespace {

constexpr uint16_t OUTBOX_SLOTS = 64;  // 64 min always-on, 5 h 20 min at 5 min in battery mode

// Survives deep sleep. Must stay trivially constructible (see ring_buffer.h).
struct RtcState {
  uint32_t magic;
  uint32_t seq;
  uint32_t interval_s;  // 0 = default for the mode
  char expected_model[16];
  uint16_t last_faults;
  uint32_t dropped;
  nimbus::ForecastLatch forecast;
  nimbus::RainNowLatch rain_now;
  nimbus::PressureHistory pressure;
  nimbus::RingBuffer<nimbus::Reading, OUTBOX_SLOTS> outbox;
};
// Changes whenever the layout changes, so new firmware never reads old garbage.
constexpr uint32_t RTC_MAGIC = 0x4E494D00u ^ (uint32_t)sizeof(RtcState);
RTC_DATA_ATTR RtcState rtc;

// Alerts are live-only: a "rain now" that arrives two hours late is noise. When offline
// they still show on the LED and buzzer, and are dropped here.
struct PendingAlert {
  nimbus::AlertType type;
  float p;
  char detail[80];
};
PendingAlert alerts[4];
uint8_t alertCount = 0;

uint8_t stationMode = nimbus::MODE_ALWAYS_ON;
Snapshot snap{};

uint32_t nowTs() { return net::timeValid() ? (uint32_t)time(nullptr) : 0; }

void queueAlert(nimbus::AlertType type, float p, const char* detail) {
  if (alertCount >= sizeof alerts / sizeof alerts[0]) return;
  PendingAlert& a = alerts[alertCount++];
  a.type = type;
  a.p = p;
  strlcpy(a.detail, detail ? detail : "", sizeof a.detail);
  Serial.printf("[alert] %s %s\n", nimbus::alertTypeName(type), a.detail);
}

float localHour(uint32_t ts) {
  time_t t = ts;
  struct tm tm;
  localtime_r(&t, &tm);
  return tm.tm_hour + tm.tm_min / 60.0f;
}

void describeFaults(uint16_t f, char* out, size_t cap) {
  static const char* names[] = {"ts", "t", "h", "p", "t_bmp", "light", "rain_a", "vbat", "rssi"};
  out[0] = '\0';
  for (int i = 0; i < 9; ++i) {
    if (!(f & (1 << i))) continue;
    if (out[0]) strlcat(out, ",", cap);
    strlcat(out, names[i], cap);
  }
}

void runEdge(const nimbus::Reading& r) {
  const bool haveTime = r.ts != 0;
  if (haveTime && !(snap.faults & nimbus::FAULT_P)) nimbus::addPressure(rtc.pressure, r.ts, r.p);
  snap.tend3h = haveTime ? nimbus::tendency3h(rtc.pressure, r.ts) : NAN;
  const float t_for_sea = isnan(r.t) ? 15.0f : r.t;
  snap.p_sea = isnan(r.p) ? NAN : nimbus::seaLevelPressure(r.p, STATION_ALTITUDE_M, t_for_sea);
  snap.dew_point = nimbus::dewPoint(r.t, r.h);

  const nimbus::LogisticModel& m = nimbus::builtinModel();
  snap.model_trained = m.trained;
  if (m.trained) {
    float x[nimbus::EDGE_FEATURES];
    nimbus::edgeFeatures(snap.tend3h, r.h, haveTime ? localHour(r.ts) : NAN, x);
    snap.rain_p = nimbus::predictRain(m, x);
    snap.rain_predicted = !isnan(snap.rain_p) && snap.rain_p >= m.threshold;
    snap.forecast = snap.rain_predicted ? "Edge model: rain likely" : "Edge model: dry";
    if (nimbus::updateForecastLatch(rtc.forecast, snap.rain_p, m.threshold)) {
      char d[48];
      snprintf(d, sizeof d, "edge model %s", m.version);
      queueAlert(nimbus::ALERT_RAIN_FORECAST, snap.rain_p, d);
    }
  } else {
    const nimbus::RuleForecast f = nimbus::zambrettiRule(snap.p_sea, snap.tend3h);
    snap.rain_p = NAN;
    snap.rain_predicted = f.rain;
    snap.forecast = f.text;
    if (nimbus::updateForecastLatch(rtc.forecast, f.rain ? 1.0f : 0.0f, 0.5f)) {
      char d[80];
      snprintf(d, sizeof d, "rule: %s", f.text);
      queueAlert(nimbus::ALERT_RAIN_FORECAST, NAN, d);
    }
  }
}

}  // namespace

void begin(uint8_t m, bool cold) {
  stationMode = m;
  if (cold || rtc.magic != RTC_MAGIC) {
    memset(&rtc, 0, sizeof rtc);
    rtc.magic = RTC_MAGIC;
  }
  snap.tend3h = snap.p_sea = snap.dew_point = snap.rain_p = NAN;
  snap.forecast = "Waiting for the first reading";
}

uint32_t intervalS() {
  if (rtc.interval_s) return rtc.interval_s;
  return stationMode == nimbus::MODE_BATTERY ? INTERVAL_BATTERY_S : INTERVAL_ALWAYS_ON_S;
}

void onConfig(const char* json, size_t len) {
  nimbus::ConfigUpdate c;
  if (!nimbus::parseConfig(json, len, c)) {
    Serial.println("[config] ignored a malformed config message");
    return;
  }
  if (c.has_interval) rtc.interval_s = c.interval_s;
  if (c.has_edge_model) {
    strlcpy(rtc.expected_model, c.edge_model, sizeof rtc.expected_model);
    if (strcmp(c.edge_model, nimbus::builtinModel().version) != 0)
      Serial.printf("[config] server expects edge model %s, this firmware has %s\n", c.edge_model,
                    nimbus::builtinModel().version);
  }
  Serial.printf("[config] interval %lu s\n", (unsigned long)intervalS());
}

void measure() {
  nimbus::Reading r{};
  r.mode = stationMode;
  r.seq = rtc.seq++;
  r.ts = nowTs();
  r.rssi = net::rssi();
  sensors::read(r, stationMode == nimbus::MODE_BATTERY);
  nimbus::sanitize(r);
  snap.faults = nimbus::validateReading(r);
  snap.last = r;
  snap.has_reading = true;

  runEdge(r);

  // A sensor problem is reported once when it appears (or changes), not every reading.
  const uint16_t sensorFaults = snap.faults & ~(uint16_t)nimbus::FAULT_TS;
  if (sensorFaults && sensorFaults != rtc.last_faults) {
    char d[80];
    describeFaults(sensorFaults, d, sizeof d);
    queueAlert(nimbus::ALERT_SENSOR_FAULT, NAN, d);
  }
  rtc.last_faults = sensorFaults;

  if (snap.faults & nimbus::FAULT_BLOCKING) {
    ++rtc.dropped;  // required field missing (or no clock yet): the contract forbids publishing it
    char d[80];
    describeFaults(snap.faults & nimbus::FAULT_BLOCKING, d, sizeof d);
    Serial.printf("[measure] seq %lu not publishable (%s)\n", (unsigned long)r.seq, d);
    return;
  }
  if (rtc.outbox.push(r)) ++rtc.dropped;
  Serial.printf("[measure] seq %lu t=%.1f h=%.1f p=%.2f light=%.2f rain=%.2f%s queued=%u\n",
                (unsigned long)r.seq, r.t, r.h, r.p, r.light, r.rain_a, r.rain_wet ? " WET" : "",
                rtc.outbox.size());
}

bool pollRain() {
  if (!nimbus::updateRainNowLatch(rtc.rain_now, sensors::rainWet(), nowTs())) return false;
  queueAlert(nimbus::ALERT_RAIN_NOW, NAN, "rain plate comparator");
  ui::chirp(3);
  return true;
}

void flush() {
  char buf[320];
  while (!rtc.outbox.empty() && net::online()) {
    if (nimbus::formatTelemetry(rtc.outbox.oldest(), NIMBUS_FW_VERSION, buf, sizeof buf) < 0) {
      rtc.outbox.pop();  // cannot happen with a 320-byte buffer; never wedge the queue
      continue;
    }
    if (!net::publish(net::TELEMETRY, buf)) break;  // no PUBACK: keep it, retry later
    rtc.outbox.pop();
  }
  const uint32_t ts = nowTs();
  for (uint8_t i = 0; i < alertCount; ++i) {
    const PendingAlert& a = alerts[i];
    if (ts == 0 || !net::online()) break;
    if (nimbus::formatAlert(ts, a.type, a.p, a.detail[0] ? a.detail : nullptr, buf, sizeof buf) > 0)
      net::publish(net::ALERT, buf);
  }
  alertCount = 0;
}

nimbus::StationState uiState() {
  const uint16_t visible = snap.faults & ~(uint16_t)nimbus::FAULT_TS;
  return {sensors::rainWet(), snap.rain_predicted, visible != 0, net::online()};
}

const Snapshot& snapshot() { return snap; }
const nimbus::PressureHistory& pressureHistory() { return rtc.pressure; }
uint16_t outboxSize() { return rtc.outbox.size(); }
uint16_t outboxCapacity() { return OUTBOX_SLOTS; }
uint32_t dropped() { return rtc.dropped; }
const char* expectedModel() { return rtc.expected_model; }
uint8_t mode() { return stationMode; }

}  // namespace station
