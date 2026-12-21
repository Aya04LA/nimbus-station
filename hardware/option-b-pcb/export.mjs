// Builds the board and writes every output. Fails loudly on DRC / routing errors.
import fs from 'node:fs';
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
for (const [name, text] of Object.entries(layers)) fs.writeFileSync(`out/gerbers/nimbus-node-${name}.gbr`, text);
for (const is_plated of [true, false]) {
  const drill = stringifyExcellonDrill(convertSoupToExcellonDrillCommands({ circuitJson: cj, is_plated }));
  fs.writeFileSync(`out/gerbers/nimbus-node-${is_plated ? 'plated' : 'unplated'}.drl`, drill);
}

// BOM
const { convertCircuitJsonToBomRows, convertBomRowsToCsv } = await import('circuit-json-to-bom-csv');
fs.writeFileSync('out/nimbus-node-bom.csv', convertBomRowsToCsv(await convertCircuitJsonToBomRows({ circuitJson: cj })));

// KiCad PCB (opens in KiCad; EasyEDA Pro can import KiCad files)
try {
  const kicad = await import('circuit-json-to-kicad');
  const Conv = kicad.CircuitJsonToKicadPcbConverter;
  const conv = new Conv(cj); conv.runUntilFinished();
  fs.writeFileSync('out/nimbus-node.kicad_pcb', conv.getOutputString());
  const SchConv = kicad.CircuitJsonToKicadSchConverter;
  if (SchConv) { const s = new SchConv(cj); s.runUntilFinished(); fs.writeFileSync('out/nimbus-node.kicad_sch', s.getOutputString()); }
} catch (e) { console.log('kicad export skipped:', e.message); }

console.log('wrote', fs.readdirSync('out').join(', '), '| gerbers:', fs.readdirSync('out/gerbers').length, 'files');
process.exit(problems.length ? 1 : 0);
