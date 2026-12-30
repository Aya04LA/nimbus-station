#include "pressure_history.h"

#include <math.h>

namespace nimbus {

bool addPressure(PressureHistory& h, uint32_t ts, float p) {
  if (isnan(p)) return false;
  if (!h.empty()) {
    const uint32_t last = h.newest().ts;
    if (ts < last) h.clear();
    else if (ts - last < PRESSURE_MIN_GAP_S) return false;
  }
  h.push({ts, p});
  return true;
}

void shiftPressure(PressureHistory& h, uint32_t offset_s) {
  for (uint16_t i = 0; i < h.size(); ++i) h.at(i).ts += offset_s;
}

float tendency3h(const PressureHistory& h, uint32_t now) {
  const uint32_t window = 3 * 3600;
  const uint32_t from = now > window ? now - window : 0;
  // Centre time on `now` (in hours) to keep the float maths well conditioned.
  double n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  uint32_t first = 0, last = 0;
  for (uint16_t i = 0; i < h.size(); ++i) {
    const PressureSample& s = h.at(i);
    if (s.ts < from || s.ts > now) continue;
    if (n == 0) first = s.ts;
    last = s.ts;
    const double x = ((double)s.ts - (double)now) / 3600.0;
    n += 1;
    sx += x;
    sy += s.p;
    sxx += x * x;
    sxy += x * s.p;
  }
  if (n < 3 || last - first < 45 * 60) return NAN;
  const double den = n * sxx - sx * sx;
  if (den <= 0) return NAN;
  const double slope_per_h = (n * sxy - sx * sy) / den;
  return (float)(slope_per_h * 3.0);
}

}  // namespace nimbus
