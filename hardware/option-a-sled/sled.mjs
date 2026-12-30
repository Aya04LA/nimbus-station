// Nimbus Node, option A: 3D-printed ESP32 DevKit sled.
// Run: npm run build   -> out/nimbus-sled.stl (+ preview SVGs, not in git)
// Every dimension is in millimetres and lives in P below. MEASURE YOUR BOARD with calipers first:
// clone DevKits vary by +/-1 mm. The outline and the 4 mounting holes are shared with
// the option B PCB, so both drop onto the same standoffs in the electronics box.
import Module from 'manifold-3d/manifold.js';
import opentype from 'opentype.js';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { renderSvg } from './render.mjs';

export const P = {
  // shared outline (same as PCB option B)
  boardW: 80, boardH: 56, cornerR: 3, baseT: 2.4,
  holeD: 3.4, holeX: 36, holeY: 24,
  // ESP32 DevKit V1 (DOIT, 30 pin). Change for a 38-pin DevKitC (~55 x 28)
  dkL: 51.5, dkW: 28.5, dkT: 1.6, dkCenterY: 6, clearance: 0.4,
  headClearR: 3.3,    // notch radius so M3 screw heads clear the cradles; DevKit centre at y=6 keeps it clear too
  usbEndToFirstPin: 4.8, pinSpan: 35.56,
  raise: 22,          // room under the DevKit for pins + Dupont housings
  lip: 3,             // cradle wall height above the DevKit underside
  // wire comb on the front edge
  combT: 2.6, combH: 12, combHalfW: 33, slotW: 3.4, slotDepth: 9,
  slots: [
    { x: -30, label: 'DHT' }, { x: -18, label: 'BMP' }, { x: -6, label: 'RAIN' },
    { x: 6, label: 'LDR' }, { x: 18, label: 'RGB' }, { x: 30, label: 'BUZ' },
  ],
  labelY: -19.5, labelSize: 3.4, engrave: 0.6,
  // logo panel
  logoText: 'NIMBUS', logoSize: 4.8, logoX: 27, logoY: -0.5, emboss: 0.8,
  font: new URL('./font/DejaVuSans-Bold-capitals.ttf', import.meta.url), // capitals and digits only; static (non-variable) font: no overlapping contours
};

const wasm = await Module();
wasm.setup();
const { Manifold, CrossSection } = wasm;

const box = (x0, x1, y0, y1, z0, z1) =>
  Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);

const roundedRect = (w, h, r) =>
  CrossSection.square([w - 2 * r, h - 2 * r], true).offset(r, 'Round', 2, 48);

// ---- text -> CrossSection (handles holes in letters like A, B, R) ----
const signedArea = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
};
function textSection(text, size, fontPath) {
  const file = fs.readFileSync(fontPath);
  const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  const path = font.getPath(text, 0, 0, size * 1.37); // ~cap height = size
  const contours = [];
  let cur = [], last = [0, 0];
  const push = (x, y) => { cur.push([x, -y]); last = [x, y]; };
  for (const c of path.commands) {
    if (c.type === 'M') { if (cur.length > 2) contours.push(cur); cur = []; push(c.x, c.y); }
    else if (c.type === 'L') push(c.x, c.y);
    else if (c.type === 'Q') {
      const [x0, y0] = last;
      for (let t = 1; t <= 6; t++) {
        const s = t / 6, u = 1 - s;
        push(u * u * x0 + 2 * u * s * c.x1 + s * s * c.x, u * u * y0 + 2 * u * s * c.y1 + s * s * c.y);
      }
    } else if (c.type === 'C') {
      const [x0, y0] = last;
      for (let t = 1; t <= 8; t++) {
        const s = t / 8, u = 1 - s;
        push(u * u * u * x0 + 3 * u * u * s * c.x1 + 3 * u * s * s * c.x2 + s * s * s * c.x,
             u * u * u * y0 + 3 * u * u * s * c.y1 + 3 * u * s * s * c.y2 + s * s * s * c.y);
      }
    } else if (c.type === 'Z') { if (cur.length > 2) contours.push(cur); cur = []; }
  }
  if (cur.length > 2) contours.push(cur);
  // TrueType convention (y-up after the flip above): outer contours are clockwise, holes
  // counter-clockwise. Orient every contour CCW for the Positive fill rule, then
  // union the solids and subtract the holes.
  let solid = null, holes = null;
  for (const poly of contours) {
    const a = signedArea(poly);
    const cs = new CrossSection([a > 0 ? poly : [...poly].reverse()]);
    if (a < 0) solid = solid ? solid.add(cs) : cs;
    else holes = holes ? holes.add(cs) : cs;
  }
  let out = holes ? solid.subtract(holes) : solid;
  const b = out.bounds();
  return out.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2]); // centred
}

