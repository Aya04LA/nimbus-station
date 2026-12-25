// The virtual board is always in USB mode: deep sleep is never reached.
#pragma once
#include <stdint.h>

#include "driver/rtc_io.h"
typedef int esp_sleep_wakeup_cause_t;
enum { ESP_SLEEP_WAKEUP_UNDEFINED = 0, ESP_SLEEP_WAKEUP_EXT0 = 2 };
enum { ESP_RST_POWERON = 1, ESP_RST_DEEPSLEEP = 8 };
inline esp_sleep_wakeup_cause_t esp_sleep_get_wakeup_cause() { return ESP_SLEEP_WAKEUP_UNDEFINED; }
inline int esp_reset_reason() { return ESP_RST_POWERON; }
inline void esp_sleep_enable_timer_wakeup(uint64_t) {}
inline void esp_sleep_enable_ext0_wakeup(gpio_num_t, int) {}
[[noreturn]] inline void esp_deep_sleep_start() { __builtin_trap(); }
