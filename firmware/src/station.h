// The station's brain: measure -> validate -> edge prediction -> queue -> publish.
// State that must survive deep sleep lives in RTC memory inside station.cpp.
#pragma once
#include <stddef.h>
#include <stdint.h>

#include "pressure_history.h"
#include "reading.h"
#include "ui_state.h"

namespace station {

struct Snapshot {
  bool has_reading;
  nimbus::Reading last;
  uint16_t faults;         // nimbus::Fault bits of the last reading
  float p_sea;             // hPa, for display only
  float dew_point;
  float tend3h;            // hPa per 3 h, NaN until 45 min of history
  float rain_p;            // model probability, NaN when the rule is used
  bool rain_predicted;
  const char* forecast;    // human-readable reason
  bool from_model;         // false = the simple rule (no trained model, or no clock yet)
};

// `cold` = power-on/reset (not a deep-sleep wake): clears the RTC state.
void begin(uint8_t mode, bool cold);

uint32_t intervalS();
void onConfig(const char* json, size_t len);

void measure();          // one full reading + edge prediction; queues telemetry and alerts
// Raises a rain_now alert if the plate has just got wet. `woken` = the plate woke the chip up:
// it counts as rain even if the drop has already run off.
void pollRain(bool woken = false);
bool rainWakeUseful();   // would rain raise an alert now? If not, sleep through it
void flush();            // publishes pending alerts, then queued telemetry (oldest first)
nimbus::StationState uiState();

const Snapshot& snapshot();
const nimbus::PressureHistory& pressureHistory();
uint16_t outboxSize();
uint16_t outboxCapacity();
uint32_t dropped();
const char* expectedModel();  // "" until the server announces one
uint8_t mode();

}  // namespace station
