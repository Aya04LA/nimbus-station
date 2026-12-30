// One measurement, as published on nimbus/{station}/telemetry.
// Plain old data on purpose: it is stored in RTC memory across deep sleep,
// where C++ constructors would wipe it on every wake.
#pragma once
#include <stdint.h>

namespace nimbus {

enum Mode : uint8_t { MODE_ALWAYS_ON = 0, MODE_BATTERY = 1 };

struct Reading {
  uint32_t ts;      // unix seconds (UTC), or seconds since power-on until the clock is set
  uint32_t seq;     // +1 per reading, resets on power-on (survives deep sleep)
  float t;          // degC, DHT22
  float h;          // % RH, DHT22
  float p;          // hPa, station pressure, BMP280
  float t_bmp;      // degC, BMP280 (NaN = omit)
  float light;      // 0..1
  float rain_a;     // 0..1
  float vbat;       // volts (NaN = omit, i.e. on USB)
  int8_t rssi;      // dBm
  bool rain_wet;    // comparator DO
  uint8_t mode;     // Mode
};

const char* modeName(uint8_t mode);

}  // namespace nimbus
