#include "web.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESPmDNS.h>
#include <WebServer.h>
#include <math.h>

#include "config.h"
#include "edge.h"
#include "net.h"
#include "reading.h"
#include "station.h"

namespace web {

namespace {
WebServer server(80);
bool mdnsUp = false;

// NaN is not valid JSON: write null instead.
template <typename T>
void put(JsonObject o, const char* key, T v) {
  o[key] = v;
}
void put(JsonObject o, const char* key, float v) {
  if (isnan(v)) o[key] = nullptr;
  else o[key] = serialized(String(v, 2));
}

void send(JsonDocument& doc) {
  String body;
  serializeJson(doc, body);
  server.sendHeader("Access-Control-Allow-Origin", "*");  // read-only data, LAN only
  server.sendHeader("Cache-Control", "no-store");
  server.send(200, "application/json", body);
}

void handleNow() {
  const station::Snapshot& s = station::snapshot();
  JsonDocument doc;
  JsonObject o = doc.to<JsonObject>();
  if (!s.has_reading) {
    o["ready"] = false;
    send(doc);
    return;
  }
  const nimbus::Reading& r = s.last;
  o["ready"] = true;
  put(o, "ts", r.ts);
  put(o, "seq", r.seq);
  put(o, "t", r.t);
  put(o, "h", r.h);
  put(o, "p", r.p);
  put(o, "p_sea", s.p_sea);
  put(o, "t_bmp", r.t_bmp);
  put(o, "dew_point", s.dew_point);
  put(o, "light", r.light);
  put(o, "rain_a", r.rain_a);
  put(o, "rain_wet", r.rain_wet);
  put(o, "rssi", r.rssi);
  put(o, "tend3h", s.tend3h);
  JsonObject f = o["forecast"].to<JsonObject>();
  put(f, "rain", s.rain_predicted);
  put(f, "p", s.rain_p);
  put(f, "text", s.forecast);
  put(f, "source", s.model_trained ? "edge_model" : "rule");
  put(o, "faults", s.faults);
  send(doc);
}

void handleHistory() {
  const nimbus::PressureHistory& h = station::pressureHistory();
  JsonDocument doc;
  JsonArray a = doc["pressure"].to<JsonArray>();
  for (uint16_t i = 0; i < h.size(); ++i) {
    JsonArray row = a.add<JsonArray>();
    row.add(h.at(i).ts);
    row.add(serialized(String(h.at(i).p, 2)));
  }
  send(doc);
}

void handleHealth() {
  JsonDocument doc;
  JsonObject o = doc.to<JsonObject>();
  o["fw"] = NIMBUS_FW_VERSION;
  o["mode"] = nimbus::modeName(station::mode());
  o["uptime_s"] = millis() / 1000;
  o["heap_free"] = ESP.getFreeHeap();
  o["wifi_rssi"] = net::rssi();
  o["mqtt"] = net::online();
  o["time_valid"] = net::timeValid();
  o["interval_s"] = station::intervalS();
  o["outbox"] = station::outboxSize();
  o["outbox_capacity"] = station::outboxCapacity();
  o["dropped"] = station::dropped();
  o["edge_model"] = nimbus::builtinModel().version;
  o["edge_model_trained"] = nimbus::builtinModel().trained;
  o["edge_model_expected"] = station::expectedModel();
  send(doc);
}
}  // namespace

void begin() {
  server.on("/api/now", HTTP_GET, handleNow);
  server.on("/api/history", HTTP_GET, handleHistory);
  server.on("/health", HTTP_GET, handleHealth);
  server.onNotFound([] { server.send(404, "application/json", "{\"error\":\"not found\"}"); });
  server.begin();
}

void loop() {
  if (!mdnsUp && net::timeValid()) {  // time valid implies Wi-Fi came up at least once
    mdnsUp = MDNS.begin(MDNS_NAME);
    if (mdnsUp) MDNS.addService("http", "tcp", 80);
  }
  server.handleClient();
}

}  // namespace web
