#include "sensors.h"

#include <Adafruit_BMP280.h>
#include <Arduino.h>
#include <DHT.h>
#include <Wire.h>
#include <driver/rtc_io.h>

#include "config.h"
#include "conversions.h"
#include "validate.h"

namespace sensors {

namespace {
DHT dht(PIN_DHT, DHT22);
Adafruit_BMP280 bmp(&Wire);
bool bmpOk = false;

float analogMv(int pin) {
  return nimbus::median3(analogReadMilliVolts(pin), analogReadMilliVolts(pin), analogReadMilliVolts(pin));
}

void readBmp(float& p_hpa, float& t_c) {
  p_hpa = t_c = NAN;
  if (!bmpOk) return;
  float p[3], t[3];
  for (int i = 0; i < 3; ++i) {
    p[i] = t[i] = NAN;
    if (!bmp.takeForcedMeasurement()) continue;
    t[i] = bmp.readTemperature();
    p[i] = bmp.readPressure() / 100.0f;
  }
  p_hpa = nimbus::median3(p[0], p[1], p[2]);
  t_c = nimbus::median3(t[0], t[1], t[2]);
}
}  // namespace

bool begin() {
  pinMode(PIN_RAIN_DO, INPUT);  // the comparator module has its own pull-up
  if (RAIN_POWER_SWITCHED) {
    rtc_gpio_hold_dis((gpio_num_t)PIN_RAIN_PWR);
    pinMode(PIN_RAIN_PWR, OUTPUT);
    digitalWrite(PIN_RAIN_PWR, HIGH);
  }
  analogReadResolution(12);
  dht.begin();
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  bmpOk = bmp.begin(0x76) || bmp.begin(0x77);
  if (bmpOk) {
    // Forced mode: the sensor sleeps between readings (~0.1 uA), which matters on battery.
    bmp.setSampling(Adafruit_BMP280::MODE_FORCED, Adafruit_BMP280::SAMPLING_X2,
                    Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF,
                    Adafruit_BMP280::STANDBY_MS_1);
  } else {
    Serial.println("[sensors] BMP280 not found at 0x76/0x77 (a BME280 has chip id 0x60 and needs another library)");
  }
  return bmpOk;
}

void read(nimbus::Reading& r, bool battery) {
  r.t = dht.readTemperature();
  r.h = dht.readHumidity();
  if (isnan(r.t) || isnan(r.h)) {
    delay(2100);
    r.t = dht.readTemperature(false, true);
    r.h = dht.readHumidity(true);
  }
  readBmp(r.p, r.t_bmp);
  r.light = nimbus::normalize(analogMv(PIN_LDR), LDR_MV_DARK, LDR_MV_BRIGHT);
  r.rain_a = nimbus::normalize(analogMv(PIN_RAIN_AO), RAIN_MV_DRY, RAIN_MV_WET);
  r.rain_wet = rainWet();
  r.vbat = battery ? nimbus::batteryVolts((uint32_t)analogMv(PIN_VBAT)) : NAN;
}

bool rainWet() { return digitalRead(PIN_RAIN_DO) == LOW; }

void holdRainPowerForSleep() {
  if (!RAIN_POWER_SWITCHED) return;
  digitalWrite(PIN_RAIN_PWR, HIGH);
  rtc_gpio_hold_en((gpio_num_t)PIN_RAIN_PWR);
}

}  // namespace sensors
