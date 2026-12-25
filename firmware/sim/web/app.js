import { createBoard } from "./board.js";
import { createLink } from "./link.js";

const texts = {
  fr: {
    title: "carte virtuelle", simulated: "Simulation", other: "EN", soundOn: "Son activé", soundOff: "Son coupé",
    intro: "Le vrai programme de la station, celui de l'ESP32, tourne ici sur une carte virtuelle. Seuls les capteurs, le Wi-Fi et le serveur sont simulés.",
    introLinked: "Le vrai programme de la station tourne ici sur une carte virtuelle. Ses messages vont au vrai backend et s'affichent sur le dashboard.",
    links: { linked: "Relié au dashboard", lost: "Dashboard injoignable, nouvel essai", replaced: "Une autre carte a pris le relais : redémarre pour reprendre" },
    clock: "Horloge de la station", next: (s) => `prochaine mesure dans ${s} s`,
    ldr: "Lumière (LDR)", plate: "Capteur de pluie", led: "LED RGB", buzzer: "Buzzer",
    pour: "Verser de l'eau", storm: "Faire arriver la pluie (1 h)", minute: "Avancer d'une minute", reset: "Redémarrer",
    weather: "La météo autour des capteurs", weatherNote: "La station mesure une fois par minute. Le capteur de pluie, lui, réagit tout de suite.",
    t: "Température", h: "Humidité", p: "Pression", light: "Lumière", water: "Eau",
    plugs: "Pannes", dht: "DHT22", bmp: "BMP280", wifi: "Wi-Fi", broker: "Serveur MQTT",
    queued: "Mesures en attente", tendency: "Tendance sur 3 h", rainP: "Risque de pluie (modèle)", wait: "45 min de mesures requises",
    mqtt: "Messages envoyés au serveur (MQTT)", serial: "Moniteur série",
    footer: "Matériel et firmware : Aya Laajoul. Modèle de pluie : Kaoutar. Câblage simplifié ; le mode batterie n'est pas simulé.",
    states: { off: "Démarrage", ok: "Tout va bien", rainSoon: "Pluie prévue par le modèle", rainNow: "Il pleut !", fault: "Un capteur ne répond plus", offline: "Hors ligne : les mesures sont gardées" },
    dry: "sec", wet: "mouillé", noData: "débranché", failed: "La simulation n'a pas pu démarrer.",
  },
  en: {
    title: "virtual board", simulated: "Simulation", other: "FR", soundOn: "Sound on", soundOff: "Sound off",
    intro: "The station's real ESP32 program runs here on a virtual board. Only the sensors, the Wi-Fi and the server are simulated.",
    introLinked: "The station's real program runs here on a virtual board. Its messages go to the real backend and show up on the dashboard.",
    links: { linked: "Linked to the dashboard", lost: "Dashboard unreachable, retrying", replaced: "Another board has taken over: restart to resume" },
    clock: "Station clock", next: (s) => `next reading in ${s} s`,
    ldr: "Light (LDR)", plate: "Rain sensor", led: "RGB LED", buzzer: "Buzzer",
    pour: "Pour water", storm: "Bring the rain in (1 h)", minute: "Skip one minute", reset: "Restart",
    weather: "The weather around the sensors", weatherNote: "The station measures once a minute. The rain sensor reacts at once.",
    t: "Temperature", h: "Humidity", p: "Pressure", light: "Light", water: "Water",
    plugs: "Failures", dht: "DHT22", bmp: "BMP280", wifi: "Wi-Fi", broker: "MQTT server",
    queued: "Readings waiting", tendency: "3 h trend", rainP: "Chance of rain (model)", wait: "needs 45 min of readings",
    mqtt: "Messages sent to the server (MQTT)", serial: "Serial monitor",
    footer: "Hardware and firmware: Aya Laajoul. Rain model: Kaoutar. Wiring is simplified; battery mode is not simulated.",
    states: { off: "Starting", ok: "All good", rainSoon: "The model predicts rain", rainNow: "It's raining!", fault: "A sensor stopped answering", offline: "Offline: readings are kept" },
    dry: "dry", wet: "wet", noData: "unplugged", failed: "The simulation could not start.",
  },
};
const SLIDERS = {
  t: [-5, 45, 0.5, "°C"], h: [10, 100, 1, "%"], p: [980, 1040, 0.5, "hPa"], light: [0, 100, 1, "%"], water: [0, 100, 1, "%"],
};
const FAIR = { t: 18, h: 60, p: 1015, light: 60, water: 0 };
const DRYING_S = 15;
const LOG_LINES = 80;
const STORM_MINUTE_MS = 100; // one hour in six seconds
const $ = (id) => document.getElementById(id);
const steady = matchMedia("(prefers-reduced-motion: reduce)");

