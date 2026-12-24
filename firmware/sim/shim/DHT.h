#pragma once
#include "Arduino.h"
#define DHT22 22
struct DHT {
  DHT(int, int) {}
  void begin() {}
  float readTemperature(bool fahrenheit = false, bool force = false);
  float readHumidity(bool force = false);
};
