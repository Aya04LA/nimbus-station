// Unit tests for nimbus_core, run on the PC: pio test -e native
#include <math.h>
#include <string.h>
#include <unity.h>

#include <initializer_list>

#include "conversions.h"
#include "edge.h"
#include "payload.h"
#include "pressure_history.h"
#include "ring_buffer.h"
#include "ui_state.h"
#include "validate.h"

using namespace nimbus;

void setUp() {}
void tearDown() {}

static Reading goodReading() {
  Reading r{};
  r.ts = 1798000000;
  r.seq = 42;
  r.t = 14.6f;
  r.h = 71.2f;
  r.p = 1003.4f;
  r.t_bmp = 15.1f;
  r.light = 0.63f;
  r.rain_a = 0.02f;
  r.vbat = NAN;
  r.rssi = -61;
  r.rain_wet = false;
  r.mode = MODE_ALWAYS_ON;
  return r;
}

// ---------------------------------------------------------------- conversions
void test_sea_level_pressure_is_identity_at_sea_level() {
  TEST_ASSERT_FLOAT_WITHIN(0.001f, 1000.0f, seaLevelPressure(1000.0f, 0.0f, 15.0f));
}

void test_sea_level_pressure_adds_about_12_hpa_per_100_m() {
  // ~1.2 hPa per 10 m near sea level.
  const float p0 = seaLevelPressure(1000.0f, 100.0f, 15.0f);
  TEST_ASSERT_FLOAT_WITHIN(0.5f, 1011.9f, p0);
}

void test_dew_point_equals_temperature_at_saturation() {
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 20.0f, dewPoint(20.0f, 100.0f));
}

void test_dew_point_known_value() {
  // 25 degC at 60 % RH -> 16.7 degC (Magnus).
  TEST_ASSERT_FLOAT_WITHIN(0.1f, 16.7f, dewPoint(25.0f, 60.0f));
  TEST_ASSERT_TRUE(isnan(dewPoint(25.0f, 0.0f)));
}

void test_normalize_clamps_and_supports_inverted_scale() {
  TEST_ASSERT_EQUAL_FLOAT(0.5f, normalize(50, 0, 100));
  TEST_ASSERT_EQUAL_FLOAT(0.0f, normalize(-10, 0, 100));
  TEST_ASSERT_EQUAL_FLOAT(1.0f, normalize(130, 0, 100));
  // Rain plate: 3100 mV dry -> 0, 1100 mV soaked -> 1.
  TEST_ASSERT_FLOAT_WITHIN(1e-5f, 0.0f, normalize(3100, 3100, 1100));
  TEST_ASSERT_FLOAT_WITHIN(1e-5f, 1.0f, normalize(1100, 3100, 1100));
  TEST_ASSERT_FLOAT_WITHIN(1e-5f, 0.5f, normalize(2100, 3100, 1100));
}

void test_battery_divider_doubles() { TEST_ASSERT_FLOAT_WITHIN(1e-5f, 4.02f, batteryVolts(2010)); }

// ---------------------------------------------------------------- validation
void test_median3() {
  TEST_ASSERT_EQUAL_FLOAT(2.0f, median3(3, 1, 2));
  TEST_ASSERT_EQUAL_FLOAT(2.0f, median3(2, 2, 9));
  TEST_ASSERT_EQUAL_FLOAT(1.5f, median3(1, NAN, 2));
  TEST_ASSERT_EQUAL_FLOAT(7.0f, median3(NAN, 7, NAN));
  TEST_ASSERT_TRUE(isnan(median3(NAN, NAN, NAN)));
}

void test_in_range_rejects_nan() {
  TEST_ASSERT_TRUE(inRange(0, 0, 1));
  TEST_ASSERT_FALSE(inRange(NAN, 0, 1));
  TEST_ASSERT_FALSE(inRange(1.01f, 0, 1));
}

void test_good_reading_has_no_faults() { TEST_ASSERT_EQUAL_UINT16(0, validateReading(goodReading())); }

