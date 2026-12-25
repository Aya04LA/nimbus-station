#pragma once
#include "Arduino.h"
enum { WL_CONNECTED = 3, WL_DISCONNECTED = 6 };
enum { WIFI_OFF = 0, WIFI_STA = 1 };
struct WiFiClient {};
struct WiFiStation {
  void mode(int) {}
  void setHostname(const char*) {}
  void setAutoReconnect(bool) {}
  void begin(const char*, const char*) {}
  void disconnect(bool) {}
  int status();
  int RSSI();
};
extern WiFiStation WiFi;
