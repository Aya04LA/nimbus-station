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

// Which sensor problems the server already knows. A problem is announced when it appears; one that
// comes and goes (a loose DHT22 wire) is announced at most once per FAULT_REPEAT_S.
constexpr uint32_t FAULT_REPEAT_S = 3600;
struct FaultLatch {
  uint16_t known;     // delivered to the server
  uint16_t healed;    // known faults that have gone away since
  uint32_t last_ts;   // when the last one was delivered
};
// Call with every reading. True while there is something to announce.
bool faultDue(FaultLatch& l, uint16_t faults, uint32_t now);
// Call only once the broker has confirmed the alert, so that none is lost while offline.
void faultDelivered(FaultLatch& l, uint16_t faults, uint32_t now);

// True for a battery that is nearly empty. A reading under 2.5 V means that no divider is fitted.
bool batteryLow(float volts, float limit);

// Clears optional fields that are out of range, so the payload omits them.
void sanitize(Reading& r);

// Station id rule from the contract: ^[a-z0-9-]{3,32}$
bool isValidStationId(const char* id);

}  // namespace nimbus
