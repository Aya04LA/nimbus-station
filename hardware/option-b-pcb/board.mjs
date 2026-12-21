// Nimbus Node v1: carrier PCB for an ESP32 DevKit V1 (DOIT, 30 pin).
// Run: node board.mjs  -> out/ (schematic + PCB SVGs, Gerbers, BOM, KiCad PCB, netlist)
//
// Same 80 x 56 mm outline and 4 x M3 holes (+/-36, +/-24) as the printed sled (option A),
// so both mount on the same standoffs. The DevKit plugs into two 15-pin female headers
// with its USB end flush with the left board edge.
import { RootCircuit } from 'tscircuit';
import { createElement as h } from 'react';

// ---------- DevKit header rows (left -> right, USB end on the left) ----------
// Rotating the DOIT pinout 90 deg clockwise puts the EN..VIN column on top and
// the D23..3V3 column on the bottom.
export const TOP_ROW = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'];
export const BOT_ROW = ['V3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'];

const ROW_PITCH = 25.4;          // distance between the DevKit pin rows (measure yours!)
const DK_Y = 6;                  // centre line of the DevKit (keeps the body clear of the M3 screw heads)
const FIRST_PIN_X = -35;         // VIN / 3V3 pins, 5 mm from the USB end at x = -40
const HDR_X = FIRST_PIN_X + 7 * 2.54; // centre of a 15-pin row
const SENSOR_Y = -24.2;          // sensor connector row on the bottom edge
const PASSIVE_Y = -15;         // vertical axial resistors

const n = (name) => `net.${name}`;

// each entry: { label: net } for a header, in pin order
const header = (name, x, y, pins, extra = {}) =>
  h('pinheader', {
    name, pinCount: pins.length, pitch: '2.54mm', pcbX: x, pcbY: y,
    pinLabels: pins.map((p) => p[0]), showSilkscreenPinLabels: true,
    connections: Object.fromEntries(pins.filter((p) => p[1]).map(([l, net]) => [l, n(net)])),
    ...extra,
  });

const axialR = (name, resistance, x, y, a, b) =>
  h('resistor', {
    name, resistance, footprint: 'axial_p0.4in', pcbX: x, pcbY: y, pcbRotation: 90,
    connections: { pin1: n(a), pin2: n(b) },
  });

const topNets = { VIN: 'VIN5', GND: 'GND', D13: 'IO13', D14: 'IO14', D27: 'RAIN_DO', D26: 'IO26',
  D25: 'RAIN_PWR', D33: 'MODE', D32: 'VBAT_SENSE', D35: 'LDR', D34: 'RAIN_AO' };
const botNets = { V3V3: 'V3_3', GND: 'GND', D4: 'DHT', RX2: 'LED_R', TX2: 'LED_G', D18: 'LED_B',
  D19: 'BUZ_IO', D21: 'SDA', D22: 'SCL', D23: 'IO23' };

