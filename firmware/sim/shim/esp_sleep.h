// Deep sleep ends the program: the page or the test starts it again (see ../battery.mjs).
#pragma once
#include <stdint.h>

#include "driver/rtc_io.h"
typedef int esp_sleep_wakeup_cause_t;
enum { ESP_SLEEP_WAKEUP_UNDEFINED = 0, ESP_SLEEP_WAKEUP_EXT0 = 2, ESP_SLEEP_WAKEUP_TIMER = 4 };
enum { ESP_RST_POWERON = 1, ESP_RST_DEEPSLEEP = 8 };
esp_sleep_wakeup_cause_t esp_sleep_get_wakeup_cause();
int esp_reset_reason();
void esp_sleep_enable_timer_wakeup(uint64_t us);
void esp_sleep_enable_ext0_wakeup(gpio_num_t, int level);
[[noreturn]] void esp_deep_sleep_start();
