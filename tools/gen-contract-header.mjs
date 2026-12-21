// Generates firmware/include/nimbus_contract.h from contract/nimbus-contract.json.
//   node tools/gen-contract-header.mjs          -> write the header
//   node tools/gen-contract-header.mjs --check  -> exit 1 if the committed header is stale (used in CI)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contract = JSON.parse(fs.readFileSync(path.join(root, 'contract/nimbus-contract.json'), 'utf8'));
const out = path.join(root, 'firmware/include/nimbus_contract.h');

const id = (s) => s.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
const num = (v) => (Number.isInteger(v) ? `${v}` : `${v}f`);
const lines = [
  '// GENERATED from contract/nimbus-contract.json. Do not edit by hand.',
  '// Regenerate with: node tools/gen-contract-header.mjs',
  '#pragma once',
  '',
  `#define NIMBUS_CONTRACT_VERSION "${contract.version}"`,
  '',
  '// Topic formats: snprintf(buf, sizeof buf, NIMBUS_TOPIC_TELEMETRY, stationId)',
];
for (const [name, t] of Object.entries(contract.topics)) {
  lines.push(`#define NIMBUS_TOPIC_${id(name)} "${t.topic.replace('{station}', '%s')}"`);
  lines.push(`#define NIMBUS_QOS_${id(name)} ${t.qos}`);
  lines.push(`#define NIMBUS_RETAIN_${id(name)} ${t.retain ? 'true' : 'false'}`);
}
for (const [payload, fields] of Object.entries(contract.payloads)) {
  lines.push('', `// ${payload} payload: valid ranges (firmware drops readings outside them)`);
  for (const [field, spec] of Object.entries(fields)) {
    if (field.startsWith('_')) continue;
    const base = `NIMBUS_${id(payload)}_${id(field)}`;
    if (spec.min !== undefined) lines.push(`#define ${base}_MIN ${num(spec.min)}`);
    if (spec.max !== undefined) lines.push(`#define ${base}_MAX ${num(spec.max)}`);
  }
}
const text = lines.join('\n') + '\n';

if (process.argv.includes('--check')) {
  const current = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').replace(/\r\n/g, '\n') : '';
  if (current !== text) {
    console.error('nimbus_contract.h is out of date: run node tools/gen-contract-header.mjs');
    process.exit(1);
  }
  console.log(`nimbus_contract.h matches contract ${contract.version}`);
} else {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, text);
  console.log(`wrote ${path.relative(root, out)} (contract ${contract.version})`);
}