void test_contract_ranges_flag_each_field() {
  Reading r = goodReading();
  r.t = 61;
  r.h = NAN;
  r.p = 869;
  r.ts = 0;
  const uint16_t f = validateReading(r);
  TEST_ASSERT_TRUE(f & FAULT_T);
  TEST_ASSERT_TRUE(f & FAULT_H);
  TEST_ASSERT_TRUE(f & FAULT_P);
  TEST_ASSERT_TRUE(f & FAULT_TS);
  TEST_ASSERT_FALSE(f & FAULT_LIGHT);
}

void test_exact_contract_limits_and_which_faults_block() {
  const struct { float Reading::*field; float lo, hi; uint16_t fault; bool blocks; } fields[] = {
      {&Reading::t, -40, 60, FAULT_T, true},          {&Reading::h, 0, 100, FAULT_H, true},
      {&Reading::p, 870, 1085, FAULT_P, true},        {&Reading::t_bmp, -40, 85, FAULT_T_BMP, false},
      {&Reading::light, 0, 1, FAULT_LIGHT, true},     {&Reading::rain_a, 0, 1, FAULT_RAIN_A, true},
      {&Reading::vbat, 0, 5, FAULT_VBAT, false}};
  for (const auto& f : fields) {
    Reading r = goodReading();
    for (float ok : {f.lo, f.hi}) {
      r.*f.field = ok;
      TEST_ASSERT_EQUAL_UINT16(0, validateReading(r));
    }
    for (float bad : {f.lo - 0.01f, f.hi + 0.01f}) {
      r.*f.field = bad;
      TEST_ASSERT_EQUAL_UINT16(f.fault, validateReading(r));
    }
    TEST_ASSERT_EQUAL(f.blocks, (FAULT_BLOCKING & f.fault) != 0);
  }
  Reading r = goodReading();
  r.ts = 1700000000;
  r.rssi = 0;
  TEST_ASSERT_EQUAL_UINT16(0, validateReading(r));
  r.ts = 1699999999;
  r.rssi = 1;
  TEST_ASSERT_EQUAL_UINT16(FAULT_TS | FAULT_RSSI, validateReading(r));
  r.rssi = -121;
  TEST_ASSERT_TRUE(validateReading(r) & FAULT_RSSI);
}

void test_sanitize_drops_bad_optional_fields_only() {
  Reading r = goodReading();
  r.t_bmp = 120;
  r.vbat = 7;
  TEST_ASSERT_EQUAL_UINT16(0, validateReading(r) & FAULT_BLOCKING);
  sanitize(r);
  TEST_ASSERT_TRUE(isnan(r.t_bmp));
  TEST_ASSERT_TRUE(isnan(r.vbat));
  TEST_ASSERT_EQUAL_UINT16(0, validateReading(r));
}

void test_station_id_rule() {
  TEST_ASSERT_TRUE(isValidStationId("node1"));
  TEST_ASSERT_TRUE(isValidStationId("roof-2"));
  TEST_ASSERT_FALSE(isValidStationId("no"));
  TEST_ASSERT_FALSE(isValidStationId("Node1"));
  TEST_ASSERT_FALSE(isValidStationId("node/1"));
  TEST_ASSERT_FALSE(isValidStationId("node+1"));
  TEST_ASSERT_FALSE(isValidStationId(nullptr));
  TEST_ASSERT_TRUE(isValidStationId("a23456789-123456789-123456789-12"));    // 32
  TEST_ASSERT_FALSE(isValidStationId("a23456789-123456789-123456789-123"));  // 33
}

// ---------------------------------------------------------------- ring buffer
void test_ring_buffer_fifo_and_overwrite() {
  static RingBuffer<int, 3> b;  // static = zero-initialised, as in RTC memory
  TEST_ASSERT_TRUE(b.empty());
  TEST_ASSERT_FALSE(b.push(1));
  TEST_ASSERT_FALSE(b.push(2));
  TEST_ASSERT_FALSE(b.push(3));
  TEST_ASSERT_TRUE(b.full());
  TEST_ASSERT_TRUE(b.push(4));  // drops 1
  TEST_ASSERT_EQUAL_INT(2, b.oldest());
  TEST_ASSERT_EQUAL_INT(4, b.newest());
  TEST_ASSERT_TRUE(b.pop());
  TEST_ASSERT_EQUAL_INT(3, b.oldest());
  TEST_ASSERT_TRUE(b.pop());
  TEST_ASSERT_TRUE(b.pop());
  TEST_ASSERT_FALSE(b.pop());
  TEST_ASSERT_TRUE(b.empty());
}

