# Nimbus Node: hardware

Two ways to mount the ESP32 DevKit in the station. Both share **one footprint**: an 80 × 56 mm outline with 3 mm corners and **4 × M3 holes at (±36, ±24) mm**, so either one screws onto the same standoffs in the electronics box.

| | Option A: printed sled | Option B: Nimbus Node PCB |
|---|---|---|
| What it is | A 3D-printed cradle that holds the DevKit; Dupont wires leave through a labelled comb | A custom carrier board: the DevKit plugs into sockets, and every sensor gets a labelled header |
| Needs | The school printer (~22 cm³ of filament) | Ordering the PCB (a few dollars + shipping) and soldering |
| Source | [`option-a-sled/sled.mjs`](option-a-sled/sled.mjs) | [`option-b-pcb/board.mjs`](option-b-pcb/board.mjs) |
| Outputs | `out/nimbus-sled.stl` + preview renders | Gerbers (zip), drill files, BOM, KiCad PCB + schematic, SVG previews |

Both are **code-defined (parametric)**: change a number at the top of the file and rebuild.

```
cd option-a-sled && npm install && npm run build
cd option-b-pcb  && npm install && npm run build
```

---

## Before you print or order anything: measure your DevKit

Clone boards vary. Measure yours with calipers and update the parameters if needed:

| Parameter | Default (DOIT DevKit V1, 30 pin) | Where |
|---|---|---|
| Board length × width | 51.5 × 28.5 mm | `P.dkL`, `P.dkW` (sled) |
| Distance between pin rows | 25.4 mm | `P.dkW` cradle + `ROW_PITCH` (PCB) |
| USB end → first pin | 4.8 mm | `P.usbEndToFirstPin` (sled), `FIRST_PIN_X` (PCB) |
| Pin order | `VIN GND D13 … EN` / `3V3 GND D15 … D23` | `TOP_ROW`, `BOT_ROW` (PCB) |

A **38-pin DevKitC** has a different pin order and is about 55 mm long: change `TOP_ROW`/`BOT_ROW` and the dimensions before ordering.

---

## Option A: printed sled

![sled with DevKit](option-a-sled/out/preview-with-devkit.svg)

- **USB-end cradle + antenna-end cradle.** These hold the DevKit 22 mm up by its only pin-free areas. The pins hang into an open cavity, leaving room for Dupont housings.
- **Pocket with a 0.4 mm clearance**, plus a **zip-tie slot** through the antenna cradle to lock the board down.
- **Wire comb** on the front edge with 6 slots, labelled **DHT · BMP · RAIN · LDR · RGB · BUZ** (engraved 0.6 mm). This is the same order as the PCB's sensor headers.
- **Embossed NIMBUS logo + cloud.** It prints without supports.
- Notches around the mounting holes, so M3 screw heads seat flat.

**Print settings:** base flat on the bed, no supports, 0.2 mm layers, 3 walls, 20 % infill. Use PETG if available, otherwise PLA. For a two-colour logo, pause at the layer at z = 2.4 mm and swap filament.

**Tinkercad:** *Import → nimbus-sled.stl* to add your own touches (names, a different logo). Keep the 4 holes where they are.

---

## Option B: Nimbus Node v1 carrier PCB

![PCB](option-b-pcb/out/nimbus-node-pcb.svg)

2-layer board, 80 × 56 mm, dark-blue solder mask and white silkscreen. It's mostly through-hole, so it's beginner-solderable. Only U1, C1, C2 and C3 are surface-mount (SOT-23-5 / 0805), and those are only needed for battery mode.

The autorouter finished with **0 DRC errors**: 65 traces and 71 vias, all nets routed, traces 0.25–0.3 mm wide.

### What's on it
| Ref | Function | ESP32 pin |
|---|---|---|
| J1, J2 | 15-pin female sockets for the DevKit (USB end at the board edge) | n/a |
| J_DHT + R1 | DHT22 port + 10 k pull-up (leave R1 off if your module has one) | GPIO4 |
| J_BMP, J_I2C | BMP280 + a second I²C port for an OLED, for example | SDA 21 / SCL 22 |
| J_RAIN + JP1 | Rain sensor. **JP1 1-2** = always powered (wake-on-rain); **2-3** = powered by GPIO25 only while reading (slower corrosion) | AO 34, DO 27, PWR 25 |
| J_LDR + R2 | LDR → 10 k divider | GPIO35 |
| J_RGB + R3–R5 + JP2 | RGB LED via 220 Ω resistors. **JP2 1-2** = common-cathode LED, **2-3** = common-anode | R 16, G 17, B 18 |
| J_BUZ + Q1 + R6 + D1 | Buzzer through an NPN switch (S8050/2N2222A, E-B-C) with a 1N4148 flyback diode. Works with active or passive buzzers | GPIO19 |
| J_MODE | Jumper to GND = battery / deep-sleep mode | GPIO33 |
| J_BAT, U1, C1, C2, JP3 | Battery input → AP2112K-3.3 low-quiescent LDO → 3V3. Bypasses the DevKit's own regulator in battery mode | n/a |
| R7, R8, C3 | 220 k / 220 k battery-voltage divider | GPIO32 |
| J_EXP | 3V3, GND, 5V, IO13, IO14, IO26, IO23: anemometer or future sensors | n/a |

Every analog input is on **ADC1**, because ADC2 stops working when Wi-Fi is on. The strapping pins (GPIO0/2/12/15) are left unused.

> ⚠️ **JP3 ("BATT ONLY")**: fit it only when the station runs from the battery with USB **unplugged**. With USB plugged in, two regulators would drive the 3V3 rail at once. The DevKit's own regulator can leak a little current backwards when unpowered, so **measure the real deep-sleep current** with a multimeter and report that number. Don't use a datasheet figure.

### Ordering
1. Upload `option-b-pcb/out/nimbus-node-gerbers.zip` to any PCB fab (JLCPCB, PCBWay…): 2 layers, 1.6 mm thickness, any colour.
2. Most fabs show a preview after upload. **Check it** against `nimbus-node-pcb.svg` before you pay.
3. Parts: see `nimbus-node-bom.csv`, plus 2 × 15-pin female headers, male headers, and jumper caps.

### Editing it
- **In code (recommended):** edit `board.mjs` and run `npm run build`. Everything regenerates, re-routes and re-checks.
- **In KiCad / EasyEDA Pro:** open `out/nimbus-node.kicad_pcb`. EasyEDA Pro can import KiCad files. KiCad also gives you a 3D render of the board for the report.

### Known limits (say these in the report, graders like honesty)
- The schematic SVG is auto-arranged: correct, but not drawn for beauty. For the report, use a hand-drawn block diagram or tidy it in KiCad.
- Some traces pass under the DevKit's antenna end. The antenna sits ~8.5 mm above the board on the sockets, so the effect should be small. If Wi-Fi is weak, check RSSI with the board in and out of the carrier.
- The TO-92 footprint's pin order must match your transistor. S8050, 2N2222A (TO-92) and 2N3904 are all E-B-C. Check yours before soldering.
- This board has **not been fabricated or tested yet**. Treat v1 as a prototype.
