// Checks the finished board against what a low-cost fab makes, and that every net is connected.
// Independent of the autorouter: it only looks at the copper. It doesn't replace KiCad's DRC or the fab's own check.
export const RULES = { viaHole: 0.3, viaPad: 0.6, ring: 0.15, trace: 0.2, clearance: 0.15, holeToHole: 0.25, edge: 0.3, text: 1 };

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const toSegment = (p, a, b) => {
  const l = dist(a, b) ** 2;
  const t = l && Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l));
  return dist(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
};
const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const between = (a, b, c, d) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
    ? 0
    : Math.min(toSegment(a, c, d), toSegment(b, c, d), toSegment(c, a, b), toSegment(d, a, b));

// A shape is a set of segments with a radius. A rectangle is its outline: nothing is small enough to hide inside.
const rectangle = (x, y, w, h) => {
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (i * w) / 2, y + (j * h) / 2]);
  return { r: 0, segments: [...c.map((p, i) => [p, c[(i + 1) % 4]]), [c[0], c[2]]] };
};
const circle = (x, y, d) => ({ r: d / 2, segments: [[[x, y], [x, y]]] });
const gap = (a, b) => {
  let best = Infinity;
  for (const s of a.segments) for (const t of b.segments) best = Math.min(best, between(...s, ...t));
  return best - a.r - b.r;
};

export function check(cj) {
  const of = (type) => cj.filter((e) => e.type === type);
  const problems = [];
  const sourcePort = Object.fromEntries(of('source_port').map((p) => [p.source_port_id, p]));
  const pcbPort = Object.fromEntries(of('pcb_port').map((p) => [p.pcb_port_id, p]));
  const sourceTrace = Object.fromEntries(of('source_trace').map((t) => [t.source_trace_id, t]));
  const net = (port) => sourcePort[pcbPort[port].source_port_id].subcircuit_connectivity_map_key ?? `unconnected ${port}`;

  const copper = []; // { layer, net, name, shape, pad }
  const holes = []; // [x, y, diameter]
  const add = (layers, item) => layers.forEach((layer) => copper.push({ layer, ...item }));
  const both = ['top', 'bottom'];

  for (const h of of('pcb_plated_hole')) {
    const [w, l] = h.rect_pad_width ? [h.rect_pad_width, h.rect_pad_height] : [h.outer_diameter, h.outer_diameter];
    if (!(w > 0 && h.hole_diameter > 0)) throw new Error(`check.mjs does not know this pad shape: ${h.shape}`);
    if ((Math.min(w, l) - h.hole_diameter) / 2 < RULES.ring - 1e-6) problems.push(`thin copper ring around a pad at ${h.x}, ${h.y}`);
    add(both, { net: net(h.pcb_port_id), name: 'pad', pad: h.pcb_port_id, shape: h.rect_pad_width ? rectangle(h.x, h.y, w, l) : circle(h.x, h.y, w) });
    holes.push([h.x, h.y, h.hole_diameter]);
  }
  for (const p of of('pcb_smtpad')) {
    if (p.shape !== 'rect') throw new Error(`check.mjs does not know this pad shape: ${p.shape}`);
    add([p.layer], { net: net(p.pcb_port_id), name: 'pad', pad: p.pcb_port_id, shape: rectangle(p.x, p.y, p.width, p.height) });
  }
  const traceNet = {};
  for (const t of of('pcb_trace')) {
    const end = t.route.map((r) => r.start_pcb_port_id ?? r.end_pcb_port_id).find(Boolean);
    const key = sourceTrace[t.source_trace_id]?.subcircuit_connectivity_map_key ?? (end ? net(end) : t.connection_name);
    traceNet[t.pcb_trace_id] = key;
    t.route.slice(1).forEach((b, i) => {
      const a = t.route[i];
      if (a.route_type !== 'wire' || b.route_type !== 'wire' || a.layer !== b.layer) return;
      if (a.width < RULES.trace - 1e-6) problems.push(`trace only ${a.width} mm wide at ${a.x}, ${a.y}`);
      add([a.layer], { net: key, name: 'trace', shape: { r: a.width / 2, segments: [[[a.x, a.y], [b.x, b.y]]] } });
    });
  }
  for (const v of of('pcb_via')) {
    if (v.hole_diameter < RULES.viaHole - 1e-6 || v.outer_diameter < RULES.viaPad - 1e-6)
      problems.push(`via ${v.hole_diameter}/${v.outer_diameter} mm at ${v.x}, ${v.y}`);
    add(both, { net: traceNet[v.pcb_trace_id] ?? v.subcircuit_connectivity_map_key, name: 'via', at: `${v.x},${v.y}`, shape: circle(v.x, v.y, v.outer_diameter) });
    holes.push([v.x, v.y, v.hole_diameter]);
  }

  // Distance between copper of different nets, and which copper touches
  const parent = copper.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const through = {};
  copper.forEach((c, i) => {
    const key = c.pad ?? c.at;
    if (key) (through[key] ??= []).push(i);
  });
  for (const same of Object.values(through)) for (const i of same) parent[find(i)] = find(same[0]);
  let closest = Infinity;
  for (let i = 0; i < copper.length; i++) {
    for (let j = i + 1; j < copper.length; j++) {
      const [a, b] = [copper[i], copper[j]];
      if (a.layer !== b.layer) continue;
      const d = gap(a.shape, b.shape);
      if (a.net === b.net) {
        if (d <= 0) parent[find(i)] = find(j);
        continue;
      }
      closest = Math.min(closest, d);
      if (d < RULES.clearance - 1e-6) problems.push(`${a.name} and ${b.name} of different nets are ${d.toFixed(3)} mm apart (${a.layer}, near ${a.shape.segments[0][0].map((n) => n.toFixed(1))})`);
    }
  }
  const islands = {};
  copper.forEach((c, i) => { if (c.pad) (islands[c.net] ??= new Set()).add(find(i)); });
  for (const [key, set] of Object.entries(islands)) if (set.size > 1) problems.push(`net ${key} is split into ${set.size} parts`);

  const board = of('pcb_board')[0];
  for (const c of copper) for (const p of c.shape.segments.flat()) {
    const d = Math.min(board.width / 2 - Math.abs(p[0]), board.height / 2 - Math.abs(p[1])) - c.shape.r;
    if (d < RULES.edge) problems.push(`${c.name} ${d.toFixed(2)} mm from the board edge`);
  }
  for (const h of of('pcb_hole')) holes.push([h.x, h.y, h.hole_diameter]);
  holes.forEach((a, i) => holes.slice(i + 1).forEach((b) => {
    const d = dist(a, b) - a[2] / 2 - b[2] / 2;
    if (d < RULES.holeToHole) problems.push(`two holes ${d.toFixed(2)} mm apart at ${a[0]}, ${a[1]}`);
  }));
  for (const t of of('pcb_silkscreen_text')) if (t.font_size < RULES.text) problems.push(`text "${t.text}" is only ${t.font_size} mm tall`);
  return { problems, closest, copper: copper.length, nets: Object.keys(islands).length };
}
