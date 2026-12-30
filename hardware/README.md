# Nimbus Node: hardware

Two ways to mount the ESP32 DevKit in the station. Both share **one footprint**: an 80 × 56 mm outline with 3 mm corners and **4 × M3 holes at (±36, ±24) mm**, so either one screws onto the same standoffs in the electronics box.

| | Option A: printed sled | Option B: Nimbus Node PCB |
|---|---|---|
| What it is | A 3D-printed cradle that holds the DevKit; Dupont wires leave through a labelled comb | A custom carrier board: the DevKit plugs into sockets, and every sensor gets a labelled header |
| Needs | The school printer (~22 cm³ of filament) | Ordering the PCB (a few dollars + shipping) and soldering |
| Source | [`option-a-sled/sled.mjs`](option-a-sled/sled.mjs) | [`option-b-pcb/board.mjs`](option-b-pcb/board.mjs) |
| Outputs | `out/nimbus-sled.stl` + preview renders | Gerbers (zip), drill files, BOM, KiCad PCB + schematic, SVG previews |

Both are **code-defined (parametric)**: change a number at the top of the file and rebuild.

```bash
( cd hardware/option-a-sled && npm ci && npm run build )
```
```bash
( cd hardware/option-b-pcb && npm ci && npm run build && npm test )
```

---

## Battery safety
> ⚠️ **Read this before you connect a battery. The battery part has never been built or tested.** A lithium cell that is short-circuited, reversed or overcharged can catch fire.
>
> - Use **one protected 3.7 V Li-ion or LiPo cell** (4.2 V when full), one with a built-in protection circuit. The regulator accepts 6 V at most: never two cells in series, never 9 V.
> - The board has **no charger, no fuse, no reverse-polarity protection and no cut-off**. Take the cell out and charge it in a real charger.
> - **Check + and − with a multimeter** at the plug before connecting it to J_BAT. The wire colours of these plugs are not reliable.
> - **Remove JP3 before you plug in USB**, and fit it only with USB unplugged.
> - Don't leave the station on a battery unattended, or in the full sun, until you have watched it work.
>
> USB power needs none of this: start with it.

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

![The printed sled with the DevKit in place](../docs/images/sled.png)

- **USB-end cradle + antenna-end cradle.** These hold the DevKit 22 mm up by its only pin-free areas. The pins hang into an open cavity, leaving room for Dupont housings.
- **Pocket with a 0.4 mm clearance**, plus a **zip-tie slot** through the antenna cradle to lock the board down.
- **Wire comb** on the front edge with 6 slots, labelled **DHT · BMP · RAIN · LDR · RGB · BUZ** (engraved 0.6 mm). This is the same order as the PCB's sensor headers.
- **Embossed NIMBUS logo + cloud.** It prints without supports.
- Notches around the mounting holes, so M3 screw heads seat flat.

**Print settings:** base flat on the bed, no supports, 0.2 mm layers, 3 walls, 20 % infill. Use PETG if available, otherwise PLA. For a two-colour logo, pause at the layer at z = 2.4 mm and swap filament.

**Tinkercad:** *Import → nimbus-sled.stl* to add your own touches (names, a different logo). Keep the 4 holes where they are.

### Wiring without the PCB
Do it with USB unplugged. The DevKit has one `3V3` pin and two `GND` pins, so share them through a small breadboard or a strip of connected pins.

| Part | Its pin | Goes to | Extra parts |
|---|---|---|---|
| DHT22 | VCC / DATA / GND | 3V3 / GPIO4 / GND | 10 kΩ from DATA to 3V3, unless the sensor is on a small board that has one |
| BMP280 | VCC / GND / SCL / SDA | 3V3 / GND / GPIO22 / GPIO21 | |
| Rain module | VCC / GND / DO / AO | 3V3 / GND / GPIO27 / GPIO34 | |
| LDR | leg 1 / leg 2 | 3V3 / GPIO35 | 10 kΩ from GPIO35 to GND |
| RGB LED, common cathode | R / G / B / long leg | GPIO16 / 17 / 18 / GND | one 220 Ω resistor on each of R, G and B |
| RGB LED, common anode | R / G / B / long leg | GPIO16 / 17 / 18 / 3V3 | same, and set `RGB_COMMON_ANODE 1` in `config.h` |
| Buzzer | + / − | 3V3 / collector of an NPN transistor (S8050, 2N2222A) | emitter to GND, base to GPIO19 through 1 kΩ, and a 1N4148 across the buzzer with its stripe on + |
| Battery mode | | GPIO33 to GND | only for battery mode; without the 220 k/220 k divider set `BATTERY_SENSE 0` |

