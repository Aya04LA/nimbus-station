#include "ui.h"

#include <Arduino.h>

#include "config.h"

namespace ui {

namespace {
// LEDC channels (Arduino-ESP32 core 2.x API).
constexpr uint8_t CH_R = 0, CH_G = 1, CH_B = 2, CH_BUZ = 3;
constexpr uint32_t CHIRP_HZ = 2700, CHIRP_ON_MS = 80, CHIRP_OFF_MS = 90;

nimbus::Pattern pattern = nimbus::PATTERN_OFF;
uint8_t chirpsLeft = 0;
bool chirpOn = false;
uint32_t chirpNext = 0;

void writeRgb(nimbus::Rgb c) {
  if (RGB_COMMON_ANODE) {
    c.r = 255 - c.r;
    c.g = 255 - c.g;
    c.b = 255 - c.b;
  }
  ledcWrite(CH_R, c.r);
  ledcWrite(CH_G, c.g);
  ledcWrite(CH_B, c.b);
}
}  // namespace

void begin() {
  const uint8_t pins[] = {PIN_LED_R, PIN_LED_G, PIN_LED_B};
  const uint8_t chans[] = {CH_R, CH_G, CH_B};
  for (int i = 0; i < 3; ++i) {
    ledcSetup(chans[i], 5000, 8);
    ledcAttachPin(pins[i], chans[i]);
  }
  ledcSetup(CH_BUZ, CHIRP_HZ, 8);
  ledcAttachPin(PIN_BUZZER, CH_BUZ);
  ledcWriteTone(CH_BUZ, 0);
  off();
}

void setState(const nimbus::StationState& s) { pattern = nimbus::choosePattern(s); }

void chirp(uint8_t times) {
  chirpsLeft = times;
  chirpOn = false;
  chirpNext = millis();
}

void update(uint32_t now) {
  writeRgb(nimbus::patternColor(pattern, now));
  if ((chirpsLeft > 0 || chirpOn) && (int32_t)(now - chirpNext) >= 0) {
    if (chirpOn) {
      ledcWriteTone(CH_BUZ, 0);
      chirpOn = false;
      chirpNext = now + CHIRP_OFF_MS;
    } else {
      ledcWriteTone(CH_BUZ, CHIRP_HZ);
      chirpOn = true;
      --chirpsLeft;
      chirpNext = now + CHIRP_ON_MS;
    }
  }
}

void showFor(uint32_t ms) {
  const uint32_t start = millis();
  while (millis() - start < ms || chirpsLeft > 0 || chirpOn) {
    update(millis());
    delay(10);
  }
}

void off() {
  writeRgb({0, 0, 0});
  ledcWriteTone(CH_BUZ, 0);
}

}  // namespace ui
