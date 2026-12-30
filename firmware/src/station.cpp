#include "station.h"

#include <Arduino.h>
#include <math.h>
#include <string.h>
#include <time.h>

#include "config.h"
#include "conversions.h"
#include "edge.h"
#include "net.h"
#include "nimbus_contract.h"
#include "payload.h"
#include "ring_buffer.h"
#include "secrets.h"
#include "sensors.h"
#include "ui.h"
#include "validate.h"

namespace station {

namespace {

constexpr uint16_t OUTBOX_SLOTS = 64;  // 64 min always-on, 5 h 20 min at 5 min in battery mode

// An alert waits here until the broker confirms it. A "rain now" that arrives two hours late is
// noise, so an old one is dropped.
struct PendingAlert {
  uint32_t ts;  // when it happened
  nimbus::AlertType type;
  float p;
  char detail[60];
};
uint32_t maxAgeS(nimbus::AlertType t) { return t == nimbus::ALERT_RAIN_NOW ? 600 : 3600; }

// Survives deep sleep. Must stay trivially constructible (see ring_buffer.h).
struct RtcState {
  uint32_t magic;
  uint32_t seq;
  uint32_t clock;       // when the clock was first set; before that, dates are seconds since power-on
  uint32_t interval_s;  // 0 = default for the mode
  char expected_model[16];
  nimbus::FaultLatch faults;
  uint32_t dropped;
  nimbus::ForecastLatch forecast;
  nimbus::RainNowLatch rain_now;
  nimbus::PressureHistory pressure;
  nimbus::RingBuffer<nimbus::Reading, OUTBOX_SLOTS> outbox;
  nimbus::RingBuffer<PendingAlert, 4> alerts;
};
// Changes whenever the layout changes, so new firmware never reads old garbage.
constexpr uint32_t RTC_MAGIC = 0x4E494D01u ^ (uint32_t)sizeof(RtcState);
RTC_DATA_ATTR RtcState rtc;

uint8_t stationMode = nimbus::MODE_ALWAYS_ON;
Snapshot snap{};

// Until NTP answers, the chip's clock counts from power-on, also through deep sleep. Readings,
// alerts and pressure are stamped with it, then moved to the real time by setDates().
uint32_t bootClock = 0;  // the chip's clock when this wake began
uint32_t bootMs = 0;

bool dated(uint32_t ts) { return ts >= NIMBUS_TELEMETRY_TS_MIN; }

uint32_t sincePowerOn() { return bootClock + (millis() - bootMs) / 1000 + 1; }  // never 0

// Does its work once, right after the first NTP answer.
void setDates() {
  if (dated(rtc.clock) || !net::timeValid()) return;
  if (!dated(bootClock)) {
    const uint32_t offset = (uint32_t)time(nullptr) - sincePowerOn();
    for (uint16_t i = 0; i < rtc.outbox.size(); ++i) rtc.outbox.at(i).ts += offset;
    for (uint16_t i = 0; i < rtc.alerts.size(); ++i) rtc.alerts.at(i).ts += offset;
    nimbus::shiftPressure(rtc.pressure, offset);
    if (rtc.rain_now.last_wet_ts) rtc.rain_now.last_wet_ts += offset;
    if (snap.has_reading) snap.last.ts += offset;
  }
  rtc.clock = (uint32_t)time(nullptr);
}

uint32_t nowTs() {
  setDates();
  return dated(rtc.clock) ? (uint32_t)time(nullptr) : sincePowerOn();
}

void queueAlert(nimbus::AlertType type, float p, const char* detail) {
  PendingAlert a{};
  a.ts = nowTs();
  a.type = type;
  a.p = p;
  strlcpy(a.detail, detail, sizeof a.detail);
  rtc.alerts.push(a);  // full = the oldest one goes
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
  if (!(snap.faults & nimbus::FAULT_P)) nimbus::addPressure(rtc.pressure, r.ts, r.p);
  snap.tend3h = nimbus::tendency3h(rtc.pressure, r.ts);
  const float t_for_sea = isnan(r.t) ? 15.0f : r.t;
  snap.p_sea = isnan(r.p) ? NAN : nimbus::seaLevelPressure(r.p, STATION_ALTITUDE_M, t_for_sea);
  snap.dew_point = nimbus::dewPoint(r.t, r.h);

  const nimbus::LogisticModel& m = nimbus::builtinModel();
  snap.from_model = m.trained && dated(r.ts);  // the model needs the hour of the day
  char d[60];
  if (snap.from_model) {
    float x[nimbus::EDGE_FEATURES];
    nimbus::edgeFeatures(snap.tend3h, r.h, localHour(r.ts), x);
    snap.rain_p = nimbus::predictRain(m, x);
    snap.rain_predicted = !isnan(snap.rain_p) && snap.rain_p >= m.threshold;
    snap.forecast = isnan(snap.rain_p) ? "Not enough readings yet"
                                       : (snap.rain_predicted ? "Edge model: rain likely" : "Edge model: dry");
    if (nimbus::updateForecastLatch(rtc.forecast, snap.rain_p, m.threshold)) {
      snprintf(d, sizeof d, "edge model %s", m.version);
      queueAlert(nimbus::ALERT_RAIN_FORECAST, snap.rain_p, d);
    }
  } else {
    const nimbus::RuleForecast f = nimbus::zambrettiRule(snap.p_sea, snap.tend3h);
    snap.rain_p = NAN;
    snap.rain_predicted = f.rain;
    snap.forecast = f.text;
    if (nimbus::updateForecastLatch(rtc.forecast, f.rain ? 1.0f : 0.0f, 0.5f)) {
      snprintf(d, sizeof d, "rule: %s", f.text);
      queueAlert(nimbus::ALERT_RAIN_FORECAST, NAN, d);
    }
  }
}

// Sends the alert for the current sensor problems, if the server doesn't know them yet.
void sendFault() {
  const uint16_t faults = snap.has_reading ? snap.faults & ~(uint16_t)nimbus::FAULT_TS : 0;
  const uint32_t now = nowTs();
  if (!nimbus::faultDue(rtc.faults, faults, now) || !net::online()) return;
  char d[60], buf[200];
  describeFaults(faults, d, sizeof d);
  if (nimbus::formatAlert(now, nimbus::ALERT_SENSOR_FAULT, NAN, d, buf, sizeof buf) < 0) return;
  if (net::publish(net::ALERT, buf)) nimbus::faultDelivered(rtc.faults, faults, now);
}

}  // namespace

void begin(uint8_t m, bool cold) {
  stationMode = m;
  bootClock = (uint32_t)time(nullptr);
  bootMs = millis();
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

  // Without a clock yet the reading is kept: setDates() gives it its real time later.
  const uint16_t blocking = snap.faults & nimbus::FAULT_BLOCKING & ~(uint16_t)nimbus::FAULT_TS;
  if (blocking) {
    ++rtc.dropped;  // required field missing: the contract forbids publishing it
    char d[60];
    describeFaults(blocking, d, sizeof d);
    Serial.printf("[measure] seq %lu not publishable (%s)\n", (unsigned long)r.seq, d);
    return;
  }
  if (rtc.outbox.push(r)) ++rtc.dropped;
  Serial.printf("[measure] seq %lu t=%.1f h=%.1f p=%.2f light=%.2f rain=%.2f%s queued=%u\n",
                (unsigned long)r.seq, r.t, r.h, r.p, r.light, r.rain_a, r.rain_wet ? " WET" : "",
                rtc.outbox.size());
}

void pollRain(bool woken) {
  if (!nimbus::updateRainNowLatch(rtc.rain_now, woken || sensors::rainWet(), nowTs())) return;
  queueAlert(nimbus::ALERT_RAIN_NOW, NAN, "rain plate comparator");
  ui::chirp(3);
}

bool rainWakeUseful() { return nimbus::rainNowArmed(rtc.rain_now, nowTs()); }

void flush() {
  if (!dated(nowTs())) return;  // the contract requires a real date

  // Alerts first: they are what someone is waiting for.
  char buf[320];
  while (!rtc.alerts.empty()) {
    const PendingAlert& a = rtc.alerts.oldest();
    if (nowTs() - a.ts <= maxAgeS(a.type)) {
      if (!net::online()) break;
      if (nimbus::formatAlert(a.ts, a.type, a.p, a.detail, buf, sizeof buf) > 0 && !net::publish(net::ALERT, buf))
        break;  // no PUBACK: keep it, retry later
    }
    rtc.alerts.pop();
  }
  sendFault();
  while (!rtc.outbox.empty() && net::online()) {
    if (nimbus::formatTelemetry(rtc.outbox.oldest(), NIMBUS_FW_VERSION, buf, sizeof buf) < 0) {
      rtc.outbox.pop();  // cannot happen with a 320-byte buffer; never wedge the queue
      continue;
    }
    if (!net::publish(net::TELEMETRY, buf)) break;
    rtc.outbox.pop();
  }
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