**To buy or borrow:** ESP32 DevKit V1 (30 pins), DHT22, BMP280 module, rain plate with its comparator module, LDR, RGB LED, buzzer, 1 NPN transistor, 1 × 1N4148, 2 or 3 × 10 kΩ, 3 × 220 Ω, 1 × 1 kΩ, Dupont wires, a USB **data** cable, 4 × M3 screws.

---

## Option B: Nimbus Node v2 carrier PCB

![Drawing of the PCB](../docs/images/board.png)

2-layer board, 80 × 56 mm, dark-blue solder mask and white silkscreen. It's mostly through-hole, so it's beginner-solderable. Only U1, C1, C2 and C3 are surface-mount (SOT-23-5 / 0805), and those are only needed for battery mode.

The build routes the board, then [`check.mjs`](option-b-pcb/check.mjs) looks at the copper on its own: every net connected, vias 0.3 mm holes in 0.6 mm pads, traces at least 0.25 mm, gaps at least 0.15 mm (0.20 mm today), printed text at least 1 mm. That fits the standard service of the usual fabs, but it is not KiCad's DRC: run that too before you order.

**What changed since v1:** larger vias (v1 had 0.2 mm holes, which many fabs refuse or charge for), larger gaps, readable labels, + and − at the battery, and a stripe for D1.

### What's on it
| Ref | Function | ESP32 pin |
|---|---|---|
| J1, J2 | 15-pin female sockets for the DevKit (USB end at the board edge) | n/a |
| J_DHT + R1 | DHT22 port + 10 k pull-up (leave R1 off if your module has one) | GPIO4 |
| J_BMP, J_I2C | BMP280 + a second I²C port for an OLED, for example | SDA 21 / SCL 22 |
| J_RAIN + JP1 | Rain sensor. **JP1 1-2** = always powered (wake-on-rain); **2-3** = powered by GPIO25 only while reading (slower corrosion, no wake-on-rain): set `RAIN_POWER_SWITCHED 1` in `config.h` | AO 34, DO 27, PWR 25 |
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
1. Open `option-b-pcb/out/nimbus-node.kicad_pcb` in KiCad and run *Inspect → Design Rules Checker*. Print the board at 100 % on paper and lay your DevKit and parts on it.
1. Upload `option-b-pcb/out/nimbus-node-gerbers.zip` to any PCB fab (JLCPCB, PCBWay…): 2 layers, 1.6 mm thickness, any colour.
2. Most fabs show a preview after upload. **Check it** against the drawing above before you pay.
3. Parts: `nimbus-node-bom.csv` lists what goes on the board, with quantities and what only battery mode needs. The sensors are in the list of option A.

### Editing it
- **In code (recommended):** edit `board.mjs` and run `npm run build`. Everything regenerates, re-routes and re-checks.
- **In KiCad / EasyEDA Pro:** open `out/nimbus-node.kicad_pcb`. EasyEDA Pro can import KiCad files. KiCad also gives you a 3D render of the board for the report.

### Known limits
- The schematic SVG is auto-arranged: correct, but not drawn for beauty. For the report, use a hand-drawn block diagram or tidy it in KiCad.
- Some traces pass under the DevKit's antenna end. The antenna sits ~8.5 mm above the board on the sockets, so the effect should be small. If Wi-Fi is weak, check RSSI with the board in and out of the carrier.
- The TO-92 footprint's pin order must match your transistor. S8050, 2N2222A (TO-92) and 2N3904 are all E-B-C. Check yours before soldering.
- This board has **not been made or tested yet**. Treat v2 as a prototype.
- Reverse-polarity protection and a fuse at J_BAT are planned for the next version.