const cloud = () => CrossSection.union([
  CrossSection.circle(3.2, 48).translate([-3.2, -0.6]),
  CrossSection.circle(4.4, 48).translate([0.6, 1.0]),
  CrossSection.circle(3.0, 48).translate([4.4, -0.8]),
  CrossSection.square([12.0, 3.4], true).translate([0.6, -2.1]),
]);

// ---- build ----
export function buildSled(p = P) {
  const zTop = p.baseT;
  let sled = roundedRect(p.boardW, p.boardH, p.cornerR).extrude(p.baseT);

  // DevKit placement: USB end flush with the left edge (cable plugs in from outside the box)
  const dkX0 = -p.boardW / 2, dkX1 = dkX0 + p.dkL;
  const dkY0 = p.dkCenterY - p.dkW / 2, dkY1 = p.dkCenterY + p.dkW / 2;
  const firstPinX = dkX0 + p.usbEndToFirstPin, lastPinX = firstPinX + p.pinSpan;
  const zDk = zTop + p.raise;
  const wallY0 = dkY0 - 2.2, wallY1 = dkY1 + 2.2;
  const c = p.clearance;
  const pocket = box(dkX0 - 1, dkX1 + c, dkY0 - c, dkY1 + c, zDk, zDk + 10);

  // end cradles: the only pin-free parts of the DevKit underside
  const usbBlock = box(dkX0, firstPinX - 1.27 - 0.6, wallY0, wallY1, zTop - 0.01, zDk + p.lip);
  const antBlock = box(lastPinX + 1.27 + 1.2, dkX1 + c + 1.8, wallY0, wallY1, zTop - 0.01, zDk + p.lip);
  // zip-tie slot through the antenna cradle (4 x 2 mm), runs along Y
  const antMid = (lastPinX + 1.27 + 1.2 + dkX1 + c + 1.8) / 2;
  const tie = box(antMid - 2, antMid + 2, wallY0 - 1, wallY1 + 1, zDk - 6, zDk - 4);
  // notch the cradles around the mounting holes so an M3 screw head (5.5 mm) seats flat
  let heads = null;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const c2 = Manifold.cylinder(40, p.headClearR, p.headClearR, 48).translate([sx * p.holeX, sy * p.holeY, zTop]);
    heads = heads ? heads.add(c2) : c2;
  }
  sled = sled.add(usbBlock.add(antBlock).subtract(pocket).subtract(tie).subtract(heads));

  // wire comb
  const combY0 = -p.boardH / 2, combY1 = combY0 + p.combT;
  let comb = box(-p.combHalfW, p.combHalfW, combY0, combY1, zTop - 0.01, zTop + p.combH);
  for (const s of p.slots) {
    comb = comb.subtract(box(s.x - p.slotW / 2, s.x + p.slotW / 2, combY0 - 1, combY1 + 1,
      zTop + p.combH - p.slotDepth, zTop + p.combH + 1));
    // flared entry so wires drop in easily
    comb = comb.subtract(box(s.x - p.slotW / 2 - 0.8, s.x + p.slotW / 2 + 0.8, combY0 - 1, combY1 + 1,
      zTop + p.combH - 1.2, zTop + p.combH + 1));
  }
  sled = sled.add(comb);

  // engraved port labels
  for (const s of p.slots) {
    const t = textSection(s.label, p.labelSize, p.font).translate([s.x, p.labelY]);
    sled = sled.subtract(t.extrude(p.engrave + 1).translate([0, 0, zTop - p.engrave]));
  }

  // embossed logo: cloud + vertical NIMBUS
  const logo = textSection(p.logoText, p.logoSize, p.font).rotate(90).translate([p.logoX, p.logoY]);
  // guard: the logo must clear the port labels (below) and the cloud (above)
  const lb = logo.bounds();
  if (lb.min[1] < p.labelY + p.labelSize / 2 + 1 || lb.max[1] > 20.5 - 5.5)
    throw new Error(`logo spans y ${lb.min[1].toFixed(1)}..${lb.max[1].toFixed(1)}, collides with labels or cloud`);
  sled = sled.add(logo.extrude(p.emboss + 0.01).translate([0, 0, zTop - 0.01]));
  sled = sled.add(cloud().translate([p.logoX - 0.5, 20.5]).extrude(p.emboss + 0.01).translate([0, 0, zTop - 0.01]));

  // mounting holes (through everything)
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    sled = sled.subtract(Manifold.cylinder(40, p.holeD / 2, p.holeD / 2, 40)
      .translate([sx * p.holeX, sy * p.holeY, -5]));
  }
  return { sled, dk: { dkX0, dkX1, dkY0, dkY1, zDk, firstPinX, lastPinX } };
}

