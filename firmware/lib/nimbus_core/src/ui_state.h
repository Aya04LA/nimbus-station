// The RGB LED language (firmware/README.md) as pure functions: which pattern wins,
// and what colour it shows at a given millisecond. ui.cpp only pushes it to the pins.
#pragma once
#include <stdint.h>

namespace nimbus {

enum Pattern : uint8_t {
  PATTERN_OFF,
  PATTERN_OK,            // slow green breathe
  PATTERN_RAIN_SOON,     // blue pulse
  PATTERN_RAIN_NOW,      // fast blue blink (+ 3 chirps, in ui.cpp)
  PATTERN_SENSOR_FAULT,  // amber
  PATTERN_OFFLINE,       // red blink
};

struct StationState {
  bool rain_now;
  bool rain_predicted;
  bool sensor_fault;
  bool online;  // Wi-Fi and broker both up
};

// Most urgent first: rain now > offline > sensor fault > rain predicted > ok.
Pattern choosePattern(const StationState& s);

struct Rgb {
  uint8_t r, g, b;
};

// Colour of `p` at time `ms`. Breathing uses a triangle wave, so it is cheap and
// identical on the PC and the chip.
Rgb patternColor(Pattern p, uint32_t ms);

// Reconnect delay: 1 s, 2 s, 4 s ... capped at 60 s, plus up to 25 % jitter from
// `rand01` (0..1) so a room full of stations does not hammer the broker in sync.
uint32_t backoffMs(uint8_t attempt, float rand01);

}  // namespace nimbus
