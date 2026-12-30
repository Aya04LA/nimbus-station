#include "payload.h"

#include <ArduinoJson.h>
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>

#include "nimbus_contract.h"

namespace nimbus {

namespace {

// Appends with snprintf semantics; once `ok` is false every later call is a no-op.
struct Writer {
  char* out;
  size_t cap;
  size_t len;
  bool ok;

  void add(const char* fmt, ...) __attribute__((format(printf, 2, 3))) {
    if (!ok) return;
    va_list ap;
    va_start(ap, fmt);
    const int n = vsnprintf(out + len, cap - len, fmt, ap);
    va_end(ap);
    if (n < 0 || (size_t)n >= cap - len) {
      ok = false;
      return;
    }
    len += (size_t)n;
  }

  // JSON string with escaping of quotes, backslashes and control characters.
  void str(const char* s) {
    add("\"");
    for (; ok && *s; ++s) {
      const unsigned char c = (unsigned char)*s;
      if (c == '"' || c == '\\') add("\\%c", c);
      else if (c < 0x20) add("\\u%04x", c);
      else add("%c", c);
    }
    add("\"");
  }

  int finish() { return ok ? (int)len : -1; }
};

// Avoids "-0.0" for a value that rounds to zero.
double tidy(float v, float half_step) { return fabsf(v) < half_step ? 0.0 : (double)v; }

}  // namespace

const char* alertTypeName(AlertType t) {
  switch (t) {
    case ALERT_RAIN_NOW: return "rain_now";
    case ALERT_RAIN_FORECAST: return "rain_forecast";
    default: return "sensor_fault";
  }
}

int formatTelemetry(const Reading& r, const char* fw, char* out, size_t cap) {
  if (!out || cap == 0) return -1;
  Writer w{out, cap, 0, true};
  w.add("{\"ts\":%lu,\"seq\":%lu,\"t\":%.1f,\"h\":%.1f,\"p\":%.2f", (unsigned long)r.ts,
        (unsigned long)r.seq, tidy(r.t, 0.05f), (double)r.h, (double)r.p);
  if (!isnan(r.t_bmp)) w.add(",\"t_bmp\":%.1f", tidy(r.t_bmp, 0.05f));
  w.add(",\"light\":%.3f,\"rain_a\":%.3f,\"rain_wet\":%s", tidy(r.light, 0.0005f), tidy(r.rain_a, 0.0005f),
        r.rain_wet ? "true" : "false");
  if (!isnan(r.vbat)) w.add(",\"vbat\":%.2f", (double)r.vbat);
  w.add(",\"rssi\":%d,\"fw\":", (int)r.rssi);
  w.str(fw);
  w.add(",\"mode\":\"%s\"}", modeName(r.mode));
  return w.finish();
}

int formatAlert(uint32_t ts, AlertType type, float p, const char* detail, char* out, size_t cap) {
  if (!out || cap == 0) return -1;
  Writer w{out, cap, 0, true};
  w.add("{\"ts\":%lu,\"type\":\"%s\"", (unsigned long)ts, alertTypeName(type));
  if (!isnan(p)) w.add(",\"p\":%.3f", (double)fminf(fmaxf(p, 0.0f), 1.0f));
  w.add(",\"source\":\"edge\"");
  if (detail) {
    w.add(",\"detail\":");
    w.str(detail);
  }
  w.add("}");
  return w.finish();
}

bool isSemver(const char* s) {
  if (!s) return false;
  int parts = 0;
  while (true) {
    if (*s < '0' || *s > '9') return false;
    while (*s >= '0' && *s <= '9') ++s;
    ++parts;
    if (*s == '\0') return parts == 3;
    if (*s != '.' || parts == 3) return false;
    ++s;
  }
}

bool parseConfig(const char* json, size_t len, ConfigUpdate& out) {
  JsonDocument doc;
  if (deserializeJson(doc, json, len) != DeserializationError::Ok) return false;
  if (!doc.is<JsonObject>()) return false;

  ConfigUpdate c{};
  JsonVariant iv = doc["interval_s"];
  if (!iv.isNull()) {
    if (!iv.is<long>()) return false;  // rejects 300.5, "300", true
    long v = iv.as<long>();
    if (v < NIMBUS_CONFIG_INTERVAL_S_MIN) v = NIMBUS_CONFIG_INTERVAL_S_MIN;
    if (v > NIMBUS_CONFIG_INTERVAL_S_MAX) v = NIMBUS_CONFIG_INTERVAL_S_MAX;
    c.has_interval = true;
    c.interval_s = (uint32_t)v;
  }
  JsonVariant mv = doc["edge_model"];
  if (!mv.isNull()) {
    const char* s = mv.as<const char*>();
    if (!s || !isSemver(s) || strlen(s) >= sizeof c.edge_model) return false;
    c.has_edge_model = true;
    strcpy(c.edge_model, s);
  }
  out = c;
  return true;
}

}  // namespace nimbus
