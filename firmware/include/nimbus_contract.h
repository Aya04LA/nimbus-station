// GENERATED from contract/nimbus-contract.json. Do not edit by hand.
// Regenerate with: node tools/gen-contract-header.mjs
#pragma once

#define NIMBUS_CONTRACT_VERSION "1.0.0"

// Topic formats: snprintf(buf, sizeof buf, NIMBUS_TOPIC_TELEMETRY, stationId)
#define NIMBUS_TOPIC_TELEMETRY "nimbus/%s/telemetry"
#define NIMBUS_QOS_TELEMETRY 1
#define NIMBUS_RETAIN_TELEMETRY false
#define NIMBUS_TOPIC_STATUS "nimbus/%s/status"
#define NIMBUS_QOS_STATUS 1
#define NIMBUS_RETAIN_STATUS true
#define NIMBUS_TOPIC_ALERT "nimbus/%s/alert"
#define NIMBUS_QOS_ALERT 1
#define NIMBUS_RETAIN_ALERT false
#define NIMBUS_TOPIC_CONFIG "nimbus/%s/config"
#define NIMBUS_QOS_CONFIG 1
#define NIMBUS_RETAIN_CONFIG true

// telemetry payload: valid ranges (firmware drops readings outside them)
#define NIMBUS_TELEMETRY_TS_MIN 1700000000
#define NIMBUS_TELEMETRY_SEQ_MIN 0
#define NIMBUS_TELEMETRY_T_MIN -40
#define NIMBUS_TELEMETRY_T_MAX 60
#define NIMBUS_TELEMETRY_H_MIN 0
#define NIMBUS_TELEMETRY_H_MAX 100
#define NIMBUS_TELEMETRY_P_MIN 870
#define NIMBUS_TELEMETRY_P_MAX 1085
#define NIMBUS_TELEMETRY_T_BMP_MIN -40
#define NIMBUS_TELEMETRY_T_BMP_MAX 85
#define NIMBUS_TELEMETRY_LIGHT_MIN 0
#define NIMBUS_TELEMETRY_LIGHT_MAX 1
#define NIMBUS_TELEMETRY_RAIN_A_MIN 0
#define NIMBUS_TELEMETRY_RAIN_A_MAX 1
#define NIMBUS_TELEMETRY_VBAT_MIN 0
#define NIMBUS_TELEMETRY_VBAT_MAX 5
#define NIMBUS_TELEMETRY_RSSI_MIN -120
#define NIMBUS_TELEMETRY_RSSI_MAX 0

// status payload: valid ranges (firmware drops readings outside them)

// alert payload: valid ranges (firmware drops readings outside them)
#define NIMBUS_ALERT_TS_MIN 1700000000
#define NIMBUS_ALERT_P_MIN 0
#define NIMBUS_ALERT_P_MAX 1

// config payload: valid ranges (firmware drops readings outside them)
#define NIMBUS_CONFIG_INTERVAL_S_MIN 60
#define NIMBUS_CONFIG_INTERVAL_S_MAX 3600
