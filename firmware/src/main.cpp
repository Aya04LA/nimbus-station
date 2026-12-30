// Nimbus Node firmware: mode select + scheduler.
//
// Always-on (USB, no jumper): measure every interval, keep MQTT up, serve the local
//   JSON endpoint, animate the LED, watch the rain comparator continuously.
// Battery (J_MODE fitted): wake -> connect -> measure -> publish -> deep sleep.
//   Wakes early when the rain plate gets wet after a dry spell (ext0 on the comparator's DO pin).
#include <Arduino.h>
#include <esp_sleep.h>
#include <esp_task_wdt.h>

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

[[noreturn]] void sleepFor(uint64_t intervalMs, uint32_t awakeMs, bool rainWakes) {
  const uint64_t sleepMs = intervalMs > awakeMs + 10000 ? intervalMs - awakeMs : 10000;
  esp_sleep_enable_timer_wakeup(sleepMs * 1000ULL);
  // Arm wake-on-rain only after a dry spell: armed while the plate is wet or drizzle flickers it,
  // the pin would wake the chip again and again and flatten the battery.
  if (rainWakes && !sensors::rainWet()) {
    esp_sleep_enable_ext0_wakeup((gpio_num_t)PIN_RAIN_DO, 0);
    sensors::prepareRainWake();
  }
  Serial.printf("[power] awake %lu ms, sleeping %llu s\n", (unsigned long)awakeMs, sleepMs / 1000ULL);
  Serial.flush();
  esp_deep_sleep_start();
}

[[noreturn]] void batteryCycle(bool wokeByRain) {
  station::pollRain(wokeByRain);  // before the Wi-Fi: a drop can run off while it connects
  const bool up = net::connectBlocking();
  if (up) net::pump(300);  // receive the retained config before using interval_s
  station::measure();
  station::pollRain();
  station::flush();
  ui::setState(station::uiState());
  ui::showFor(wokeByRain ? 1500 : 250);  // short flash: the LED costs battery
  net::disconnect();
  ui::off();
  sleepFor((uint64_t)station::intervalS() * 1000ULL, millis(), WAKE_ON_RAIN && station::rainWakeUseful());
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
  if (mode == nimbus::MODE_BATTERY && nimbus::batteryLow(sensors::batteryVolts(), BATTERY_LOW_V)) {
    Serial.println("[power] battery nearly empty: no Wi-Fi until it is charged");
    sleepFor(BATTERY_LOW_SLEEP_S * 1000ULL, millis(), false);
  }
  esp_task_wdt_init(WATCHDOG_S, true);
  esp_task_wdt_add(nullptr);
  net::begin(station::onConfig);

  if (mode == nimbus::MODE_BATTERY) batteryCycle(cause == ESP_SLEEP_WAKEUP_EXT0);

  web::begin();
}

void loop() {
  esp_task_wdt_reset();
  const uint32_t now = millis();
  net::loop();
  web::loop();

  if ((int32_t)(now - nextRainPollMs) >= 0) {
    nextRainPollMs = now + 200;
    station::pollRain();
  }

  // Wait up to 30 s after boot for NTP. A reading taken before gets its date later.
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
