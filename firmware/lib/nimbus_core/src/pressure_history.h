// 3 h of station pressure, kept in RTC memory, for the pressure tendency.
#pragma once
#include <stdint.h>

#include "ring_buffer.h"

namespace nimbus {

struct PressureSample {
  uint32_t ts;
  float p;
};

// 48 slots at one sample per 5 min = 4 h, so a full 3 h window always fits.
constexpr uint16_t PRESSURE_SLOTS = 48;
// A little under 5 min: a battery wake that comes a few seconds early still counts.
constexpr uint32_t PRESSURE_MIN_GAP_S = 270;
using PressureHistory = RingBuffer<PressureSample, PRESSURE_SLOTS>;

// Adds the sample unless the newest one is less than PRESSURE_MIN_GAP_S old
// (always-on mode measures every minute; the tendency only needs 5 min steps).
// A clock that went backwards clears the history.
// Returns true if the sample was stored.
bool addPressure(PressureHistory& h, uint32_t ts, float p);

// Pressure tendency in hPa per 3 h: least-squares slope over the samples of the last
// 3 h. NaN until the window spans at least 45 min with 3 samples or more, so a fresh
// boot never raises an alert from one noisy point.
float tendency3h(const PressureHistory& h, uint32_t now);

// Moves every sample by `offset_s` once the real time is known.
void shiftPressure(PressureHistory& h, uint32_t offset_s);

}  // namespace nimbus
