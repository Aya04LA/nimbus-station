// RGB LED + buzzer. The pattern logic is in nimbus_core/ui_state (unit-tested);
// this file only drives the pins.
#pragma once
#include <stdint.h>

#include "ui_state.h"

namespace ui {

void begin();
void setState(const nimbus::StationState& s);
void chirp(uint8_t times);         // non-blocking; played by update()
void update(uint32_t now_ms);      // call every loop
void showFor(uint32_t ms);         // blocking, for battery mode before sleep
void off();

}  // namespace ui