void test_ring_buffer_recovers_from_corrupt_rtc_memory() {
  RingBuffer<int, 4> b;
  b.head = 900;  // garbage after a brown-out
  b.count = 77;
  b.push(5);
  TEST_ASSERT_EQUAL_UINT16(1, b.size());
  TEST_ASSERT_EQUAL_INT(5, b.oldest());
}

void test_ring_buffer_recovers_when_only_one_index_is_corrupt() {
  RingBuffer<int, 4> b;
  b.head = 4;
  b.count = 1;
  b.push(5);
  TEST_ASSERT_EQUAL_UINT16(1, b.size());
  b.head = 0;
  b.count = 5;
  b.push(6);
  TEST_ASSERT_EQUAL_UINT16(1, b.size());
  TEST_ASSERT_EQUAL_INT(6, b.oldest());
}

void test_ring_buffer_keeps_readings_in_order() {
  static RingBuffer<Reading, 4> b;
  for (uint32_t i = 0; i < 6; ++i) {
    Reading r = goodReading();
    r.seq = i;
    b.push(r);
  }
  for (uint16_t i = 0; i < b.size(); ++i) TEST_ASSERT_EQUAL_UINT32(2 + i, b.at(i).seq);
}

// ---------------------------------------------------------------- pressure tendency
static void fillLinear(PressureHistory& h, uint32_t t0, uint32_t minutes, float p0, float per3h) {
  h.clear();
  for (uint32_t m = 0; m <= minutes; m += 5) addPressure(h, t0 + m * 60, p0 + per3h * m / 180.0f);
}

void test_tendency_recovers_a_linear_fall() {
  static PressureHistory h;
  const uint32_t t0 = 1798000000;
  fillLinear(h, t0, 180, 1010.0f, -3.0f);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, -3.0f, tendency3h(h, t0 + 180 * 60));
}

void test_tendency_ignores_samples_older_than_3h() {
  static PressureHistory h;
  const uint32_t t0 = 1798000000;
  h.clear();
  addPressure(h, t0, 950.0f);  // 4 h old outlier: must not count
  for (uint32_t m = 60; m <= 240; m += 5) addPressure(h, t0 + m * 60, 1010.0f);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 0.0f, tendency3h(h, t0 + 240 * 60));
}

void test_tendency_needs_45_minutes() {
  static PressureHistory h;
  const uint32_t t0 = 1798000000;
  fillLinear(h, t0, 40, 1010.0f, -6.0f);
  TEST_ASSERT_TRUE(isnan(tendency3h(h, t0 + 40 * 60)));
  fillLinear(h, t0, 45, 1010.0f, -6.0f);
  TEST_ASSERT_FLOAT_WITHIN(0.05f, -6.0f, tendency3h(h, t0 + 45 * 60));
}

void test_add_pressure_decimates_and_resets_on_clock_jump() {
  static PressureHistory h;
  h.clear();
  TEST_ASSERT_TRUE(addPressure(h, 1798000000, 1000));
  TEST_ASSERT_FALSE(addPressure(h, 1798000060, 1000));  // 1 min later: skipped
  TEST_ASSERT_TRUE(addPressure(h, 1798000300, 1000));
  TEST_ASSERT_FALSE(addPressure(h, 1798000400, NAN));
  TEST_ASSERT_TRUE(addPressure(h, 1797000000, 1000));  // clock went backwards
  TEST_ASSERT_EQUAL_UINT16(1, h.size());
}

