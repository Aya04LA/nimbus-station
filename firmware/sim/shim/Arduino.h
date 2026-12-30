// Stand-in for the Arduino core: the same calls, answered by the virtual board (sim.cpp).
#pragma once
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define LOW 0
#define HIGH 1
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define RTC_DATA_ATTR __attribute__((section("rtc_data")))  // kept when the board sleeps

uint32_t millis();
void delay(uint32_t ms);
void pinMode(int pin, int mode);
int digitalRead(int pin);
void digitalWrite(int pin, int level);
void analogReadResolution(int bits);
uint32_t analogReadMilliVolts(int pin);
void ledcSetup(uint8_t channel, uint32_t hz, uint8_t bits);
void ledcAttachPin(uint8_t pin, uint8_t channel);
void ledcWrite(uint8_t channel, uint32_t duty);
void ledcWriteTone(uint8_t channel, uint32_t hz);
void configTzTime(const char* tz, const char* server1, const char* server2, const char* server3);

// The clock of the simulation, not the computer's: it can be fast-forwarded.
time_t simTime(time_t* out);
struct tm* simLocaltime(const time_t* t, struct tm* out);
#define time(x) simTime(x)
#define localtime_r(t, out) simLocaltime(t, out)

struct SerialPort {
  void begin(uint32_t) {}
  void flush() {}
  void printf(const char* format, ...) __attribute__((format(printf, 2, 3)));
  void println(const char* line);
};
extern SerialPort Serial;
