// DHT22, BMP280, LDR, rain plate and battery divider.
#pragma once
#include "reading.h"

namespace sensors {

// Returns false if the BMP280 did not answer at 0x76 or 0x77 (the station still runs,
// and validation reports the missing pressure as a sensor fault).
bool begin();

// Fills t, h, p, t_bmp, light, rain_a, rain_wet, and vbat when `battery` is true.
// Analog values and the BMP280 are median-of-3; the DHT22 is read once, with one
// retry after 2.1 s if it fails (it cannot be read faster than every 2 s).
void read(nimbus::Reading& r, bool battery);

// Fast poll of the comparator (no ADC), for rain-now detection between readings.
bool rainWet();

// Keeps the rain plate powered through deep sleep when RAIN_POWER_SWITCHED, so the
// comparator can still wake the chip.
void holdRainPowerForSleep();

}  // namespace sensors
