// Runs the real firmware on the virtual board: node --test firmware/sim/board.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBoard } from "./web/board.js";

const wasm = readFileSync(new URL("./web/nimbus.wasm", import.meta.url));
const NOON = 1_798_110_000 - (1_798_110_000 % 86400) + 11 * 3600; // 12:00 at the station (UTC+1)
const FAIR = { t: 18, h: 60, p: 1015, light: 0.6, water: 0 };
const ALL = { dht: 1, bmp: 1, wifi: 1, broker: 1 };

async function start(weather = FAIR, plugs = ALL) {
  const serial = [];
  const mqtt = [];
  const board = await createBoard(wasm, { onSerial: (l) => serial.push(l), onMqtt: (m) => mqtt.push(m) });
  board.weather(weather);
  board.plugs(plugs);
  board.boot(NOON);
  board.run(2000);
  const of = (kind) => mqtt.filter((m) => m.topic === `nimbus/sim-1/${kind}`).map((m) => m.payload);
  return { board, serial, of };
}

test("boots, connects and publishes a reading that follows the contract", async () => {
  const { board, serial, of } = await start();
  assert.match(serial[0], /Nimbus Node fw \d+\.\d+\.\d+, station sim-1, mode always_on/);
  assert.deepEqual(of("status"), ["online"]);
  const r = JSON.parse(of("telemetry")[0]);
  assert.ok(Math.abs(r.t - 18) < 0.3 && Math.abs(r.h - 60) < 1 && Math.abs(r.p - 1015) < 0.2);
  assert.ok(Math.abs(r.ts - NOON) < 5 && !r.rain_wet && Math.abs(r.light - 0.6) < 0.02);
  assert.equal(board.pattern, "ok");
});

test("one reading a minute", async () => {
  const { board, of } = await start();
  board.run(10 * 60_000);
  assert.equal(of("telemetry").length, 11);
});

test("water on the plate: alert, blue light and three chirps, at once", async () => {
  const { board, of } = await start();
  board.weather({ ...FAIR, water: 1 });
  let chirps = 0;
  let blue = false;
  let before = 0;
  for (let i = 0; i < 200; i++) {
    board.run(5);
    if (board.tone && !before) chirps++;
    before = board.tone;
    blue ||= board.led[2] === 255 && board.led[0] === 0;
  }
  assert.equal(chirps, 3);
  assert.ok(blue);
  assert.equal(board.pattern, "rainNow");
  board.run(5000);
  assert.equal(JSON.parse(of("alert")[0]).type, "rain_now");
});

test("an unplugged sensor is reported, and nothing false is sent", async () => {
  const { board, of } = await start();
  board.plugs({ ...ALL, dht: 0 });
  board.run(130_000);
  assert.equal(board.pattern, "fault");
  assert.equal(of("telemetry").length, 1);
  assert.deepEqual(of("alert").map((a) => JSON.parse(a).type), ["sensor_fault"]);
});

test("without Wi-Fi the readings wait, then all arrive in order", async () => {
  const { board, of } = await start();
  board.plugs({ ...ALL, wifi: 0 });
  board.run(5 * 60_000);
  assert.equal(board.pattern, "offline");
  assert.equal(board.queued, 5);
  board.plugs(ALL);
  board.run(70_000);
  assert.equal(board.queued, 0);
  const seq = of("telemetry").map((p) => JSON.parse(p).seq);
  assert.deepEqual(seq, seq.map((_, i) => i));
  assert.ok(of("status").includes("offline"));
});

test("damp air at midday: the trained model on the chip predicts rain", async () => {
  const { board, of } = await start();
  assert.ok(Number.isNaN(board.rainP)); // needs 45 minutes of pressure first
  for (let i = 1; i <= 60; i++) {
    board.weather({ ...FAIR, h: 98, p: 1015 - i / 20 });
    board.run(60_000);
  }
  assert.ok(Math.abs(board.tendency + 9) < 1);
  assert.ok(board.rainP > 0.22);
  assert.equal(board.pattern, "rainSoon");
  const alert = JSON.parse(of("alert")[0]);
  assert.equal(alert.type, "rain_forecast");
  assert.match(alert.detail, /edge model 1\.0\.0/);
});
