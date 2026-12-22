// Local, read-only JSON endpoint (always-on mode only):
//   GET http://nimbus.local/api/now      last reading + derived values + forecast
//   GET http://nimbus.local/api/history  the 3-4 h pressure history in RTC memory
//   GET http://nimbus.local/health       uptime, memory, link state, queue, versions
#pragma once

namespace web {
void begin();
void loop();
}  // namespace web
