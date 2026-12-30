// Board configuration: pins match the Nimbus Node PCB silkscreen and the sled wiring.
// Nothing secret lives here (that is include/secrets.h).
#pragma once

#define NIMBUS_FW_VERSION "0.3.0"

// ---- Pins (see firmware/README.md). Every analog input is on ADC1: ADC2 dies with Wi-Fi.
#define PIN_I2C_SDA 21
#define PIN_I2C_SCL 22
#define PIN_DHT 4
#define PIN_RAIN_AO 34
#define PIN_RAIN_DO 27     // LOW = wet; RTC GPIO, so it can wake the chip (ext0)
#define PIN_RAIN_PWR 25    // only used when JP1 is set to IO25
#define PIN_LDR 35
#define PIN_VBAT 32
#define PIN_LED_R 16
#define PIN_LED_G 17
#define PIN_LED_B 18
#define PIN_BUZZER 19
#define PIN_MODE 33        // jumper to GND = battery mode

// ---- Hardware options that match the jumpers on the board.
#define RGB_COMMON_ANODE 0          // 1 if JP2 is on 3V3 (common-anode LED)
#define RAIN_POWER_SWITCHED 0       // 1 if JP1 is on IO25: the plate is powered only during a reading
#define WAKE_ON_RAIN (!RAIN_POWER_SWITCHED)  // battery mode: DO wakes the chip (needs a powered plate)

// ---- Calibration. These are starting values: measure your own sensors (README) and
// replace them. Values are millivolts at the ADC pin.
#define LDR_MV_DARK 150
#define LDR_MV_BRIGHT 3000
#define RAIN_MV_DRY 3100
#define RAIN_MV_WET 1100

// ---- Timing.
#define INTERVAL_ALWAYS_ON_S 60     // default until the server sends config.interval_s
#define INTERVAL_BATTERY_S 300
#define WIFI_TIMEOUT_MS 10000       // battery mode gives up after this and queues offline
#define MQTT_TIMEOUT_MS 4000
#define WATCHDOG_S 60               // reboots a firmware that hangs

// ---- Battery. Below BATTERY_LOW_V the station stops using Wi-Fi and only checks again every hour.
// It protects a cell a little, it doesn't replace a protected cell.
#define BATTERY_SENSE 1             // 0 without the 220k/220k divider: a loose pin reads anything
#define BATTERY_LOW_V 3.3f
#define BATTERY_LOW_SLEEP_S 3600

#define MDNS_NAME "nimbus"          // http://nimbus.local/api/now
