#pragma once
#include "Arduino.h"
struct TwoWire {
  void begin(int, int) {}
  void beginTransmission(uint8_t) {}
  uint8_t endTransmission();  // 0 = the sensor answered
};
extern TwoWire Wire;
