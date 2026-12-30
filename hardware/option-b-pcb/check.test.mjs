// The checker must see a mistake: node --test check.test.mjs (needs out/, so after npm run build)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { check } from './check.mjs';

const load = () => JSON.parse(fs.readFileSync(new URL('./out/nimbus-node.circuit.json', import.meta.url)));
const spoil = (change) => {
  const cj = load();
  change((type) => cj.filter((e) => e.type === type), cj);
  return check(cj).problems.join('\n');
};

test('the board passes', () => assert.deepEqual(check(load()).problems, []));
test('a small via', () => assert.match(spoil((of) => { of('pcb_via')[0].hole_diameter = 0.2; }), /via 0.2/));
test('small text', () => assert.match(spoil((of) => { of('pcb_silkscreen_text')[0].font_size = 0.5; }), /only 0.5 mm tall/));
test('a missing trace', () => assert.match(spoil((of, cj) => cj.splice(cj.indexOf(of('pcb_trace')[5]), 1)), /split into 2 parts/));
test('two nets too close', () => assert.match(spoil((of) => {
  const [a, b] = of('pcb_smtpad');
  Object.assign(b, { x: a.x + a.width + 0.1, y: a.y, layer: a.layer, width: a.width, height: a.height });
}), /pad and pad of different nets are 0\.100 mm apart/));