let lang = navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en";
let t = texts[lang];
let board;
let bytes;
let weather = { ...FAIR };
let plugs = { dht: true, bmp: true, wifi: true, broker: true };
let stormMinutes = 0;
let stormStart = null;
let stormTime = 0;
let lastReadingAt = 0;
let sound = true;
let running = false;

// Opened by the laptop demo of nimbus-insights: the messages go to its server
const channel = "BroadcastChannel" in window ? new BroadcastChannel("nimbus") : null;
let linkState = "";
const link = new URLSearchParams(location.search).has("link")
  ? createLink({
      clock: () => board.clock,
      onState: (s) => { linkState = s; },
      onStored: () => channel?.postMessage("new"), // the dashboard needn't wait for its next refresh
      fetch: (...a) => window.fetch(...a),
    })
  : null;

// ---------------------------------------------------------------- buzzer
let audio = null;
function buzz(hz, delayMs = 0) {
  if (!audio && hz && sound && navigator.userActivation?.hasBeenActive !== false) {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "square";
    gain.gain.value = 0;
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    audio = { context, oscillator, gain };
  }
  if (!audio) return;
  const at = audio.context.currentTime + 0.02 + delayMs / 1000;
  if (hz) audio.oscillator.frequency.setValueAtTime(hz, at);
  audio.gain.gain.setTargetAtTime(hz && sound ? 0.04 : 0, at, 0.004);
}

// ---------------------------------------------------------------- firmware
function addLine(id, build) {
  const list = $(id);
  const following = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  const item = document.createElement("li");
  build(item);
  list.append(item);
  while (list.children.length > LOG_LINES) list.firstChild.remove();
  if (following) list.scrollTop = list.scrollHeight;
}
const clockText = (s) => new Date(s * 1000).toLocaleTimeString("fr-FR"); // local time, as on the dashboard

async function restart() {
  running = false;
  $("reset").disabled = true;
  const begin = await link?.start();
  $("mqtt").replaceChildren();
  $("serial").replaceChildren();
  weather = { ...FAIR, ...startWeather(begin) };
  stormMinutes = 0;
  board = await createBoard(bytes, {
    onSerial: (line, at) => {
      if (line.startsWith("[measure]")) lastReadingAt = at;
      addLine("serial", (li) => li.append(`${clockText(at)}  ${line}`));
    },
    onMqtt: (m) => {
      link?.send(m.topic, m.payload);
      addLine("mqtt", (li) => {
        const topic = document.createElement("b");
        topic.textContent = `${clockText(m.ts)}  ${m.topic}`;
        li.append(topic, m.payload);
      });
    },
  });
  applyInputs();
  // Always 11:00 UTC, so that the demo doesn't depend on the time of day
  const midnight = Math.floor(Date.now() / 86_400_000) * 86_400;
  board.boot(begin?.clock ?? midnight + 11 * 3600);
  running = true;
  if (link) channel?.postMessage("new"); // the server has just forgotten the previous board
  $("reset").disabled = false;
  render();
}

