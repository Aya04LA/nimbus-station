#include "validate.h"

#include <math.h>
#include <string.h>

#include "nimbus_contract.h"

namespace nimbus {

bool inRange(float v, float lo, float hi) { return !isnan(v) && v >= lo && v <= hi; }

float median3(float a, float b, float c) {
  float v[3];
  int n = 0;
  if (!isnan(a)) v[n++] = a;
  if (!isnan(b)) v[n++] = b;
  if (!isnan(c)) v[n++] = c;
  if (n == 0) return NAN;
  if (n == 1) return v[0];
  if (n == 2) return (v[0] + v[1]) / 2.0f;
  // max(min(a,b), min(max(a,b), c))
  const float lo = fminf(v[0], v[1]), hi = fmaxf(v[0], v[1]);
  return fmaxf(lo, fminf(hi, v[2]));
}

uint16_t validateReading(const Reading& r) {
  uint16_t f = 0;
  if (r.ts < (uint32_t)NIMBUS_TELEMETRY_TS_MIN) f |= FAULT_TS;
  if (!inRange(r.t, NIMBUS_TELEMETRY_T_MIN, NIMBUS_TELEMETRY_T_MAX)) f |= FAULT_T;
  if (!inRange(r.h, NIMBUS_TELEMETRY_H_MIN, NIMBUS_TELEMETRY_H_MAX)) f |= FAULT_H;
  if (!inRange(r.p, NIMBUS_TELEMETRY_P_MIN, NIMBUS_TELEMETRY_P_MAX)) f |= FAULT_P;
  if (!isnan(r.t_bmp) && !inRange(r.t_bmp, NIMBUS_TELEMETRY_T_BMP_MIN, NIMBUS_TELEMETRY_T_BMP_MAX)) f |= FAULT_T_BMP;
  if (!inRange(r.light, NIMBUS_TELEMETRY_LIGHT_MIN, NIMBUS_TELEMETRY_LIGHT_MAX)) f |= FAULT_LIGHT;
  if (!inRange(r.rain_a, NIMBUS_TELEMETRY_RAIN_A_MIN, NIMBUS_TELEMETRY_RAIN_A_MAX)) f |= FAULT_RAIN_A;
  if (!isnan(r.vbat) && !inRange(r.vbat, NIMBUS_TELEMETRY_VBAT_MIN, NIMBUS_TELEMETRY_VBAT_MAX)) f |= FAULT_VBAT;
  if (r.rssi < NIMBUS_TELEMETRY_RSSI_MIN || r.rssi > NIMBUS_TELEMETRY_RSSI_MAX) f |= FAULT_RSSI;
  return f;
}

bool faultDue(FaultLatch& l, uint16_t faults, uint32_t now) {
  l.healed |= l.known & ~faults;
  if (faults & ~l.known) return true;
  return (faults & l.healed) && now - l.last_ts >= FAULT_REPEAT_S;
}

void faultDelivered(FaultLatch& l, uint16_t faults, uint32_t now) {
  l.known |= faults;
  l.healed &= ~faults;
  l.last_ts = now;
}

bool batteryLow(float volts, float limit) { return volts >= 2.5f && volts < limit; }

void sanitize(Reading& r) {
  const uint16_t f = validateReading(r);
  if (f & FAULT_T_BMP) r.t_bmp = NAN;
  if (f & FAULT_VBAT) r.vbat = NAN;
}

bool isValidStationId(const char* id) {
  if (!id) return false;
  const size_t n = strlen(id);
  if (n < 3 || n > 32) return false;
  for (size_t i = 0; i < n; ++i) {
    const char c = id[i];
    if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-')) return false;
  }
  return true;
}

}  // namespace nimbus
