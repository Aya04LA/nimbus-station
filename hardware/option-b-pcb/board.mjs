// Nimbus Node v2: carrier PCB for an ESP32 DevKit V1 (DOIT, 30 pin).
// Run: npm run build  -> out/ (schematic + PCB SVGs, Gerbers, BOM, KiCad PCB, netlist)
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
    pinLabels: pins.map((p) => p[0]), showSilkscreenPinLabels: false, // drawn by silkscreen() below, large enough to read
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
    width: '80mm', height: '56mm', borderRadius: '3mm', title: 'Nimbus Node v2',
    solderMaskColor: '#1d3b5c', silkscreenColor: '#ffffff',
    minTraceWidth: 0.25, nominalTraceWidth: 0.3,
    // What a cheap fab makes without extra cost (checked again in check.mjs)
    minViaHoleDiameter: 0.3, minViaPadDiameter: 0.6, minViaHoleEdgeToViaHoleEdgeClearance: 0.3,
    minTraceToPadEdgeClearance: 0.2, minViaEdgeToPadEdgeClearance: 0.2, minTraceToHoleEdgeClearance: 0.3,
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
      name: 'Q1', footprint: 'to92_id0.7mm_od1.05mm', pcbX: 25, pcbY: PASSIVE_Y, manufacturerPartNumber: 'S8050 (or 2N2222A, E-B-C)',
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

  );
}

// ---------- silkscreen ----------
// Fabs print lines and letters under about 1 mm badly, so every text is 1 mm or taller.
// Pin labels: header -> [y of the labels, names in pin order]
const PIN_LABELS = {
  J1: [21, ['VIN', 'GND', '13', '12', '14', '27', '26', '25', '33', '32', '35', '34', 'VN', 'VP', 'EN']],
  J2: [-4.6, ['3V3', 'GND', '15', '2', '4', 'RX2', 'TX2', '5', '18', '19', '21', 'RX0', 'TX0', '22', '23']],
  J_DHT: [-22.2, ['3V3', 'DAT', 'GND']], J_BMP: [-22.2, ['VCC', 'GND', 'SCL', 'SDA']],
  J_RAIN: [-22.2, ['VCC', 'GND', 'DO', 'AO']], J_LDR: [-22.2, ['3V3', 'SIG']],
  J_RGB: [-22.2, ['R', 'G', 'B', 'COM']], J_BUZ: [-22.2, ['+', '-']], J_MODE: [-22.2, ['33', 'GND']],
  JP1: [7.9, ['3V3', 'VR', 'IO25']], JP2: [0.4, ['GND', 'COM', '3V3']],
  JP3: [17.4, ['LDO', '3V3']], J_I2C: [23.6, ['GND', 'VCC', 'SCL', 'SDA']],
};
// Other texts: [text, x, y, height]
const TEXTS = [
  ['NIMBUS NODE', HDR_X, DK_Y + 2, 3.2], ['v2  EFM IoT 2026  Aya & Kaoutar', HDR_X, DK_Y - 3, 1.2],
  ['USB', -37.8, DK_Y, 1.2],
  ['J1', -17.2, 22.6, 1.1], ['J2', -17.2, -3, 1.1],
  ['J_DHT', -27.5, -26.7, 1.1], ['J_BMP', -17, -26.7, 1.1], ['J_RAIN', -5, -26.7, 1.1], ['J_LDR', 4.5, -26.7, 1.1],
  ['J_RGB', 13.5, -26.7, 1.1], ['J_BUZ', 22.5, -26.7, 1.1], ['J_MODE', 29.5, -26.7, 1.1],
  ['JP1 RAIN PWR', 26.5, 3.8, 1.1], ['JP2 RGB COM', 26.5, -3.8, 1.1], ['JP3 BATTERY ONLY', 25, 13.3, 1.1],
  ['+', 28.73, 23.3, 2.4], ['-', 31.27, 23.3, 2.4], ['J_BAT', 32.2, 21.3, 1.1], ['J_I2C', 17, 22.1, 1.1],
  ['R1', -31.8, -15, 1.1], ['R2', -0.3, -15, 1.1], ['R3', 7.2, -15, 1.1], ['R4', 10.7, -15, 1.1], ['R5', 14.2, -15, 1.1],
  ['R6', 18.2, -15, 1.1], ['R7', 12.7, 9, 1.1], ['R8', 16.2, 9, 1.1], ['D1', 32.4, -15, 1.1], ['K', 32.2, -9.9, 1.1],
  ['Q1', 25, -9.5, 1.1], ['E', 21.9, -14, 1.1], ['C', 28.1, -14, 1.1],
  ['U1', 22.9, 22.7, 1.1], ['C1', 19.6, 20.5, 1.1], ['C2', 30.5, 19.4, 1.1], ['C3', 24, 11, 1.1],
  ['J_EXP', 36.6, 9.7, 1.1],
  ...['3V3', 'GND', '5V', '13', '14', '26', '23'].map((t, i) => [t, 34.3, 7.62 - i * 2.54, 1.1]),
];

