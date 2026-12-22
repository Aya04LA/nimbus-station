// Unit conversions. Pure functions, unit-tested on the PC (pio test -e native).
#pragma once
#include <stdint.h>

namespace nimbus {

// Station pressure -> mean sea-level pressure (hypsometric formula, standard lapse rate).
// The contract publishes STATION pressure; this is only for the local display and the
// Zambretti-style rule, which is defined on sea-level pressure.
float seaLevelPressure(float p_station_hpa, float altitude_m, float t_c);

// Dew point (Magnus formula, a = 17.62, b = 243.12 degC). NaN if rh <= 0.
float dewPoint(float t_c, float rh);

// Linear map of an ADC reading to 0..1, clamped. `at_zero` may be larger than `at_one`
// (the rain plate reads HIGH when dry), so both directions work.
float normalize(float raw, float at_zero, float at_one);

// The battery sits behind a 220k/220k divider: V = 2 x pin voltage.
float batteryVolts(uint32_t pin_mv);

}  // namespace nimbus