void test_tendency_window_capacity_gap_and_future_samples() {
  static PressureHistory h;
  const uint32_t t0 = 1798000000;
  fillLinear(h, t0, 600, 1010.0f, -3.0f);  // 10 h: only the last 48 samples are kept
  TEST_ASSERT_EQUAL_UINT16(48, h.size());
  TEST_ASSERT_FLOAT_WITHIN(0.02f, -3.0f, tendency3h(h, t0 + 600 * 60));
  TEST_ASSERT_TRUE(isnan(tendency3h(h, t0 + 300 * 60)));  // everything lies in the future

  h.clear();
  TEST_ASSERT_TRUE(addPressure(h, t0, 1000));
  TEST_ASSERT_FALSE(addPressure(h, t0 + 269, 1000));
  TEST_ASSERT_TRUE(addPressure(h, t0 + 270, 1000));  // a battery wake a few seconds early
}

void test_shift_pressure_keeps_the_tendency() {
  static PressureHistory h;
  fillLinear(h, 30, 90, 1010.0f, -4.0f);  // dated in seconds since power-on
  shiftPressure(h, 1798000000);
  TEST_ASSERT_EQUAL_UINT32(1798000030, h.oldest().ts);
  TEST_ASSERT_FLOAT_WITHIN(0.02f, -4.0f, tendency3h(h, 1798000030 + 90 * 60));
}

// ---------------------------------------------------------------- edge model
void test_logistic_model_maths() {
  LogisticModel m = {"1.2.3", true, {0, 50, 0, 0}, {1, 10, 1, 1}, {-1.0f, 0.5f, 0, 0}, 0.2f, 0.5f};
  float x[EDGE_FEATURES];
  edgeFeatures(-2.0f, 80.0f, 6.0f, x);
  TEST_ASSERT_FLOAT_WITHIN(1e-5f, 1.0f, x[2]);  // sin(90 deg) at 06:00
  TEST_ASSERT_FLOAT_WITHIN(1e-5f, 0.0f, x[3]);
  // z = 0.2 + (-1)(-2) + 0.5 * (80 - 50) / 10 = 3.7
  TEST_ASSERT_FLOAT_WITHIN(1e-4f, 1.0f / (1.0f + expf(-3.7f)), predictRain(m, x));
  x[0] = NAN;
  TEST_ASSERT_TRUE(isnan(predictRain(m, x)));
}

// Check values computed in Python by nimbus-insights and listed in edge_model.h.
// A new edge_model.h brings new values: update them here.
void test_installed_model_matches_python() {
  const LogisticModel& m = builtinModel();
  TEST_ASSERT_TRUE(m.trained);
  TEST_ASSERT_EQUAL_STRING("1.0.0", m.version);
  const struct { float tend3h, rh, hour, p; } expected[] = {
      {-2.0f, 80.0f, 6.0f, 0.0635f}, {0.0f, 95.0f, 22.0f, 0.1940f}, {1.0f, 40.0f, 14.0f, 0.0440f}};
  for (const auto& e : expected) {
    float x[EDGE_FEATURES];
    edgeFeatures(e.tend3h, e.rh, e.hour, x);
    TEST_ASSERT_FLOAT_WITHIN(1e-4f, e.p, predictRain(m, x));
  }
}

// The latch re-arms at threshold - 0.1: at or below 0.1 it would stay silent after one alert.
void test_installed_model_can_alert_again() {
  TEST_ASSERT_TRUE(builtinModel().threshold > 0.1f);
  TEST_ASSERT_TRUE(builtinModel().threshold < 1.0f);
}

void test_zambretti_rule() {
  TEST_ASSERT_TRUE(zambrettiRule(1012, -3.5f).rain);
  TEST_ASSERT_TRUE(zambrettiRule(1012, -2.0f).rain);
  TEST_ASSERT_FALSE(zambrettiRule(1028, -2.0f).rain);
  TEST_ASSERT_TRUE(zambrettiRule(995, 0.0f).rain);
  TEST_ASSERT_FALSE(zambrettiRule(1025, 0.5f).rain);
  TEST_ASSERT_FALSE(zambrettiRule(995, 2.5f).rain);
  TEST_ASSERT_FALSE(zambrettiRule(1012, NAN).rain);
}

