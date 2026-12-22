// JSON payloads exactly as the shared contract defines them.
#pragma once
#include <stddef.h>
#include <stdint.h>

#include "reading.h"

namespace nimbus {

// Writes the telemetry JSON. Optional fields (t_bmp, vbat) are omitted when NaN.
// Returns the length written, or -1 if `cap` is too small (nothing partial is sent).
int formatTelemetry(const Reading& r, const char* fw, char* out, size_t cap);

enum AlertType : uint8_t { ALERT_RAIN_NOW, ALERT_RAIN_FORECAST, ALERT_SENSOR_FAULT };
const char* alertTypeName(AlertType t);

// `p` (probability) is omitted when NaN, `detail` when null. Source is always "edge".
int formatAlert(uint32_t ts, AlertType type, float p, const char* detail, char* out, size_t cap);

struct ConfigUpdate {
  bool has_interval;
  uint32_t interval_s;   // already clamped to the contract's 60..3600
  bool has_edge_model;
  char edge_model[16];   // semver the server expects
};

// Parses a retained config message. Unknown fields are ignored (forward compatible);
// a malformed message returns false and changes nothing.
bool parseConfig(const char* json, size_t len, ConfigUpdate& out);

bool isSemver(const char* s);

}  // namespace nimbus
