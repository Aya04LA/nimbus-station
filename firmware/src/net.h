// Wi-Fi, NTP and MQTT (QoS 1, Last Will "offline" on nimbus/{station}/status).
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace net {

using ConfigHandler = void (*)(const char* json, size_t len);

void begin(ConfigHandler onConfig);

// Battery mode: try once, give up after the timeouts in config.h.
bool connectBlocking();

// Always-on mode: non-blocking, reconnects with exponential backoff + jitter.
void loop();

bool online();
uint32_t retryInMs();  // time until the next MQTT attempt, 0 when online or without Wi-Fi
bool timeValid();
int8_t rssi();

enum Topic { TELEMETRY, STATUS, ALERT };
// QoS 1: returns true only once the broker acknowledged (PUBACK).
bool publish(Topic t, const char* payload);

// Lets the client receive retained messages (config) for `ms` milliseconds.
void pump(uint32_t ms);

void disconnect();

}  // namespace net