// Carries on from the last reading of the history, so that the curves have no step
function startWeather(begin) {
  if (!begin) return {};
  const { t, h, p, light } = begin.weather;
  return { t, h, p, light: light * 100 };
}

function fail(error) {
  console.error(error);
  text("error", t.failed);
  $("error").hidden = false;
  $("reset").disabled = false;
}

function applyInputs() {
  board.weather({ ...weather, light: weather.light / 100, water: weather.water / 100 });
  board.plugs(plugs);
}

function pour() {
  weather.water = 100;
  applyInputs();
}

// One minute of the hour that brings the rain: the air gets damp and the pressure falls
function stormStep() {
  const done = 1 - --stormMinutes / 60;
  weather.h = stormStart.h + (98 - stormStart.h) * done;
  weather.p = stormStart.p - 3 * done;
  weather.light = stormStart.light + (20 - stormStart.light) * done;
  applyInputs();
  board.run(60_000);
}

// Steps shorter than a chirp, so that none is missed when the screen is slow
let tone = 0;
let heard = false;
function runLive(ms) {
  heard = tone > 0;
  for (let done = 0; done < ms; done += 10) {
    board.run(Math.min(10, ms - done));
    if (board.tone !== tone) {
      tone = board.tone;
      buzz(tone, done);
    }
    heard ||= tone > 0;
  }
}

let previous = performance.now();
function frame(now) {
  const ms = Math.min(1000, now - previous); // a hidden tab pauses the board
  previous = now;
  if (!running) return requestAnimationFrame(frame);
  if (weather.water > 0 && !$("s-water").matches(":active")) {
    weather.water = Math.max(0, weather.water - (ms / 1000 / DRYING_S) * 100);
  }
  if (stormMinutes > 0) {
    stormTime += ms;
    for (; stormTime >= STORM_MINUTE_MS && stormMinutes > 0; stormTime -= STORM_MINUTE_MS) stormStep();
  } else {
    applyInputs();
    runLive(ms);
  }
  render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- page
const number = (v, digits) => v.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
const text = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };

function drawLed() {
  let [r, g, b] = board.led;
  const pattern = board.pattern;
  if (steady.matches) {
    [r, g, b] = { ok: [0, 120, 30], rainSoon: [0, 60, 255], rainNow: [0, 80, 255], fault: [255, 110, 0], offline: [255, 0, 0] }[pattern] ?? [0, 0, 0];
  }
  const peak = Math.max(r, g, b);
  const strength = Math.sqrt(peak / 255); // the eye sees a dim LED as brighter than its duty cycle
  const colour = peak ? `rgb(${(r / peak) * 255} ${(g / peak) * 255} ${(b / peak) * 255})` : "transparent";
  $("halo").style.fill = colour;
  $("halo").style.opacity = strength * 0.6;
  $("bulb").style.fill = peak ? `color-mix(in srgb, ${colour} ${Math.round(strength * 100)}%, #dfe5ec)` : "#dfe5ec";
}

function render() {
  text("state", t.states[board.pattern]);
  text("link", linkState ? t.links[linkState] : "");
  $("link").dataset.state = linkState;
  text("clock", clockText(board.clock));
  text("next", t.next(Math.max(0, Math.ceil(60 - (board.clock - lastReadingAt)))));
  drawLed();
  $("waves").style.visibility = heard ? "visible" : "hidden";

  text("v-dht", plugs.dht ? `${number(weather.t, 1)} °C · ${number(weather.h, 0)} %` : t.noData);
  text("v-bmp", plugs.bmp ? `${number(weather.p, 1)} hPa` : t.noData);
  text("v-ldr", `${number(weather.light, 0)} %`);
  text("v-plate", weather.water > 30 ? t.wet : t.dry);
  $("part-dht").classList.toggle("unplugged", !plugs.dht);
  $("part-bmp").classList.toggle("unplugged", !plugs.bmp);
  $("sunlight").style.opacity = weather.light / 130;
  $("drops").style.opacity = Math.min(1, weather.water / 45);

  for (const [key, [, , step, unit]] of Object.entries(SLIDERS)) {
    const slider = $(`s-${key}`);
    if (Number(slider.value) !== weather[key]) slider.value = weather[key];
    text(`o-${key}`, `${number(weather[key], step < 1 ? 1 : 0)} ${unit}`);
  }
  text("queued", String(board.queued));
  const known = Number.isFinite(board.rainP);
  text("tendency", Number.isFinite(board.tendency) ? `${number(board.tendency, 1)} hPa` : "–");
  text("rain-p", known ? `${number(board.rainP * 100, 0)} %` : t.wait);
  $("storm").disabled = $("minute").disabled = stormMinutes > 0;
}