void test_forecast_latch_fires_once_with_hysteresis() {
  ForecastLatch l{};
  TEST_ASSERT_FALSE(updateForecastLatch(l, 0.3f, 0.5f));
  TEST_ASSERT_TRUE(updateForecastLatch(l, 0.55f, 0.5f));
  TEST_ASSERT_FALSE(updateForecastLatch(l, 0.7f, 0.5f));
  TEST_ASSERT_FALSE(updateForecastLatch(l, 0.45f, 0.5f));  // inside hysteresis: still latched
  TEST_ASSERT_FALSE(updateForecastLatch(l, 0.52f, 0.5f));
  TEST_ASSERT_FALSE(updateForecastLatch(l, 0.35f, 0.5f));  // re-armed
  TEST_ASSERT_TRUE(updateForecastLatch(l, 0.6f, 0.5f));
}

void test_rain_now_latch_flicker_and_next_shower() {
  RainNowLatch l{};
  const uint32_t t = 1798000000;
  TEST_ASSERT_FALSE(updateRainNowLatch(l, false, t));
  TEST_ASSERT_TRUE(updateRainNowLatch(l, true, t + 1));
  TEST_ASSERT_FALSE(updateRainNowLatch(l, true, t + 2));    // still wet: no repeat
  TEST_ASSERT_FALSE(rainNowArmed(l, t + 5000));             // however long it stays wet
  TEST_ASSERT_FALSE(updateRainNowLatch(l, false, t + 3));
  TEST_ASSERT_FALSE(updateRainNowLatch(l, true, t + 601));  // 599 s after the last drop
  TEST_ASSERT_FALSE(updateRainNowLatch(l, false, t + 602));
  TEST_ASSERT_FALSE(rainNowArmed(l, t + 1200));
  TEST_ASSERT_TRUE(rainNowArmed(l, t + 1201));
  TEST_ASSERT_TRUE(updateRainNowLatch(l, true, t + 1201));  // dry for 10 min: a new shower
}

void test_forecast_latch_ignores_nan_and_needs_the_full_hysteresis() {
  ForecastLatch l{};
  TEST_ASSERT_FALSE(updateForecastLatch(l, NAN, 0.5f));
  TEST_ASSERT_TRUE(updateForecastLatch(l, 0.5f, 0.5f));  // exactly at the threshold
  TEST_ASSERT_FALSE(updateForecastLatch(l, NAN, 0.5f));  // unknown is not "dry"
  TEST_ASSERT_TRUE(l.fired);
  updateForecastLatch(l, 0.41f, 0.5f);
  TEST_ASSERT_TRUE(l.fired);
  updateForecastLatch(l, 0.39f, 0.5f);
  TEST_ASSERT_FALSE(l.fired);
}

void test_fault_latch_waits_for_delivery_and_limits_repeats() {
  FaultLatch l{};
  const uint32_t t = 1798000000;
  TEST_ASSERT_FALSE(faultDue(l, 0, t));
  TEST_ASSERT_TRUE(faultDue(l, FAULT_P, t));
  TEST_ASSERT_TRUE(faultDue(l, FAULT_P, t + 60));  // not delivered yet: still due
  faultDelivered(l, FAULT_P, t + 60);
  TEST_ASSERT_FALSE(faultDue(l, FAULT_P, t + 90000));  // same fault for a day: told once
  TEST_ASSERT_TRUE(faultDue(l, FAULT_P | FAULT_H, t + 90001));  // a new one
  faultDelivered(l, FAULT_P | FAULT_H, t + 90001);
  TEST_ASSERT_FALSE(faultDue(l, FAULT_P, t + 90100));  // H is back
  TEST_ASSERT_FALSE(faultDue(l, FAULT_P | FAULT_H, t + 90200));  // H again, too soon
  TEST_ASSERT_TRUE(faultDue(l, FAULT_P | FAULT_H, t + 90001 + FAULT_REPEAT_S));
}

