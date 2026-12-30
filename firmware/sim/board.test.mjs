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

test("rain while offline: the alert goes out first after the reconnection, with its real time", async () => {
  const { board, of } = await start();
  board.plugs({ ...ALL, wifi: 0 });
  board.run(120_000);
  board.weather({ ...FAIR, water: 1 });
  board.run(1000);
  const rained = board.clock;
  board.weather(FAIR);
  board.run(180_000);
  assert.equal(of("alert").length, 0);
  board.plugs(ALL);
  board.run(20_000);
  const alerts = of("alert").map((a) => JSON.parse(a));
  assert.deepEqual(alerts.map((a) => a.type), ["rain_now"]);
  assert.ok(Math.abs(alerts[0].ts - rained) <= 1);
  board.run(120_000);
  assert.equal(of("alert").length, 1);
});

test("an alert about old rain is dropped", async () => {
  const { board, of } = await start();
  board.plugs({ ...ALL, broker: 0 });
  board.weather({ ...FAIR, water: 1 });
  board.run(1000);
  board.weather(FAIR);
  board.run(15 * 60_000);
  board.plugs(ALL);
  board.run(70_000);
  assert.equal(of("alert").length, 0);
  assert.equal(board.queued, 0);
});

test("a sensor missing since power-on is reported once online, and works when plugged in later", async () => {
  const { board, serial, of } = await start(FAIR, { ...ALL, bmp: 0, wifi: 0 });
  board.run(5 * 60_000);
  board.plugs({ ...ALL, bmp: 0 });
  board.run(120_000);
  assert.deepEqual(of("alert").map((a) => JSON.parse(a).detail), ["p"]);
  assert.equal(of("telemetry").length, 0);
  assert.ok(serial.some((l) => l.includes("BMP280 not found")));
  board.plugs(ALL);
  board.run(70_000);
  assert.ok(of("telemetry").length >= 1);
  assert.equal(board.pattern, "ok");
});

test("a sensor that comes and goes is reported once an hour, not every minute", async () => {
  const { board, of } = await start();
  for (let i = 0; i < 50; i++) {
    board.plugs({ ...ALL, dht: i % 2 });
    board.run(60_000);
  }
  assert.equal(of("alert").length, 1);
  board.plugs(ALL);
  board.run(20 * 60_000);
  board.plugs({ ...ALL, dht: 0 });
  board.run(70_000);
  assert.equal(of("alert").length, 2);
});

test("no clock: readings wait undated, then arrive with the time they were taken", async () => {
  const { board, of } = await start(FAIR, { ...ALL, ntp: 0 });
  board.run(60 * 60_000);
  assert.equal(of("telemetry").length, 0);
  assert.ok(board.queued >= 59);
  assert.ok(Number.isFinite(board.tendency)); // the pressure history works without the date
  board.plugs(ALL);
  board.run(6000);
  const ts = of("telemetry").map((p) => JSON.parse(p).ts);
  assert.ok(ts.length >= 59);
  assert.ok(Math.abs(ts[0] - (NOON + 30)) <= 2, `first reading at +${ts[0] - NOON} s`);
  assert.ok(ts.every((t, i) => i === 0 || Math.abs(t - ts[i - 1] - 60) <= 2));
  assert.ok(Number.isFinite(board.rainP) || board.run(60_000) === undefined);
  assert.ok(Number.isFinite(board.rainP));
});

test("two showers 25 minutes apart give two alerts, drizzle gives one", async () => {
  const { board, of } = await start();
  const wet = (water, ms) => (board.weather({ ...FAIR, water }), board.run(ms));
  for (let i = 0; i < 10; i++) wet(1, 5000), wet(0, 60_000);
  assert.equal(of("alert").length, 1);
  wet(0, 25 * 60_000);
  wet(1, 6000);
  assert.equal(of("alert").length, 2);
});

test("connected, but the broker confirms nothing: readings and alerts are kept until it does", async () => {
  const { board, of } = await start();
  board.acks(0);
  board.plugs({ ...ALL, dht: 0 });
  board.run(70_000);
  board.plugs(ALL);
  board.weather({ ...FAIR, water: 1 });
  board.run(120_000);
  board.plugs({ ...ALL, dht: 0 });
  board.run(60_000);
  assert.equal(board.queued, 2);
  assert.equal(of("telemetry").length, 1);
  board.acks(1);
  board.run(10_000);
  assert.equal(board.queued, 0);
  assert.equal(of("telemetry").length, 3);
  assert.deepEqual(of("alert").map((a) => JSON.parse(a).type), ["rain_now", "sensor_fault"]);
});

test("a pressure sensor unplugged while running gives a fault, not junk values", async () => {
  const { board, of } = await start();
  board.plugs({ ...ALL, bmp: 0 });
  board.run(130_000);
  assert.equal(of("telemetry").length, 1);
  assert.equal(board.pattern, "fault");
  board.plugs(ALL);
  board.run(60_000);
  assert.equal(of("telemetry").length, 2);
  assert.ok(Math.abs(JSON.parse(of("telemetry")[1]).p - 1015) < 0.2);
});
