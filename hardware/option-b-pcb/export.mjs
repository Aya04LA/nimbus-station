// Builds the board and writes every output. Fails on routing errors and on anything check.mjs finds.
import fs from 'node:fs';
import { check } from './check.mjs';
import { zip } from './zip.mjs';
import { build } from './board.mjs';
import { convertCircuitJsonToPcbSvg, convertCircuitJsonToSchematicSvg } from 'circuit-to-svg';

const cj = await build();
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/nimbus-node.circuit.json', JSON.stringify(cj, null, 1));

const problems = cj.filter((e) => /_error$/.test(e.type));
const warnings = cj.filter((e) => /_warning$/.test(e.type) && !/manufacturer_part_number|missing_sheet/.test(e.type));
const traces = cj.filter((e) => e.type === 'pcb_trace').length;
const vias = cj.filter((e) => e.type === 'pcb_via').length;
console.log(`pcb traces: ${traces}, vias: ${vias}, errors: ${problems.length}, warnings: ${warnings.length}`);
const result = check(cj);
console.log(`check: ${result.nets} nets connected, smallest gap ${result.closest.toFixed(2)} mm, problems: ${result.problems.length}`);
problems.push(...result.problems.map((message) => ({ type: 'check', message })));
for (const e of problems) console.log('  ERROR', e.type, '-', e.message);
for (const e of warnings.slice(0, 15)) console.log('  warn ', e.type, '-', e.message);

fs.writeFileSync('out/nimbus-node-pcb.svg', convertCircuitJsonToPcbSvg(cj));
fs.writeFileSync('out/nimbus-node-schematic.svg', convertCircuitJsonToSchematicSvg(cj));
if (process.argv.includes('--svg-only')) process.exit(problems.length ? 1 : 0);

// Gerbers + drill
const { convertSoupToGerberCommands, stringifyGerberCommandLayers, convertSoupToExcellonDrillCommands, stringifyExcellonDrill } =
  await import('circuit-json-to-gerber');
const layers = stringifyGerberCommandLayers(convertSoupToGerberCommands(cj));
fs.mkdirSync('out/gerbers', { recursive: true });
// No dates in the files: the same board gives the same files, and CI can tell when the committed ones are old
const undated = (text) => text.split('\n').filter((l) => !/CreationDate/.test(l)).join('\n').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, '');
const files = Object.entries(layers).map(([name, text]) => [`nimbus-node-${name}.gbr`, undated(text)]);
for (const is_plated of [true, false]) {
  const drill = stringifyExcellonDrill(convertSoupToExcellonDrillCommands({ circuitJson: cj, is_plated }));
  files.push([`nimbus-node-${is_plated ? 'plated' : 'unplated'}.drl`, undated(drill)]);
}
for (const [name, text] of files) fs.writeFileSync(`out/gerbers/${name}`, text);
fs.writeFileSync('out/nimbus-node-gerbers.zip', zip(files)); // what you upload to the fab

// Shopping list for the assembled board. Every component must be in it.
const BOM = [
  // [references, what to buy, needed for battery mode only]
  ['J1 J2', 'Female header, 15 pins, 2.54 mm'],
  ['J_DHT J_BMP J_RAIN J_LDR J_RGB J_BUZ J_MODE JP1 JP2 J_EXP J_I2C', 'Male header strip, 2.54 mm (38 pins in total)'],
  ['J_BAT JP3', 'Male header strip, 2.54 mm (4 pins in total)', true],
  ['R1 R2', 'Resistor 10k, 1/4 W, through-hole'],
  ['R3 R4 R5', 'Resistor 220 ohm, 1/4 W, through-hole'],
  ['R6', 'Resistor 1k, 1/4 W, through-hole'],
  ['R7 R8', 'Resistor 220k, 1/4 W, through-hole', true],
  ['Q1', 'NPN transistor S8050 or 2N2222A, TO-92, pins in the order E-B-C'],
  ['D1', 'Diode 1N4148, through-hole'],
  ['U1', 'Regulator AP2112K-3.3, SOT-23-5', true],
  ['C1', 'Capacitor 1 uF, 0805, 10 V or more', true],
  ['C2', 'Capacitor 10 uF, 0805, 10 V or more', true],
  ['C3', 'Capacitor 100 nF, 0805', true],
];
const listed = BOM.flatMap(([refs]) => refs.split(' ')).sort();
const placed = cj.filter((e) => e.type === 'source_component' && e.name).map((e) => e.name).sort();
if (listed.join() !== placed.join()) problems.push({ message: `BOM and board differ: ${listed} / ${placed}` }), console.log('  ERROR BOM and board differ');
const csv = (row) => row.map((v) => `"${v}"`).join(',');
fs.writeFileSync('out/nimbus-node-bom.csv', [
  csv(['Quantity', 'Reference', 'Part', 'Needed for']),
  ...BOM.map(([refs, part, battery]) => csv([refs.split(' ').length, refs, part, battery ? 'battery mode' : 'always'])),
  csv([4, '', 'Jumper cap, 2.54 mm (JP1, JP2, J_MODE, JP3)', 'always']),
].join('\n') + '\n');

// KiCad PCB (opens in KiCad; EasyEDA Pro can import KiCad files)
try {
  const kicad = await import('circuit-json-to-kicad');
  const Conv = kicad.CircuitJsonToKicadPcbConverter;
  const conv = new Conv(cj); conv.runUntilFinished();
  fs.writeFileSync('out/nimbus-node.kicad_pcb', conv.getOutputString());
  const SchConv = kicad.CircuitJsonToKicadSchConverter;
  if (SchConv) { const s = new SchConv(cj); s.runUntilFinished(); fs.writeFileSync('out/nimbus-node.kicad_sch', s.getOutputString()); }
} catch (e) { problems.push(e); console.log('  ERROR kicad export:', e.message); }

console.log('wrote', fs.readdirSync('out').join(', '), '| gerbers:', fs.readdirSync('out/gerbers').length, 'files');
process.exit(problems.length ? 1 : 0);
