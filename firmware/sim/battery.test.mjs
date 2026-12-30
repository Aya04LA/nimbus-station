// Battery mode of the real firmware, one instance per wake: node --test firmware/sim/battery.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createBatteryStation } from "./battery.mjs";

const wasm = readFileSync(new URL("./web/nimbus.wasm", import.meta.url));
const START = 1_798_110_000;
const HOUR = 3600;
const types = (s) => s.of("alert").map((a) => a.type);

test("an hour asleep and awake: a reading every 5 minutes, in battery mode", async () => {
  const s = await createBatteryStation(wasm, START);
  await s.until(START + HOUR);
  const sent = s.of("telemetry");
  assert.ok(sent.length >= 12 && sent.length <= 13, `${sent.length} readings`);
  assert.ok(sent.every((r, i) => r.mode === "battery" && r.seq === i && Math.abs(r.vbat - 4) < 0.05));
  assert.equal(types(s).length, 0);
});

test("a 2 s splash while asleep raises the alert, although it is gone before the Wi-Fi is up", async () => {
  const s = await createBatteryStation(wasm, START);
  s.rain = { from: START + 400, every: 1e9, wet: 2 };
  await s.until(START + 1200);
  assert.deepEqual(types(s), ["rain_now"]);
  assert.ok(Math.abs(s.of("alert")[0].ts - (START + 400)) <= 2);
});

test("a single drop that is gone before the chip has started still raises the alert", async () => {
  const s = await createBatteryStation(wasm, START);
  s.rain = { from: START + 400, every: 1e9, wet: 0.2 };
  await s.until(START + 1200);
  assert.deepEqual(types(s), ["rain_now"]);
});

test("drizzle that flickers the plate doesn't keep the chip awake", async () => {
  for (const every of [7, 11, 20]) {
    const s = await createBatteryStation(wasm, START);
    s.rain = { from: START + 400, every, wet: 1 };
    await s.until(START + 400 + HOUR);
    assert.ok(s.wakes <= 22, `${s.wakes} wakes with a drop every ${every} s`);
    assert.ok(types(s).length >= 1);
  }
});

test("steady rain: one alert, and no wake loop", async () => {
  const s = await createBatteryStation(wasm, START);
  s.rain = { from: START + 400, every: 1e9, wet: 3000 };
  await s.until(START + HOUR);
  assert.deepEqual(types(s), ["rain_now"]);
  assert.ok(s.wakes <= 15, `${s.wakes} wakes`);
});

test("offline: readings survive sleep, the oldest go when the queue is full, the order is kept", async () => {
  const s = await createBatteryStation(wasm, START);
  await s.wake();
  s.plugs.wifi = 0;
  for (let i = 0; i < 80; i++) await s.wake();
  s.plugs.wifi = 1;
  const before = s.of("telemetry").length;
  await s.wake();
  const seq = s.of("telemetry").slice(before).map((r) => r.seq);
  assert.equal(seq.length, 64);
  assert.ok(seq.every((n, i) => i === 0 || n === seq[i - 1] + 1));
  assert.equal(seq.at(-1), 81);
});

test("no clock for an hour: readings and rain get their real time across sleeps", async () => {
  const s = await createBatteryStation(wasm, START);
  s.plugs.ntp = 0;
  s.rain = { from: START + 3000, every: 1e9, wet: 2 };
  await s.until(START + 3100);
  assert.equal(s.of("telemetry").length, 0);
  s.plugs.ntp = 1;
  await s.wake();
  const sent = s.of("telemetry");
  assert.ok(sent.length >= 10);
  assert.ok(sent[0].ts - START >= 0 && sent[0].ts - START < 30, `first at +${sent[0].ts - START} s`);
  assert.ok(Math.abs(s.of("alert")[0].ts - (START + 3000)) <= 3);
});

test("a missing sensor is reported once across sleeps", async () => {
  const s = await createBatteryStation(wasm, START);
  s.plugs.dht = 0;
  await s.until(START + 2 * HOUR);
  assert.deepEqual(s.of("alert").map((a) => a.detail), ["t,h"]);
});

test("an hour of history is enough for the rain model, also in battery mode", async () => {
  const s = await createBatteryStation(wasm, START);
  s.weather.h = 99;
  s.now = START - (START % 86400) + 12 * HOUR;
  await s.until(s.now + 1.2 * HOUR);
  assert.deepEqual(types(s), ["rain_forecast"]);
});

test("a nearly empty battery: no Wi-Fi, one look an hour, and it recovers", async () => {
  const s = await createBatteryStation(wasm, START);
  s.volts = 3.1;
  await s.until(START + 5 * HOUR);
  assert.equal(s.mqtt.length, 0);
  assert.equal(s.wakes, 5);
  s.volts = 3.9;
  await s.wake();
  assert.equal(s.of("telemetry").length, 1);
});
