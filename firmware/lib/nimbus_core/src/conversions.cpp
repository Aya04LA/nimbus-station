#include "conversions.h"

#include <math.h>

#include "reading.h"

namespace nimbus {

const char* modeName(uint8_t mode) { return mode == MODE_BATTERY ? "battery" : "always_on"; }

float seaLevelPressure(float p_station_hpa, float altitude_m, float t_c) {
  const float lapse = 0.0065f * altitude_m;
  return p_station_hpa * powf(1.0f - lapse / (t_c + lapse + 273.15f), -5.257f);
}

float dewPoint(float t_c, float rh) {
  if (!(rh > 0.0f)) return NAN;
  const float a = 17.62f, b = 243.12f;
  const float g = logf(rh / 100.0f) + a * t_c / (b + t_c);
  return b * g / (a - g);
}

float normalize(float raw, float at_zero, float at_one) {
  if (at_one == at_zero) return 0.0f;
  float x = (raw - at_zero) / (at_one - at_zero);
  if (x < 0.0f) x = 0.0f;
  if (x > 1.0f) x = 1.0f;
  return x;
}

float batteryVolts(uint32_t pin_mv) { return pin_mv * 2.0f / 1000.0f; }

}  // namespace nimbus
