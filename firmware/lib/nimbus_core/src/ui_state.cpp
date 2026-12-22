#include "ui_state.h"

namespace nimbus {

Pattern choosePattern(const StationState& s) {
  if (s.rain_now) return PATTERN_RAIN_NOW;
  if (!s.online) return PATTERN_OFFLINE;
  if (s.sensor_fault) return PATTERN_SENSOR_FAULT;
  if (s.rain_predicted) return PATTERN_RAIN_SOON;
  return PATTERN_OK;
}

// 0..255..0 over `period_ms`.
static uint8_t triangle(uint32_t ms, uint32_t period_ms) {
  const uint32_t t = ms % period_ms, half = period_ms / 2;
  const uint32_t v = t < half ? t * 255 / half : (period_ms - t) * 255 / half;
  return (uint8_t)(v > 255 ? 255 : v);
}

static Rgb scale(Rgb c, uint8_t k) {
  return {(uint8_t)(c.r * k / 255), (uint8_t)(c.g * k / 255), (uint8_t)(c.b * k / 255)};
}

Rgb patternColor(Pattern p, uint32_t ms) {
  switch (p) {
    case PATTERN_OK: return scale({0, 120, 30}, triangle(ms, 4000));
    case PATTERN_RAIN_SOON: return scale({0, 60, 255}, triangle(ms, 1600));
    case PATTERN_RAIN_NOW: return (ms / 150) % 2 ? Rgb{0, 80, 255} : Rgb{0, 0, 0};
    case PATTERN_SENSOR_FAULT: return {255, 110, 0};
    case PATTERN_OFFLINE: return (ms / 500) % 2 ? Rgb{255, 0, 0} : Rgb{0, 0, 0};
    default: return {0, 0, 0};
  }
}

uint32_t backoffMs(uint8_t attempt, float rand01) {
  uint32_t base = 1000;
  for (uint8_t i = 0; i < attempt && base < 60000; ++i) base *= 2;
  if (base > 60000) base = 60000;
  if (rand01 < 0) rand01 = 0;
  if (rand01 > 1) rand01 = 1;
  return base + (uint32_t)(base * 0.25f * rand01);
}

}  // namespace nimbus
