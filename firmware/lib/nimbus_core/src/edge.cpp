#include "edge.h"

#include <math.h>

#include "edge_model.h"

namespace nimbus {

static const LogisticModel kBuiltin = {
    EDGE_MODEL_VERSION, EDGE_MODEL_TRAINED != 0, EDGE_MODEL_MEAN, EDGE_MODEL_SCALE,
    EDGE_MODEL_COEF,    EDGE_MODEL_INTERCEPT,    EDGE_MODEL_THRESHOLD,
};

const LogisticModel& builtinModel() { return kBuiltin; }

void edgeFeatures(float tend3h, float rh, float local_hour, float out[EDGE_FEATURES]) {
  const float a = 2.0f * 3.14159265f * local_hour / 24.0f;
  out[0] = tend3h;
  out[1] = rh;
  out[2] = sinf(a);
  out[3] = cosf(a);
}

float predictRain(const LogisticModel& m, const float x[EDGE_FEATURES]) {
  float z = m.intercept;
  for (int i = 0; i < EDGE_FEATURES; ++i) {
    if (isnan(x[i])) return NAN;
    const float s = m.scale[i] != 0.0f ? m.scale[i] : 1.0f;
    z += m.coef[i] * (x[i] - m.mean[i]) / s;
  }
  return 1.0f / (1.0f + expf(-z));
}

RuleForecast zambrettiRule(float p_sea, float tend) {
  if (isnan(p_sea) || isnan(tend)) return {false, "Not enough pressure history yet"};
  if (tend <= -3.0f) return {true, "Falling fast: rain likely, unsettled"};
  if (tend <= -1.6f) {
    if (p_sea < 1020.0f) return {true, "Falling: showers likely"};
    return {false, "Falling from high: changeable"};
  }
  if (tend < 1.6f) {
    if (p_sea < 1000.0f) return {true, "Low and steady: unsettled, rain likely"};
    if (p_sea < 1015.0f) return {false, "Steady: changeable"};
    return {false, "Steady and high: fair"};
  }
  if (p_sea < 1000.0f) return {false, "Rising from low: rain clearing"};
  return {false, "Rising: becoming fine"};
}

bool updateForecastLatch(ForecastLatch& l, float p, float threshold, float hysteresis) {
  if (isnan(p)) return false;
  if (!l.fired && p >= threshold) {
    l.fired = true;
    return true;
  }
  if (l.fired && p < threshold - hysteresis) l.fired = false;
  return false;
}

bool rainNowArmed(const RainNowLatch& l, uint32_t now) {
  if (l.last_wet_ts == 0) return true;
  return !l.was_wet && now >= l.last_wet_ts && now - l.last_wet_ts >= RAIN_DRY_GAP_S;
}

bool updateRainNowLatch(RainNowLatch& l, bool wet, uint32_t now) {
  const bool fire = wet && rainNowArmed(l, now);
  l.was_wet = wet;
  if (wet) l.last_wet_ts = now;
  return fire;
}

}  // namespace nimbus