void test_battery_low() {
  TEST_ASSERT_FALSE(batteryLow(3.3f, 3.3f));
  TEST_ASSERT_TRUE(batteryLow(3.29f, 3.3f));
  TEST_ASSERT_FALSE(batteryLow(0.1f, 3.3f));  // no divider fitted
  TEST_ASSERT_FALSE(batteryLow(NAN, 3.3f));
}

// ---------------------------------------------------------------- payloads
void test_telemetry_matches_contract_example() {
  char buf[320];
  const int n = formatTelemetry(goodReading(), "1.0.0", buf, sizeof buf);
  TEST_ASSERT_GREATER_THAN(0, n);
  TEST_ASSERT_EQUAL_STRING(
      "{\"ts\":1798000000,\"seq\":42,\"t\":14.6,\"h\":71.2,\"p\":1003.40,\"t_bmp\":15.1,"
      "\"light\":0.630,\"rain_a\":0.020,\"rain_wet\":false,\"rssi\":-61,\"fw\":\"1.0.0\","
      "\"mode\":\"always_on\"}",
      buf);
  TEST_ASSERT_EQUAL_INT((int)strlen(buf), n);
}

void test_telemetry_battery_mode_includes_vbat_and_omits_missing_t_bmp() {
  Reading r = goodReading();
  r.mode = MODE_BATTERY;
  r.vbat = 4.02f;
  r.t_bmp = NAN;
  r.rain_wet = true;
  char buf[320];
  TEST_ASSERT_GREATER_THAN(0, formatTelemetry(r, "0.1.0", buf, sizeof buf));
  TEST_ASSERT_NOT_NULL(strstr(buf, "\"vbat\":4.02"));
  TEST_ASSERT_NOT_NULL(strstr(buf, "\"rain_wet\":true"));
  TEST_ASSERT_NOT_NULL(strstr(buf, "\"mode\":\"battery\""));
  TEST_ASSERT_NULL(strstr(buf, "t_bmp"));
}

void test_telemetry_never_sends_a_truncated_payload() {
  char buf[40];
  TEST_ASSERT_EQUAL_INT(-1, formatTelemetry(goodReading(), "1.0.0", buf, sizeof buf));
}

void test_alert_payload_and_escaping() {
  char buf[200];
  TEST_ASSERT_GREATER_THAN(0, formatAlert(1798000000, ALERT_RAIN_NOW, NAN, nullptr, buf, sizeof buf));
  TEST_ASSERT_EQUAL_STRING("{\"ts\":1798000000,\"type\":\"rain_now\",\"source\":\"edge\"}", buf);
  TEST_ASSERT_GREATER_THAN(0,
                           formatAlert(1798000000, ALERT_RAIN_FORECAST, 0.734f, "say \"hi\"\n", buf, sizeof buf));
  TEST_ASSERT_EQUAL_STRING(
      "{\"ts\":1798000000,\"type\":\"rain_forecast\",\"p\":0.734,\"source\":\"edge\","
      "\"detail\":\"say \\\"hi\\\"\\u000a\"}",
      buf);
}

void test_payload_details() {
  char buf[320];
  Reading r = goodReading();
  r.t = -0.04f;
  r.light = -0.0f;
  r.rain_a = -0.0f;
  formatTelemetry(r, "1.0.0", buf, sizeof buf);
  TEST_ASSERT_NULL(strstr(buf, "-0.0"));
  formatAlert(1798000000, ALERT_RAIN_FORECAST, 1.2f, "a\\b", buf, sizeof buf);
  TEST_ASSERT_NOT_NULL(strstr(buf, "\"p\":1.000"));
  TEST_ASSERT_NOT_NULL(strstr(buf, "a\\\\b"));
}

void test_config_edge_model_length() {
  ConfigUpdate c{};
  const char* fits = "{\"edge_model\":\"10000.10000.100\"}";  // 15 characters
  TEST_ASSERT_TRUE(parseConfig(fits, strlen(fits), c));
  TEST_ASSERT_EQUAL_STRING("10000.10000.100", c.edge_model);
  const char* tooLong = "{\"edge_model\":\"10000.10000.1000\"}";
  TEST_ASSERT_FALSE(parseConfig(tooLong, strlen(tooLong), c));
}

