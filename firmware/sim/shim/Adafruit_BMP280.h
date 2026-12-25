#pragma once
#include "Wire.h"
struct Adafruit_BMP280 {
  enum { MODE_FORCED, SAMPLING_X2, SAMPLING_X16, FILTER_OFF, STANDBY_MS_1 };
  explicit Adafruit_BMP280(TwoWire*) {}
  bool begin(uint8_t address);
  void setSampling(int, int, int, int, int) {}
  bool takeForcedMeasurement();
  float readTemperature();
  float readPressure();
};
