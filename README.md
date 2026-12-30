# Nimbus Station

**A local weather station you can print, solder and deploy: designed from the board up.**
Hardware, CAD and firmware by **Aya Laajoul** ([@Aya04LA](https://github.com/Aya04LA)).

![CI](https://github.com/Aya04LA/nimbus-station/actions/workflows/ci.yml/badge.svg)

> **Status: designed and tested in software, not built yet.** The circuit board hasn't been made and the firmware hasn't run on a real ESP32.

<p align="center">
  <a href="https://aya04la.github.io/nimbus-station/"><img src="docs/images/virtual-board.gif" width="720" alt="The virtual board: water on the rain sensor turns the light blue, cutting the Wi-Fi turns it red, and an hour of damp air makes the model predict rain"></a><br>
  <b><a href="https://aya04la.github.io/nimbus-station/">Try the virtual board</a></b>: the station's real firmware, running in your browser.
</p>

Nimbus measures temperature, humidity, pressure, light and rain at *your* spot, where the regional forecast is often wrong. This repo is **the station itself**: the electronics, the enclosure and the code that runs on it.

The data goes to **[nimbus-insights](https://github.com/K40ut4r/nimbus-insights)**, built by Kaoutar. That repo stores the readings, learns from them, and forecasts the next 3 hours.

> EFM project, IoT module: Project 15, *Station météo locale et prévision à court terme*.

## What's in here

<p align="center">
  <img src="docs/images/board.png" width="49%" alt="Drawing of the Nimbus Node v2 circuit board with its labelled connectors">
  <img src="docs/images/sled.png" width="46%" alt="3D view of the printed sled holding the ESP32 board">
</p>

### 🔌 Nimbus Node v2: a custom carrier PCB
A board designed around the ESP32 DevKit instead of a breadboard tangle. See [`hardware/`](hardware/).
- Labelled ports for every sensor.
- **Jumper-selectable rain-sensor power**: always on (rain wakes the chip) or on only during a reading (the plate corrodes slower).
- Works with **either RGB LED type**.
- **Battery mode** with a low-quiescent regulator that bypasses the DevKit's power-hungry one, plus battery-voltage sensing. Read the [battery safety box](hardware/README.md#battery-safety) first.
- 2 layers, Gerbers included. The whole board is **code** ([`board.mjs`](hardware/option-b-pcb/board.mjs)): change a line and CI re-routes it and checks holes, gaps and connections. KiCad's own check is still to do before ordering.

### 🖨️ Printed sled: the no-solder option
A parametric 3D-printed cradle with a labelled wire comb and an embossed logo. It prints with no supports and uses **the same footprint as the PCB**, so both fit the same enclosure. See [`sled.mjs`](hardware/option-a-sled/sled.mjs).

### 📡 Firmware v0.3
ESP32 firmware (PlatformIO, Arduino) with:
- **two power modes** chosen by a jumper: always-on, or wake → measure → publish → deep sleep;
- **wake-on-rain**: the first drop after a dry spell wakes the chip. Drizzle can't keep it awake;
- an **offline queue** that survives deep sleep. Readings and alerts leave it only after the broker confirms them (MQTT QoS 1);
- **on-device rain prediction** (Edge AI) from humidity, time of day and the 3 h pressure tendency. Model 1.0.0, trained by Kaoutar, relies mostly on humidity, and **about 3 alerts in 4 are still false**;
- a local JSON endpoint at `http://nimbus.local/api/now`, and an RGB LED + buzzer status language.

The decision logic lives in a hardware-free core library with **45 unit tests**. The whole firmware also runs on the virtual board in **27 more tests**, battery mode included. Details: [`firmware/README.md`](firmware/README.md).

### 📜 Contract-driven
Topics, QoS and valid ranges are generated from [`contract/nimbus-contract.json`](contract/), the interface shared with nimbus-insights. CI fails if the firmware header or the other repo's copy differs.

## Status
**Done, in software**
- Shared contract and generated firmware header
- Firmware v0.3, compiled in CI for the ESP32
- Virtual board running that same firmware
- Rain model 1.0.0 compiled in, with the same results as in Python
- Carrier PCB v2 and printed sled designed

**Next, on real hardware**
- First flash on an ESP32, then sensor calibration
- Measurements: deep-sleep current, battery life, Wi-Fi signal
- KiCad check of the PCB, then ordering and soldering it
- Printing the sled
- Stevenson screen (radiation shield), electronics box, rain-sensor cradle, mast clamp

## Build it
Each block can be pasted on its own, from the root of the repository.

```bash
( cd hardware/option-a-sled && npm ci && npm run build )   # -> out/nimbus-sled.stl
```
```bash
( cd hardware/option-b-pcb && npm ci && npm run build && npm test )   # -> out/: Gerbers, BOM, KiCad files
```
```bash
cp -n firmware/include/secrets.example.h firmware/include/secrets.h   # then fill in your Wi-Fi and broker
pio run -d firmware -e esp32dev && pio test -d firmware -e native
```

New to PlatformIO or to the ESP32? Follow [First flash, step by step](firmware/README.md#first-flash-step-by-step).

## Repo map
```
contract/    shared interface with nimbus-insights
hardware/    option-a-sled (3D print) · option-b-pcb (custom board) · wiring and build guide
firmware/    ESP32 code (PlatformIO) · sim/ = the virtual board
tools/       generators: contract header, pictures
docs/        pictures, and the original plan
```

---
Part of **Nimbus**, a two-person project:

| | Owner | Repo |
|---|---|---|
| 🛰️ The station: hardware, CAD, firmware | Aya Laajoul | **nimbus-station** (you are here) |
| 🧠 The intelligence: data, ML, API, dashboard | Kaoutar | [nimbus-insights](https://github.com/K40ut4r/nimbus-insights) |

## Credits
Built with [tscircuit](https://github.com/tscircuit/tscircuit), [Manifold](https://github.com/elalish/manifold), [opentype.js](https://github.com/opentypejs/opentype.js), [ArduinoJson](https://github.com/bblanchon/ArduinoJson), [arduino-mqtt](https://github.com/256dpi/arduino-mqtt), and Adafruit's [BMP280](https://github.com/adafruit/Adafruit_BMP280_Library) and [DHT](https://github.com/adafruit/DHT-sensor-library) libraries. The letters on the sled are [DejaVu Sans Bold](https://dejavu-fonts.github.io/) ([licence](hardware/option-a-sled/font/LICENSE.txt)).

## Licence
[MIT](LICENSE) for the work in this repository. Two parts come from elsewhere: the rain model in `firmware/include/edge_model.h` was trained by Kaoutar in [nimbus-insights](https://github.com/K40ut4r/nimbus-insights), and the sled's font has [its own licence](hardware/option-a-sled/font/LICENSE.txt).
