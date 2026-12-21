// Copy to secrets.h (git-ignored) and fill in. NEVER commit secrets.h.
#pragma once

#define WIFI_SSID      "your-wifi"
#define WIFI_PASSWORD  "your-wifi-password"

#define MQTT_HOST      "nimbus-pi.local"   // the Raspberry Pi running nimbus-insights
#define MQTT_PORT      1883
#define MQTT_USER      "node1"             // per-station credentials, ACL-limited to nimbus/node1/#
#define MQTT_PASSWORD  "change-me"

#define STATION_ID     "node1"             // must match ^[a-z0-9-]{3,32}$ (see contract)
#define STATION_ALTITUDE_M 0               // for sea-level pressure on the local JSON endpoint
