#pragma once
#include "WiFi.h"
class MQTTClient {
 public:
  typedef void (*Callback)(MQTTClient*, char topic[], char bytes[], int length);
  explicit MQTTClient(int) {}
  void begin(const char*, int, WiFiClient&) {}
  void setOptions(int, bool, int) {}
  void dropOverflow(bool) {}
  void onMessageAdvanced(Callback cb) { callback_ = cb; }
  void setWill(const char* topic, const char* payload, bool retained, int qos);
  bool connect(const char* id, const char* user, const char* password);
  bool publish(const char* topic, const char* payload, bool retained, int qos);
  bool subscribe(const char* topic, int qos);
  bool connected();
  void disconnect();
  bool loop();
  int lastError() { return -3; }  // network failed to connect
  int returnCode() { return 0; }

 private:
  Callback callback_ = nullptr;
  bool connected_ = false;
  char willTopic_[64] = "", will_[16] = "", configTopic_[64] = "";
};