function translate() {
  t = texts[lang];
  document.documentElement.lang = lang;
  document.title = `Nimbus: ${t.title}`;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
  if (link) text("intro", t.introLinked);
  $("lang").textContent = t.other;
  $("lang").setAttribute("aria-label", lang === "fr" ? "English" : "Français");
  $("sound").textContent = sound ? t.soundOn : t.soundOff;
  $("sound").setAttribute("aria-pressed", String(sound));
  $("plate").setAttribute("aria-label", t.pour);
}

function buildControls() {
  for (const [key, [min, max, step]] of Object.entries(SLIDERS)) {
    const label = document.createElement("label");
    const name = document.createElement("span");
    name.dataset.t = key;
    const slider = Object.assign(document.createElement("input"), { type: "range", id: `s-${key}`, min, max, step });
    slider.addEventListener("input", () => {
      stormMinutes = 0;
      weather[key] = Number(slider.value);
    });
    label.append(name, slider, Object.assign(document.createElement("output"), { id: `o-${key}` }));
    $("sliders").append(label);
  }
  for (const key of Object.keys(plugs)) {
    const label = document.createElement("label");
    const name = document.createElement("span");
    name.dataset.t = key;
    const box = Object.assign(document.createElement("input"), { type: "checkbox", id: `p-${key}`, checked: true });
    box.setAttribute("role", "switch");
    box.addEventListener("change", () => {
      plugs[key] = box.checked;
      applyInputs();
      render();
    });
    label.append(name, box);
    $("switches").append(label);
  }
  const NS = "http://www.w3.org/2000/svg";
  const drops = [[690, 60, 9], [735, 85, 13], [790, 65, 10], [705, 120, 12], [765, 128, 9], [805, 108, 13], [750, 52, 7], [680, 92, 7]];
  for (const [cx, cy, r] of drops) {
    const drop = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ cx, cy, r, class: "drop" })) drop.setAttribute(k, v);
    $("drops").append(drop);
  }
}

$("plate").addEventListener("pointerdown", pour);
$("plate").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  pour();
});
$("pour").addEventListener("click", pour);
$("storm").addEventListener("click", () => {
  stormStart = { ...weather };
  stormMinutes = 60;
  stormTime = 0;
  render();
});
$("minute").addEventListener("click", () => {
  applyInputs();
  board.run(60_000);
  render();
});
$("reset").addEventListener("click", () => {
  for (const key of Object.keys(plugs)) $(`p-${key}`).checked = plugs[key] = true;
  $("error").hidden = true;
  restart().catch(fail);
});
$("lang").addEventListener("click", () => {
  lang = lang === "fr" ? "en" : "fr";
  translate();
});
$("sound").addEventListener("click", () => {
  sound = !sound;
  translate();
});

buildControls();
translate();
try {
  const response = await fetch("nimbus.wasm");
  if (!response.ok) throw new Error(`nimbus.wasm: ${response.status}`);
  bytes = await response.arrayBuffer();
  await restart();
  requestAnimationFrame(frame);
  if (link) setInterval(() => running && link.beat(), 1000);
} catch (error) {
  fail(error);
}