void test_config_parse_and_clamp() {
  ConfigUpdate c;
  const char* a = "{\"interval_s\":300,\"edge_model\":\"1.0.0\",\"future\":1}";
  TEST_ASSERT_TRUE(parseConfig(a, strlen(a), c));
  TEST_ASSERT_TRUE(c.has_interval);
  TEST_ASSERT_EQUAL_UINT32(300, c.interval_s);
  TEST_ASSERT_EQUAL_STRING("1.0.0", c.edge_model);

  const char* lo = "{\"interval_s\":5}";
  TEST_ASSERT_TRUE(parseConfig(lo, strlen(lo), c));
  TEST_ASSERT_EQUAL_UINT32(60, c.interval_s);
  TEST_ASSERT_FALSE(c.has_edge_model);

  const char* hi = "{\"interval_s\":99999}";
  TEST_ASSERT_TRUE(parseConfig(hi, strlen(hi), c));
  TEST_ASSERT_EQUAL_UINT32(3600, c.interval_s);
}

void test_config_rejects_bad_input_without_side_effects() {
  ConfigUpdate c{};
  c.interval_s = 123;
  const char* bad[] = {"{\"interval_s\":\"300\"}", "{\"interval_s\":300.5}", "{\"edge_model\":\"v1\"}",
                       "[1,2]", "{not json"};
  for (const char* s : bad) {
    TEST_ASSERT_FALSE_MESSAGE(parseConfig(s, strlen(s), c), s);
    TEST_ASSERT_EQUAL_UINT32(123, c.interval_s);
  }
}

void test_semver() {
  TEST_ASSERT_TRUE(isSemver("0.1.0"));
  TEST_ASSERT_TRUE(isSemver("10.20.30"));
  TEST_ASSERT_FALSE(isSemver("1.0"));
  TEST_ASSERT_FALSE(isSemver("1.0.0.0"));
  TEST_ASSERT_FALSE(isSemver("1..0"));
  TEST_ASSERT_FALSE(isSemver("1.0.0-rc1"));
}

// ---------------------------------------------------------------- UI + backoff
void test_pattern_priority() {
  TEST_ASSERT_EQUAL(PATTERN_OK, choosePattern({false, false, false, true}));
  TEST_ASSERT_EQUAL(PATTERN_RAIN_SOON, choosePattern({false, true, false, true}));
  TEST_ASSERT_EQUAL(PATTERN_SENSOR_FAULT, choosePattern({false, true, true, true}));
  TEST_ASSERT_EQUAL(PATTERN_OFFLINE, choosePattern({false, true, true, false}));
  TEST_ASSERT_EQUAL(PATTERN_RAIN_NOW, choosePattern({true, true, true, false}));
}

void test_breathe_goes_dark_and_bright() {
  TEST_ASSERT_EQUAL_UINT8(0, patternColor(PATTERN_OK, 0).g);
  TEST_ASSERT_EQUAL_UINT8(120, patternColor(PATTERN_OK, 2000).g);
  TEST_ASSERT_EQUAL_UINT8(0, patternColor(PATTERN_OK, 4000).g);
  const Rgb amber = patternColor(PATTERN_SENSOR_FAULT, 1234);
  TEST_ASSERT_EQUAL_UINT8(255, amber.r);
  TEST_ASSERT_EQUAL_UINT8(0, amber.b);
}

void test_alarm_colours_blink() {
  TEST_ASSERT_EQUAL_UINT8(0, patternColor(PATTERN_RAIN_NOW, 0).b);
  TEST_ASSERT_EQUAL_UINT8(255, patternColor(PATTERN_RAIN_NOW, 150).b);
  TEST_ASSERT_EQUAL_UINT8(0, patternColor(PATTERN_RAIN_NOW, 150).r);
  TEST_ASSERT_EQUAL_UINT8(0, patternColor(PATTERN_OFFLINE, 499).r);
  TEST_ASSERT_EQUAL_UINT8(255, patternColor(PATTERN_OFFLINE, 500).r);
  TEST_ASSERT_EQUAL_UINT8(255, patternColor(PATTERN_RAIN_SOON, 800).b);
}

