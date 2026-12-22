// Nimbus Node firmware: mode select + scheduler.
//
// Always-on (USB, no jumper): measure every interval, keep MQTT up, serve the local
//   JSON endpoint, animate the LED, watch the rain comparator continuously.
// Battery (J_MODE fitted): wake -> connect -> measure -> publish -> deep sleep.
//   Wakes early when the rain plate gets wet (ext0 on the comparator's DO pin).
#include <Arduino.h>
#include <esp_sleep.h>

#include "config.h"
#include "net.h"
#include "secrets.h"
#include "sensors.h"
#include "station.h"
#include "ui.h"
#include "validate.h"
#include "web.h"

namespace {

uint32_t nextMeasureMs = 0;
uint32_t nextRainPollMs = 0;
uint32_t nextFlushMs = 0;

[[noreturn]] void haltWithError(const char* msg) {
  ui::setState({false, false, true, false});
  while (true) {
    Serial.println(msg);
    ui::showFor(2000);
  }
}

[[noreturn]] void sleepUntilNextCycle(uint32_t awakeMs) {
  const uint64_t intervalMs = (uint64_t)station::intervalS() * 1000ULL;
  const uint64_t sleepMs = intervalMs > awakeMs + 10000 ? intervalMs - awakeMs : 10000;
  esp_sleep_enable_timer_wakeup(sleepMs * 1000ULL);
  // Arm wake-on-rain only while the plate is dry: armed while wet, the low level on
  // the pin would wake the chip again immediately, forever.
  if (WAKE_ON_RAIN && !sensors::rainWet()) {
    esp_sleep_enable_ext0_wakeup((gpio_num_t)PIN_RAIN_DO, 0);
    sensors::holdRainPowerForSleep();
  }
  Serial.printf("[power] awake %lu ms, sleeping %llu s\n", (unsigned long)awakeMs, sleepMs / 1000ULL);
  Serial.flush();
  esp_deep_sleep_start();
}

void batteryCycle(bool wokeByRain) {
  const bool up = net::connectBlocking();
  if (up) net::pump(300);  // receive the retained config before using interval_s
  station::pollRain();
  station::measure();
  station::flush();
  ui::setState(station::uiState());
  ui::showFor(wokeByRain ? 1500 : 250);  // short flash: the LED costs battery
  net::disconnect();
  ui::off();
  sleepUntilNextCycle(millis());
}

}  // namespace

void setup() {
  Serial.begin(115200);
  pinMode(PIN_MODE, INPUT_PULLUP);
  const uint8_t mode = digitalRead(PIN_MODE) == LOW ? nimbus::MODE_BATTERY : nimbus::MODE_ALWAYS_ON;
  const esp_sleep_wakeup_cause_t cause = esp_sleep_get_wakeup_cause();
  const bool cold = esp_reset_reason() != ESP_RST_DEEPSLEEP;

  ui::begin();
  if (!nimbus::isValidStationId(STATION_ID)) haltWithError("[boot] STATION_ID must match ^[a-z0-9-]{3,32}$");

  Serial.printf("\n[boot] Nimbus Node fw %s, station %s, mode %s, %s\n", NIMBUS_FW_VERSION, STATION_ID,
                nimbus::modeName(mode), cold ? "cold boot" : "woke from deep sleep");
  station::begin(mode, cold);
  sensors::begin();
  net::begin(station::onConfig);

  if (mode == nimbus::MODE_BATTERY) batteryCycle(cause == ESP_SLEEP_WAKEUP_EXT0);

  web::begin();
}

void loop() {
  const uint32_t now = millis();
  net::loop();
  web::loop();

  if ((int32_t)(now - nextRainPollMs) >= 0) {
    nextRainPollMs = now + 200;
    station::pollRain();
  }

  // Wait up to 30 s after boot for NTP: a reading without a real timestamp cannot
  // be published (the contract requires ts).
  if ((int32_t)(now - nextMeasureMs) >= 0 && (net::timeValid() || now > 30000)) {
    nextMeasureMs = now + station::intervalS() * 1000UL;
    station::measure();
    nextFlushMs = now;
  }

  // Flush right after a reading, then every 5 s (backlog after a reconnect, alerts).
  if ((int32_t)(now - nextFlushMs) >= 0) {
    nextFlushMs = now + 5000;
    station::flush();
  }

  ui::setState(station::uiState());
  ui::update(now);
  delay(5);
}
