// Redraws the pictures of the READMEs into docs/images: node tools/images.mjs
// Needs Playwright with Chromium and ffmpeg, and `npm run build` in both hardware folders.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, "docs/images");
const browser = await chromium.launch();

async function picture(name, html, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${html}`);
  await page.screenshot({ path: join(out, name) });
  await page.close();
}

// ---------- the board as it will look: solder mask, gold pads, white print ----------
function boardSvg() {
  const cj = JSON.parse(readFileSync(join(root, "hardware/option-b-pcb/out/nimbus-node.circuit.json"), "utf8"));
  const of = (type) => cj.filter((e) => e.type === type);
  const [W, H] = [80, 56];
  const line = (points, width, colour) =>
    `<polyline points="${points.map((p) => `${p.x},${-p.y}`).join(" ")}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const circle = (x, y, d, fill) => `<circle cx="${x}" cy="${-y}" r="${d / 2}" fill="${fill}"/>`;
  const rect = (x, y, w, h, fill) => `<rect x="${x - w / 2}" y="${-y - h / 2}" width="${w}" height="${h}" fill="${fill}"/>`;
  const [GOLD, HOLE, INK] = ["#d9b45b", "#e9edf2", "#fff"];
  let s = `<rect x="${-W / 2}" y="${-H / 2}" width="${W}" height="${H}" rx="3" fill="#1d3b5c"/>`;
  for (const [layer, colour] of [["bottom", "#22456b"], ["top", "#2b5480"]]) {
    for (const t of of("pcb_trace")) {
      t.route.slice(1).forEach((b, i) => {
        const a = t.route[i];
        if (a.route_type === "wire" && b.route_type === "wire" && a.layer === layer && b.layer === layer) s += line([a, b], a.width, colour);
      });
    }
  }
  for (const v of of("pcb_via")) s += circle(v.x, v.y, v.outer_diameter, "#2b5480");
  for (const p of of("pcb_silkscreen_path")) if (p.layer === "top") s += line(p.route, p.stroke_width, INK);
  for (const p of of("pcb_smtpad")) s += rect(p.x, p.y, p.width, p.height, GOLD);
  for (const h of of("pcb_plated_hole")) {
    s += h.rect_pad_width ? rect(h.x, h.y, h.rect_pad_width, h.rect_pad_height, GOLD) : circle(h.x, h.y, h.outer_diameter, GOLD);
    s += circle(h.x, h.y, h.hole_diameter, HOLE);
  }
  for (const h of of("pcb_hole")) s += circle(h.x, h.y, h.hole_diameter, HOLE);
  for (const t of of("pcb_silkscreen_text")) {
    const { x, y } = t.anchor_position;
    s += `<text x="${x}" y="${-y}" fill="${INK}" font-family="DejaVu Sans, sans-serif" font-size="${t.font_size * 1.1}" text-anchor="middle" dominant-baseline="central">${t.text.replace("&", "&amp;")}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-42 -30 84 60"><rect x="-42" y="-30" width="84" height="60" fill="${HOLE}"/>${s}</svg>`;
}

const sled = (name) => readFileSync(join(root, `hardware/option-a-sled/out/${name}.svg`), "utf8");

// ---------- the virtual board, in motion ----------
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
async function animation() {
  const web = join(root, "firmware/sim/web");
  const server = createServer((request, response) => {
    const file = request.url === "/" ? "/index.html" : request.url;
    response.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "text/plain" });
    response.end(readFileSync(join(web, file)));
  });
  await new Promise((r) => server.listen(0, r));
  const frames = mkdtempSync(join(tmpdir(), "nimbus-"));
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, locale: "en-GB", bypassCSP: true });
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForSelector("body.ready");
  await page.addStyleTag({ content: ".actions, .bar { display: none !important } #board { max-height: 27rem } #guide { height: 5.25rem }" });
  await page.evaluate(() => document.querySelector("#tour").click());
  let n = 0;
  const seconds = [2.5, 4, 3.5, 3, 8.5]; // per step of the tour
  for (const [i, length] of seconds.entries()) {
    if (i) await page.evaluate(() => document.querySelector("#guide-next").click());
    const end = Date.now() + length * 1000;
    while (Date.now() < end) {
      const next = Date.now() + 125;
      await page.locator(".stage").screenshot({ path: join(frames, `${String(n++).padStart(4, "0")}.png`) });
      await new Promise((r) => setTimeout(r, Math.max(0, next - Date.now())));
    }
  }
  server.close();
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "8", "-i", join(frames, "%04d.png"),
    "-vf", "crop=trunc(iw/2)*2:min(ih\\,620),scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none", join(out, "virtual-board.gif")]);
  rmSync(frames, { recursive: true });
}

await Promise.all([
  picture("board.png", boardSvg(), 840, 600),
  picture("sled.png", sled("preview-with-devkit"), 760, 571),
  picture("sled-front.png", sled("preview-front"), 760, 568),
  animation(),
]);
await browser.close();
