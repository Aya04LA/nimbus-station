// Range checks from the shared contract, plus the median-of-3 filter.
#pragma once
#include <stdint.h>

#include "reading.h"

namespace nimbus {

// False for NaN, so a failed sensor read never passes.
bool inRange(float v, float lo, float hi);

// Median of three samples, ignoring NaNs: 3 valid -> median, 2 -> mean, 1 -> it, 0 -> NaN.
float median3(float a, float b, float c);

// Bit per field that is missing or outside the contract range. 0 = publishable.
enum Fault : uint16_t {
  FAULT_TS = 1 << 0,
  FAULT_T = 1 << 1,
  FAULT_H = 1 << 2,
  FAULT_P = 1 << 3,
  FAULT_T_BMP = 1 << 4,
  FAULT_LIGHT = 1 << 5,
  FAULT_RAIN_A = 1 << 6,
  FAULT_VBAT = 1 << 7,
  FAULT_RSSI = 1 << 8,
};

uint16_t validateReading(const Reading& r);

// Faults that block publishing (required fields). Optional fields that fail are
// dropped from the payload instead (set to NaN by sanitize()).
constexpr uint16_t FAULT_BLOCKING = FAULT_TS | FAULT_T | FAULT_H | FAULT_P | FAULT_LIGHT | FAULT_RAIN_A | FAULT_RSSI;

// Clears optional fields that are out of range, so the payload omits them.
void sanitize(Reading& r);

// Station id rule from the contract: ^[a-z0-9-]{3,32}$
bool isValidStationId(const char* id);

}  // namespace nimbus