export function NimbusNode() {
  return h('board', {
    width: '80mm', height: '56mm', borderRadius: '3mm', title: 'Nimbus Node v1',
    solderMaskColor: '#1d3b5c', silkscreenColor: '#ffffff',
    minTraceWidth: 0.25, nominalTraceWidth: 0.3,
  },
    // --- ESP32 DevKit sockets ---
    header('J1', HDR_X, DK_Y + ROW_PITCH / 2, TOP_ROW.map((l) => [l, topNets[l]]), { gender: 'female' }),
    header('J2', HDR_X, DK_Y - ROW_PITCH / 2, BOT_ROW.map((l) => [l, botNets[l]]), { gender: 'female' }),

    // --- sensor ports, bottom edge; same order as the sled comb ---
    header('J_DHT', -27.5, SENSOR_Y, [['3V3', 'V3_3'], ['DAT', 'DHT'], ['GND', 'GND']]),
    header('J_BMP', -17, SENSOR_Y, [['VCC', 'V3_3'], ['GND', 'GND'], ['SCL', 'SCL'], ['SDA', 'SDA']]),
    header('J_RAIN', -5, SENSOR_Y, [['VCC', 'VRAIN'], ['GND', 'GND'], ['DO', 'RAIN_DO'], ['AO', 'RAIN_AO']]),
    header('J_LDR', 4.5, SENSOR_Y, [['3V3', 'V3_3'], ['SIG', 'LDR']]),
    header('J_RGB', 13.5, SENSOR_Y, [['R', 'LED_R_K'], ['G', 'LED_G_K'], ['B', 'LED_B_K'], ['COM', 'RGB_COM']]),
    header('J_BUZ', 22.5, SENSOR_Y, [['POS', 'V3_3'], ['NEG', 'BUZ_N']]),
    header('J_MODE', 29.5, SENSOR_Y, [['IO33', 'MODE'], ['GND', 'GND']]),

    // --- passives (through-hole, easy to hand-solder) ---
    axialR('R1', '10k', -30, PASSIVE_Y, 'V3_3', 'DHT'),          // DHT pull-up (skip if the module has one)
    axialR('R2', '10k', 1.5, PASSIVE_Y, 'LDR', 'GND'),           // LDR divider low side
    axialR('R3', '220', 9, PASSIVE_Y, 'LED_R', 'LED_R_K'),
    axialR('R4', '220', 12.5, PASSIVE_Y, 'LED_G', 'LED_G_K'),
    axialR('R5', '220', 16, PASSIVE_Y, 'LED_B', 'LED_B_K'),
    axialR('R6', '1k', 20, PASSIVE_Y, 'BUZ_IO', 'Q1_B'),         // transistor base

    // buzzer driver: NPN low-side switch + flyback diode
    h('chip', {
      name: 'Q1', footprint: 'to92', pcbX: 25, pcbY: PASSIVE_Y, manufacturerPartNumber: 'S8050 (or 2N2222A, E-B-C)',
      pinLabels: { pin1: 'E', pin2: 'B', pin3: 'C' },
      connections: { E: n('GND'), B: n('Q1_B'), C: n('BUZ_N') },
    }),
    h('diode', {
      name: 'D1', footprint: 'axial_p0.4in', manufacturerPartNumber: '1N4148', pcbX: 30.5, pcbY: PASSIVE_Y, pcbRotation: 90,
      connections: { anode: n('BUZ_N'), cathode: n('V3_3') },
    }),

    // --- jumpers ---
    // rain sensor supply: cap on 1-2 = always powered (wake-on-rain), 2-3 = switched by GPIO25 (less corrosion)
    header('JP1', 26.5, 6, [['3V3', 'V3_3'], ['VR', 'VRAIN'], ['IO25', 'RAIN_PWR']]),
    // RGB common pin: cap on 1-2 = common-cathode LED, 2-3 = common-anode LED
    header('JP2', 26.5, -1.5, [['GND', 'GND'], ['COM', 'RGB_COM'], ['3V3', 'V3_3']]),

    // --- battery mode: low-quiescent LDO feeds 3V3 directly, bypassing the DevKit regulator ---
    header('J_BAT', 30, 25.6, [['VBAT', 'VBAT'], ['GND', 'GND']]),
    h('chip', {
      name: 'U1', footprint: 'sot23_5', pcbX: 25, pcbY: 20.5, manufacturerPartNumber: 'AP2112K-3.3',
      pinLabels: { pin1: 'VIN', pin2: 'GND', pin3: 'EN', pin4: 'NC', pin5: 'VOUT' },
      connections: { VIN: n('VBAT'), GND: n('GND'), EN: n('VBAT'), VOUT: n('V_LDO') },
    }),
    h('capacitor', { name: 'C1', capacitance: '1uF', footprint: '0805', pcbX: 21.5, pcbY: 20.5, pcbRotation: 90,
      connections: { pin1: n('VBAT'), pin2: n('GND') } }),
    h('capacitor', { name: 'C2', capacitance: '10uF', footprint: '0805', pcbX: 28.5, pcbY: 20.5, pcbRotation: 90,
      connections: { pin1: n('V_LDO'), pin2: n('GND') } }),
    // fit JP3 ONLY when running from the battery with USB unplugged
    header('JP3', 25, 15.5, [['LDO', 'V_LDO'], ['3V3', 'V3_3']]),
    // battery voltage sense: 220k/220k divider into GPIO32 (ADC1)
    axialR('R7', '220k', 14.5, 9, 'VBAT', 'VBAT_SENSE'),
    axialR('R8', '220k', 18, 9, 'VBAT_SENSE', 'GND'),
    h('capacitor', { name: 'C3', capacitance: '100nF', footprint: '0805', pcbX: 21.5, pcbY: 11, pcbRotation: 90,
      connections: { pin1: n('VBAT_SENSE'), pin2: n('GND') } }),

    // --- expansion: anemometer / second I2C device (e.g. OLED) ---
    header('J_EXP', 37.2, 0, [['3V3', 'V3_3'], ['GND', 'GND'], ['5V', 'VIN5'], ['IO13', 'IO13'],
      ['IO14', 'IO14'], ['IO26', 'IO26'], ['IO23', 'IO23']], { pcbOrientation: 'vertical' }),
    header('J_I2C', 17, 25.6, [['GND', 'GND'], ['VCC', 'V3_3'], ['SCL', 'SCL'], ['SDA', 'SDA']]),

    // --- mounting holes shared with the sled and the box standoffs ---
    ...[[-36, 24], [36, 24], [-36, -24], [36, -24]].map(([x, y], i) =>
      h('hole', { name: `H${i + 1}`, diameter: '3.2mm', pcbX: x, pcbY: y })),

    // --- silkscreen (under the DevKit: visible when it's unplugged) ---
    h('silkscreentext', { text: 'NIMBUS NODE', pcbX: HDR_X, pcbY: DK_Y + 2, fontSize: '3.2mm', anchorAlignment: 'center' }),
    h('silkscreentext', { text: 'v1  EFM IoT 2026  Aya & Kaoutar', pcbX: HDR_X, pcbY: DK_Y - 3, fontSize: '1.2mm', anchorAlignment: 'center' }),
    h('silkscreentext', { text: 'USB', pcbX: -37.5, pcbY: DK_Y, fontSize: '1.2mm', anchorAlignment: 'center' }),
    h('silkscreentext', { text: 'RAIN PWR', pcbX: 26.5, pcbY: 3.7, fontSize: '1mm', anchorAlignment: 'center' }),
    h('silkscreentext', { text: 'RGB COM', pcbX: 26.5, pcbY: -3.8, fontSize: '1mm', anchorAlignment: 'center' }),
    h('silkscreentext', { text: 'BATT ONLY', pcbX: 25, pcbY: 13.2, fontSize: '1mm', anchorAlignment: 'center' }),
  );
}

export async function build() {
  const circuit = new RootCircuit();
  circuit.add(h(NimbusNode));
  await circuit.renderUntilSettled();
  return circuit.getCircuitJson();
}