// DevKit stand-in, only for the preview render (not printed)
function devkitGhost(p, dk) {
  let m = box(dk.dkX0, dk.dkX1, dk.dkY0, dk.dkY1, dk.zDk, dk.zDk + p.dkT);
  m = m.add(box(dk.dkX1 - 18, dk.dkX1 - 2, dk.dkY0 + 4, dk.dkY1 - 4, dk.zDk + p.dkT, dk.zDk + p.dkT + 3.2)); // RF can
  m = m.add(box(dk.dkX0 - 1, dk.dkX0 + 5, p.dkCenterY - 4, p.dkCenterY + 4, dk.zDk + p.dkT, dk.zDk + p.dkT + 3)); // USB
  for (const y of [p.dkCenterY - 12.7, p.dkCenterY + 12.7]) {
    m = m.add(box(dk.firstPinX - 1.27, dk.lastPinX + 1.27, y - 1.27, y + 1.27, dk.zDk - 2.5, dk.zDk));
    for (let i = 0; i < 15; i++) {
      const x = dk.firstPinX + i * 2.54;
      m = m.add(box(x - 0.32, x + 0.32, y - 0.32, y + 0.32, dk.zDk - 8.5, dk.zDk - 2.5));
    }
  }
  return m;
}

export function toStl(manifold, name) {
  const mesh = manifold.getMesh();
  const { vertProperties: v, triVerts: t, numProp: n } = mesh;
  const tris = t.length / 3;
  const buf = Buffer.alloc(84 + tris * 50);
  buf.write(name.slice(0, 79), 0);
  buf.writeUInt32LE(tris, 80);
  let o = 84;
  for (let i = 0; i < tris; i++) {
    const a = t[3 * i] * n, b = t[3 * i + 1] * n, c = t[3 * i + 2] * n;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    for (const f of [nx / l, ny / l, nz / l]) { buf.writeFloatLE(f, o); o += 4; }
    for (const idx of [a, b, c]) for (let k = 0; k < 3; k++) { buf.writeFloatLE(v[idx + k], o); o += 4; }
    o += 2;
  }
  return buf;
}

// What a slicer needs: one closed solid (every edge shared by two triangles, in opposite directions)
function checkStl(stl) {
  const edges = new Map();
  const corner = (i, k) => stl.subarray(84 + i * 50 + 12 + k * 12, 84 + i * 50 + 24 + k * 12).toString('hex');
  for (let i = 0; i < stl.readUInt32LE(80); i++) {
    const c = [0, 1, 2].map((k) => corner(i, k));
    for (const [a, b] of [[c[0], c[1]], [c[1], c[2]], [c[2], c[0]]]) {
      if (edges.get(b + a)) edges.set(b + a, edges.get(b + a) - 1);
      else edges.set(a + b, (edges.get(a + b) ?? 0) + 1);
    }
  }
  const open = [...edges.values()].filter(Boolean).length;
  if (open) throw new Error(`the STL is not closed: ${open} open edges`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.mkdirSync('out', { recursive: true });
  const { sled, dk } = buildSled();
  if (sled.status() !== 'NoError') throw new Error('mesh error: ' + sled.status());
  const stl = toStl(sled, 'nimbus-sled');
  checkStl(stl);
  fs.writeFileSync('out/nimbus-sled.stl', stl);
  const b = sled.boundingBox();
  const ghost = devkitGhost(P, dk);
  fs.writeFileSync('out/preview-sled.svg', renderSvg([{ m: sled, color: [235, 238, 242] }], { az: -35, el: 32 }));
  fs.writeFileSync('out/preview-with-devkit.svg', renderSvg([
    { m: sled, color: [235, 238, 242] }, { m: ghost, color: [40, 44, 52] }], { az: -35, el: 32 }));
  fs.writeFileSync('out/preview-front.svg', renderSvg([{ m: sled, color: [235, 238, 242] }], { az: 0, el: 62 }));
  fs.writeFileSync('out/preview-back.svg', renderSvg([{ m: sled, color: [235, 238, 242] }], { az: 145, el: 38 }));
  console.log('nimbus-sled.stl  volume %s cm3  bbox %s x %s x %s mm  genus %d',
    (sled.volume() / 1000).toFixed(1),
    (b.max[0] - b.min[0]).toFixed(1), (b.max[1] - b.min[1]).toFixed(1), (b.max[2] - b.min[2]).toFixed(1),
    sled.genus());
}
