// Loads the firmware (nimbus.wasm) and gives it a serial port, a broker and a clock. No DOM here.

export const PATTERNS = ["off", "ok", "rainSoon", "rainNow", "fault", "offline"];

// Starts the chip and returns its raw exports.
export async function load(bytes, { onSerial = () => {}, onMqtt = () => {}, onSleep = () => {} } = {}) {
  let wasm;
  let line = "";
  const text = (at, length) => new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, at, length));
  const board = {
    serial(at, length) {
      const parts = (line + text(at, length)).split("\n");
      line = parts.pop();
      for (const part of parts) if (part) onSerial(part, wasm.clock());
    },
    mqtt(topic, tl, payload, pl, retained, qos) {
      onMqtt({ topic: text(topic, tl), payload: text(payload, pl), retained: !!retained, qos, ts: wasm.clock() });
    },
    sleep: (ms, rainWakes) => onSleep(ms, !!rainWakes),
  };
  // The C library links a few system calls that the firmware never makes
  const system = new Proxy({}, { get: () => () => 0 });
  const imports = { board, wasi_snapshot_preview1: system };
  const started = await WebAssembly.instantiate(bytes, imports); // bytes, or a compiled module
  wasm = (started.instance ?? started).exports;
  wasm._initialize();
  return wasm;
}

export async function createBoard(bytes, handlers) {
  const wasm = await load(bytes, handlers);
  return {
    boot: (epochS, intervalS = 60) => wasm.boot(epochS, intervalS),
    // Runs the firmware for `ms`. Long jumps use a coarser step: its loop turns every 0.25 s instead of 5 ms.
    run: (ms) => wasm.run(ms, ms > 5000 ? 250 : 5),
    weather: (w) => wasm.weather(w.t, w.h, w.p, w.light, w.water),
    plugs: (p) => wasm.plugs(p.dht, p.bmp, p.wifi, p.broker, p.ntp ?? 1),
    acks: (on) => wasm.acks(on), // false: the broker stays connected but confirms nothing
    get led() {
      const c = wasm.led();
      return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    },
    get tone() { return wasm.tone(); },
    get clock() { return wasm.clock(); },
    get queued() { return wasm.queued(); },
    get queueSize() { return wasm.queue_size(); },
    get retryMs() { return wasm.retry_ms(); }, // until the next attempt to reach the broker
    get rainP() { return wasm.rain_p(); },
    get tendency() { return wasm.tendency(); },
    get pattern() { return PATTERNS[wasm.pattern()]; },
  };
}
