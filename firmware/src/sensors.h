// DHT22, BMP280, LDR, rain plate and battery divider.
#pragma once
#include "reading.h"

namespace sensors {

// A BMP280 that doesn't answer is looked for again at every reading: the station still runs,
// and validation reports the missing pressure as a sensor fault.
void begin();

// Fills t, h, p, t_bmp, light, rain_a, rain_wet, and vbat when `battery` is true.
// Analog values and the BMP280 are median-of-3; the DHT22 is read once, with one
// retry after 2.1 s if it fails (it cannot be read faster than every 2 s).
void read(nimbus::Reading& r, bool battery);

// Fast poll of the comparator (no ADC), for rain-now detection between readings.
// With RAIN_POWER_SWITCHED the plate is off between readings: this is then the last reading's value.
bool rainWet();

float batteryVolts();

// Keeps the pull-up of the DO pin on during deep sleep, so a loose wire can't wake the chip.
void prepareRainWake();

}  // namespace sensors
