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
uint8_t bmpAddress = 0;  // 0 = not found
bool wetAtLastReading = false;

float analogMv(int pin) {
  return nimbus::median3(analogReadMilliVolts(pin), analogReadMilliVolts(pin), analogReadMilliVolts(pin));
}

bool startBmp() {
  bmpAddress = bmp.begin(0x76) ? 0x76 : (bmp.begin(0x77) ? 0x77 : 0);
  if (!bmpAddress) return false;
  // Forced mode: the sensor sleeps between readings (~0.1 uA), which matters on battery.
  bmp.setSampling(Adafruit_BMP280::MODE_FORCED, Adafruit_BMP280::SAMPLING_X2,
                  Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF,
                  Adafruit_BMP280::STANDBY_MS_1);
  return true;
}

// The library reports success even when the sensor has been unplugged: ask the bus itself.
bool bmpAnswers() {
  if (!bmpAddress) return false;
  Wire.beginTransmission(bmpAddress);
  return Wire.endTransmission() == 0;
}

void readBmp(float& p_hpa, float& t_c) {
  p_hpa = t_c = NAN;
  if (!bmpAnswers() && !startBmp()) {
    Serial.println("[sensors] BMP280 not found at 0x76/0x77 (a BME280 has chip id 0x60 and needs another library)");
    return;
  }
  float p[3], t[3];
  for (int i = 0; i < 3; ++i) {
    p[i] = t[i] = NAN;
    if (!bmp.takeForcedMeasurement()) continue;
    t[i] = bmp.readTemperature();
    p[i] = bmp.readPressure() / 100.0f;
  }
  if (!bmpAnswers()) {  // unplugged halfway: set it up again when it is back
    bmpAddress = 0;
    return;
  }
  p_hpa = nimbus::median3(p[0], p[1], p[2]);
  t_c = nimbus::median3(t[0], t[1], t[2]);
}

void readRain(nimbus::Reading& r) {
  if (RAIN_POWER_SWITCHED) {
    digitalWrite(PIN_RAIN_PWR, HIGH);
    delay(20);  // lets the comparator settle
  }
  r.rain_a = nimbus::normalize(analogMv(PIN_RAIN_AO), RAIN_MV_DRY, RAIN_MV_WET);
  r.rain_wet = wetAtLastReading = digitalRead(PIN_RAIN_DO) == LOW;
  if (RAIN_POWER_SWITCHED) digitalWrite(PIN_RAIN_PWR, LOW);  // current through a wet plate corrodes it
}
}  // namespace

void begin() {
  if (RAIN_POWER_SWITCHED) {
    pinMode(PIN_RAIN_DO, INPUT);
    pinMode(PIN_RAIN_PWR, OUTPUT);
    digitalWrite(PIN_RAIN_PWR, LOW);
  } else {
    pinMode(PIN_RAIN_DO, INPUT_PULLUP);  // a loose wire reads dry
  }
  analogReadResolution(12);
  dht.begin();
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
}

void read(nimbus::Reading& r, bool battery) {
  r.t = dht.readTemperature();
  r.h = dht.readHumidity();
  if (isnan(r.t) || isnan(r.h)) {
    delay(2100);
    r.t = dht.readTemperature(false, true);
    r.h = dht.readHumidity();  // from the same transmission: a second one would come too soon
  }
  readBmp(r.p, r.t_bmp);
  r.light = nimbus::normalize(analogMv(PIN_LDR), LDR_MV_DARK, LDR_MV_BRIGHT);
  readRain(r);
  r.vbat = battery ? batteryVolts() : NAN;
}

bool rainWet() { return RAIN_POWER_SWITCHED ? wetAtLastReading : digitalRead(PIN_RAIN_DO) == LOW; }

float batteryVolts() { return !BATTERY_SENSE ? NAN : nimbus::batteryVolts((uint32_t)analogMv(PIN_VBAT)); }

void prepareRainWake() {
  rtc_gpio_pullup_en((gpio_num_t)PIN_RAIN_DO);
  rtc_gpio_pulldown_dis((gpio_num_t)PIN_RAIN_DO);
}

}  // namespace sensors