void test_backoff_doubles_caps_and_jitters() {
  TEST_ASSERT_EQUAL_UINT32(1000, backoffMs(0, 0));
  TEST_ASSERT_EQUAL_UINT32(2000, backoffMs(1, 0));
  TEST_ASSERT_EQUAL_UINT32(8000, backoffMs(3, 0));
  TEST_ASSERT_EQUAL_UINT32(60000, backoffMs(10, 0));
  TEST_ASSERT_EQUAL_UINT32(75000, backoffMs(200, 1));
  TEST_ASSERT_EQUAL_UINT32(1250, backoffMs(0, 5));  // jitter input is clamped
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_sea_level_pressure_is_identity_at_sea_level);
  RUN_TEST(test_sea_level_pressure_adds_about_12_hpa_per_100_m);
  RUN_TEST(test_dew_point_equals_temperature_at_saturation);
  RUN_TEST(test_dew_point_known_value);
  RUN_TEST(test_normalize_clamps_and_supports_inverted_scale);
  RUN_TEST(test_battery_divider_doubles);
  RUN_TEST(test_median3);
  RUN_TEST(test_in_range_rejects_nan);
  RUN_TEST(test_good_reading_has_no_faults);
  RUN_TEST(test_contract_ranges_flag_each_field);
  RUN_TEST(test_exact_contract_limits_and_which_faults_block);
  RUN_TEST(test_sanitize_drops_bad_optional_fields_only);
  RUN_TEST(test_station_id_rule);
  RUN_TEST(test_ring_buffer_fifo_and_overwrite);
  RUN_TEST(test_ring_buffer_recovers_from_corrupt_rtc_memory);
  RUN_TEST(test_ring_buffer_recovers_when_only_one_index_is_corrupt);
  RUN_TEST(test_ring_buffer_keeps_readings_in_order);
  RUN_TEST(test_tendency_recovers_a_linear_fall);
  RUN_TEST(test_tendency_ignores_samples_older_than_3h);
  RUN_TEST(test_tendency_needs_45_minutes);
  RUN_TEST(test_add_pressure_decimates_and_resets_on_clock_jump);
  RUN_TEST(test_tendency_window_capacity_gap_and_future_samples);
  RUN_TEST(test_shift_pressure_keeps_the_tendency);
  RUN_TEST(test_logistic_model_maths);
  RUN_TEST(test_installed_model_matches_python);
  RUN_TEST(test_installed_model_can_alert_again);
  RUN_TEST(test_zambretti_rule);
  RUN_TEST(test_forecast_latch_fires_once_with_hysteresis);
  RUN_TEST(test_rain_now_latch_flicker_and_next_shower);
  RUN_TEST(test_forecast_latch_ignores_nan_and_needs_the_full_hysteresis);
  RUN_TEST(test_fault_latch_waits_for_delivery_and_limits_repeats);
  RUN_TEST(test_battery_low);
  RUN_TEST(test_telemetry_matches_contract_example);
  RUN_TEST(test_telemetry_battery_mode_includes_vbat_and_omits_missing_t_bmp);
  RUN_TEST(test_telemetry_never_sends_a_truncated_payload);
  RUN_TEST(test_alert_payload_and_escaping);
  RUN_TEST(test_payload_details);
  RUN_TEST(test_config_edge_model_length);
  RUN_TEST(test_config_parse_and_clamp);
  RUN_TEST(test_config_rejects_bad_input_without_side_effects);
  RUN_TEST(test_semver);
  RUN_TEST(test_pattern_priority);
  RUN_TEST(test_breathe_goes_dark_and_bright);
  RUN_TEST(test_alarm_colours_blink);
  RUN_TEST(test_backoff_doubles_caps_and_jitters);
  return UNITY_END();
}
