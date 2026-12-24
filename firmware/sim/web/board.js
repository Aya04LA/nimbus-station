// Loads the firmware (nimbus.wasm) and gives it a serial port, a broker and a clock. No DOM here.

export const PATTERNS = ["off", "ok", "rainSoon", "rainNow", "fault", "offline"];

export async function createBoard(bytes, { onSerial = () => {}, onMqtt = () => {} } = {}) {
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
  };
  // The C library links a few system calls that the firmware never makes
  const system = new Proxy({}, { get: () => () => 0 });
  const { instance } = await WebAssembly.instantiate(bytes, { board, wasi_snapshot_preview1: system });
  wasm = instance.exports;
  wasm._initialize();

  return {
    boot: (epochS, intervalS = 60) => wasm.boot(epochS, intervalS),
    // Runs the firmware for `ms`. Long jumps use a coarser step: its loop turns every 0.25 s instead of 5 ms.
    run: (ms) => wasm.run(ms, ms > 5000 ? 250 : 5),
    weather: (w) => wasm.weather(w.t, w.h, w.p, w.light, w.water),
    plugs: (p) => wasm.plugs(p.dht, p.bmp, p.wifi, p.broker),
    get led() {
      const c = wasm.led();
      return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    },
    get tone() { return wasm.tone(); },
    get clock() { return wasm.clock(); },
    get queued() { return wasm.queued(); },
    get rainP() { return wasm.rain_p(); },
    get tendency() { return wasm.tendency(); },
    get pattern() { return PATTERNS[wasm.pattern()]; },
  };
}
