// Battery mode for the tests. The chip starts from scratch at every wake: only its RTC memory and its
// clock survive the sleep. Each wake is a new instance of nimbus.wasm that gets both back.
import { load } from "./web/board.js";

const ASLEEP = Symbol("asleep");
const FAIR = { t: 18, h: 60, p: 1015, light: 0.6 };
const ALL = { dht: 1, bmp: 1, wifi: 1, broker: 1, ntp: 1 };

export async function createBatteryStation(bytes, epoch) {
  let rtc = null;
  let clockSet = false;
  let byRain = false;
  const compiled = await WebAssembly.compile(bytes);
  const station = {
    now: epoch,
    plugs: { ...ALL },
    weather: { ...FAIR },
    volts: 4,
    rain: { from: 0, every: 1, wet: 0 }, // wet for `wet` seconds, every `every` seconds, from `from`
    wakes: 0,
    serial: [],
    mqtt: [],
    of: (kind) => station.mqtt.filter((m) => m.topic === `nimbus/sim-1/${kind}`).map((m) => JSON.parse(m.payload)),

    async wake() {
      let sleepS;
      let rainWakes;
      const wasm = await load(compiled, {
        onSerial: (l) => station.serial.push(l),
        onMqtt: (m) => station.mqtt.push(m),
        onSleep: (ms, rain) => {
          [sleepS, rainWakes] = [ms / 1000, rain];
          throw ASLEEP;
        },
      });
      const memory = () => new Uint8Array(wasm.memory.buffer, wasm.rtc_at(), wasm.rtc_size());
      if (rtc) memory().set(rtc);
      const { plugs: p, weather: w, rain } = station;
      wasm.plugs(p.dht, p.bmp, p.wifi, p.broker, p.ntp);
      wasm.weather(w.t, w.h, w.p, w.light, 0);
      wasm.showers(rain.from, rain.every, rain.wet);
      wasm.charge(station.volts);
      try {
        wasm.wake(station.now, station.now - epoch, clockSet, rtc !== null, byRain);
      } catch (error) {
        if (error !== ASLEEP) throw error;
      }
      rtc = memory().slice();
      clockSet = !!wasm.clock_set();
      station.now = wasm.clock();
      station.wakes++;

      const end = station.now + sleepS;
      byRain = false;
      for (let t = station.now; rainWakes && t < end; t += 0.1) {
        const since = t - rain.from;
        if (rain.wet && since >= 0 && since % rain.every < rain.wet) {
          station.now = t + 0.3; // the chip needs a moment to start
          byRain = true;
          return;
        }
      }
      station.now = end;
    },
    async until(time) {
      while (station.now < time) await station.wake();
    },
  };
  return station;
}