function silkscreen(cj) {
  const kept = cj.filter((e) => e.type !== 'pcb_silkscreen_text');
  const source = Object.fromEntries(cj.filter((e) => e.type === 'source_component').map((e) => [e.source_component_id, e.name]));
  const component = Object.fromEntries(cj.filter((e) => e.type === 'pcb_component').map((e) => [source[e.source_component_id], e.pcb_component_id]));
  const ports = cj.filter((e) => e.type === 'pcb_port');
  const board = cj.find((e) => e.type === 'pcb_board');
  let id = 0;
  const text = (t, x, y, height) => kept.push({
    type: 'pcb_silkscreen_text', pcb_silkscreen_text_id: `pcb_silkscreen_text_${id++}`, text: t, font: 'tscircuit2024',
    font_size: height, anchor_position: { x, y }, anchor_alignment: 'center', ccw_rotation: 0, layer: 'top',
    subcircuit_id: board.subcircuit_id,
  });
  for (const [name, [y, labels]] of Object.entries(PIN_LABELS)) {
    const pins = ports.filter((p) => p.pcb_component_id === component[name]);
    if (pins.length !== labels.length) throw new Error(`${name}: ${pins.length} pins, ${labels.length} labels`);
    labels.forEach((label, i) => text(label, pins[i].x, y, 1));
  }
  for (const t of TEXTS) text(...t);
  // The stripe of D1 (its cathode, K) as on the part itself
  const diode = ports.filter((p) => p.pcb_component_id === component.D1);
  const names = Object.fromEntries(cj.filter((e) => e.type === 'source_port').map((e) => [e.source_port_id, [e.name, ...(e.port_hints ?? [])]]));
  const cathode = diode.find((p) => names[p.source_port_id].includes('cathode'));
  const inward = Math.sign(PASSIVE_Y - cathode.y);
  const path = (route, stroke_width) => kept.push({
    type: 'pcb_silkscreen_path', pcb_silkscreen_path_id: `pcb_silkscreen_path_d1_${id++}`, layer: 'top', route, stroke_width,
    pcb_component_id: component.D1, subcircuit_id: board.subcircuit_id,
  });
  const [x, y] = [cathode.x, cathode.y + inward * 3];
  path([{ x: x - 0.9, y }, { x: x + 0.9, y }], 0.6);
  path([{ x: x - 0.9, y }, { x: x - 0.9, y: y + inward * 4 }, { x: x + 0.9, y: y + inward * 4 }, { x: x + 0.9, y }], 0.15);
  return kept;
}

export async function build() {
  const circuit = new RootCircuit();
  circuit.add(h(NimbusNode));
  await circuit.renderUntilSettled();
  return silkscreen(circuit.getCircuitJson());
}
