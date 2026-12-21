# Nimbus Station

**A local weather station you can print, solder and deploy: designed from the board up.**
Hardware, CAD and firmware by **Aya Laajoul** ([@Aya04LA](https://github.com/Aya04LA)).

![CI](https://github.com/Aya04LA/nimbus-station/actions/workflows/ci.yml/badge.svg)

<p align="center">
  <img src="hardware/option-a-sled/out/preview-with-devkit.svg" width="48%" alt="Printed ESP32 sled with the DevKit in place">
  <img src="hardware/option-b-pcb/out/nimbus-node-pcb.svg" width="48%" alt="Nimbus Node v1 carrier PCB">
</p>

Nimbus measures temperature, humidity, pressure, light and rain at *your* spot, where the regional forecast is often wrong. This repo is **the station itself**: the electronics, the enclosure and the code that runs on it.

The data goes to **[nimbus-insights](https://github.com/K40ut4r/nimbus-insights)**, built by Kaoutar. Her repo stores the readings, learns from them, and forecasts the next 3 hours.

> EFM project, IoT module: Project 15, *Station météo locale et prévision à court terme*.

## What's in here

### 🔌 Nimbus Node v1: a custom carrier PCB
A board designed around the ESP32 DevKit instead of a breadboard tangle. See [`hardware/`](hardware/).
- Labelled ports for every sensor.
- **Jumper-selectable rain-sensor power**: always on (so rain wakes the chip instantly) or switched by GPIO (so the plate corrodes slower).
- Works with **either RGB LED type**.
- **Battery mode** with a low-quiescent regulator that bypasses the DevKit's power-hungry one, plus battery-voltage sensing.
- 0 DRC errors, 2 layers, Gerbers ready to order. The whole board is **code** ([`board.mjs`](hardware/option-b-pcb/board.mjs)): change a line and CI re-routes and re-checks it.

### 🖨️ Printed sled: the no-solder option
A parametric 3D-printed cradle with a labelled wire comb and an embossed logo. It prints with no supports and uses **the same footprint as the PCB**, so both fit the same enclosure. See [`sled.mjs`](hardware/option-a-sled/sled.mjs).

### 📡 Firmware (in progress)
ESP32 firmware with:
- deep sleep, and **wake-on-rain** via an interrupt;
- an offline buffer so no reading is ever lost;
- a local JSON endpoint;
- **on-device rain prediction** (Edge AI) that keeps working when the network doesn't.

Spec: [`firmware/README.md`](firmware/README.md).

### 📜 Contract-driven
Topics, QoS and valid ranges are generated from [`contract/nimbus-contract.json`](contract/), the interface shared with nimbus-insights. CI fails if the firmware header or the other repo's copy drifts.

## Status
| | |
|---|---|
| ✅ | Carrier PCB v1 designed, auto-routed, DRC clean, Gerbers exported |
| ✅ | Printed sled designed (STL), with the screw-head clearance problem found and fixed |
| ✅ | Shared contract + generated firmware header, checked in CI |
| 🔜 | Stevenson screen (radiation shield), electronics box, rain-sensor cradle, mast clamp |
| 🔜 | Firmware v1: sensors → MQTT, power modes, wake-on-rain, offline buffer |
| 🔜 | Edge rain model on device (model trained in nimbus-insights) |
| 🔜 | Real measurements: deep-sleep current, battery life, RSSI |

## Build it
```bash
cd hardware/option-a-sled && npm ci && npm run build   # -> out/nimbus-sled.stl
cd hardware/option-b-pcb  && npm ci && npm run build   # -> out/ gerbers, BOM, KiCad, SVGs
node tools/gen-contract-header.mjs                     # after any contract change
```

## Repo map
```
contract/    shared interface with nimbus-insights
hardware/    option-a-sled (3D print) · option-b-pcb (custom board) · build guide
firmware/    ESP32 code (PlatformIO)
tools/       code generators
docs/        project plan
```

---
Part of **Nimbus**, a two-person project:

| | Owner | Repo |
|---|---|---|
| 🛰️ The station: hardware, CAD, firmware | Aya Laajoul | **nimbus-station** (you are here) |
| 🧠 The intelligence: data, ML, API, dashboard | Kaoutar | [nimbus-insights](https://github.com/K40ut4r/nimbus-insights) |
