// Tiny dependency-free renderer: orthographic projection, painter's sort, flat Lambert shading -> SVG.
// Good enough for README previews and fit checks; open the STL in Tinkercad for the real 3D view.
export function renderSvg(parts, { az = -35, el = 30, size = 760, bg = '#f5f5f7', maxEdge = 3 } = {}) {
  const A = (az * Math.PI) / 180, E = (el * Math.PI) / 180;
  const cosA = Math.cos(A), sinA = Math.sin(A), cosE = Math.cos(E), sinE = Math.sin(E);
  // view: rotate about Z by az, then tilt by elevation
  const view = (x, y, z) => {
    const x1 = x * cosA - y * sinA, y1 = x * sinA + y * cosA;
    return [x1, y1 * sinE + z * cosE, -y1 * cosE + z * sinE]; // screen x, screen y(up), depth(toward viewer)
  };
  const light = (() => { const l = [-0.35, 0.55, 0.75]; const n = Math.hypot(...l); return l.map((c) => c / n); })();
  const tris = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const { m, color } of parts) {
    const { vertProperties: v, triVerts: t, numProp: n } = m.getMesh();
    // split long triangles so the painter's sort works on small pieces
    const small = [];
    const split = (a, b, c, d = 0) => {
      const L = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const e = [L(a, b), L(b, c), L(c, a)], mx = Math.max(...e);
      if (mx < maxEdge || d > 10) { small.push([a, b, c]); return; }
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      if (mx === e[0]) { const m2 = mid(a, b); split(a, m2, c, d + 1); split(m2, b, c, d + 1); }
      else if (mx === e[1]) { const m2 = mid(b, c); split(a, b, m2, d + 1); split(a, m2, c, d + 1); }
      else { const m2 = mid(c, a); split(a, b, m2, d + 1); split(m2, b, c, d + 1); }
    };
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((k) => [v[k * n], v[k * n + 1], v[k * n + 2]]);
      split(a, b, c);
    }
    for (const tri of small) {
      const p = tri.map((q) => view(q[0], q[1], q[2]));
      const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
      const wx = p[2][0] - p[0][0], wy = p[2][1] - p[0][1], wz = p[2][2] - p[0][2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (nz <= 0) continue; // back-face cull
      const shade = 0.42 + 0.58 * Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
      const depth = (p[0][2] + p[1][2] + p[2][2]) / 3;
      tris.push({ p, depth, c: color.map((ch) => Math.round(Math.min(255, ch * shade))) });
      for (const q of p) { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]); }
    }
  }
  tris.sort((a, b) => a.depth - b.depth);
  const pad = 40, s = (size - 2 * pad) / Math.max(maxX - minX, maxY - minY);
  const w = Math.round((maxX - minX) * s + 2 * pad), h = Math.round((maxY - minY) * s + 2 * pad);
  const X = (x) => ((x - minX) * s + pad).toFixed(1), Y = (y) => ((maxY - y) * s + pad).toFixed(1);
  const polys = tris.map(({ p, c }) => {
    const fill = `rgb(${c.join(',')})`;
    return `<polygon points="${p.map((q) => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="${fill}" stroke="${fill}" stroke-width="0.6" stroke-linejoin="round"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${bg}"/>${polys.join('')}</svg>`;
}
