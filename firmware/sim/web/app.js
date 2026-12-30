import { createBoard } from "./board.js";
import { createLink } from "./link.js";

const texts = {
  fr: {
    title: "carte virtuelle", simulated: "Simulation", other: "EN", soundOn: "Son activé", soundOff: "Son coupé",
    intro: "Le vrai programme de la station, celui de l'ESP32, tourne ici sur une carte virtuelle. Seuls les capteurs, le Wi-Fi et le serveur sont simulés.",
    introLinked: "Le vrai programme de la station tourne ici sur une carte virtuelle. Ses messages vont au vrai backend et s'affichent sur le dashboard.",
    links: { linked: "Relié au dashboard", lost: "Dashboard injoignable, nouvel essai", replaced: "Une autre carte a pris le relais : redémarre pour reprendre" },
    clock: "Horloge de la station", next: (s) => `prochaine mesure dans ${s} s`, retry: (s) => `nouvel essai dans ${s} s`,
    ldr: "Lumière (LDR)", plate: "Capteur de pluie", led: "LED RGB", buzzer: "Buzzer",
    pour: "Verser de l'eau", storm: "Faire arriver la pluie (1 h)", minute: "Avancer d'une minute", reset: "Redémarrer",
    weather: "La météo autour des capteurs", weatherNote: "La station mesure une fois par minute. Le capteur de pluie, lui, réagit tout de suite.",
    t: "Température", h: "Humidité", p: "Pression", light: "Lumière", water: "Eau",
    plugs: "Branchements (coupe pour provoquer une panne)", plugsNote: "La station voit un capteur débranché à sa prochaine mesure.", measure: "Mesurer maintenant", dht: "DHT22", bmp: "BMP280", wifi: "Wi-Fi", broker: "Serveur MQTT",
    queued: "Mesures en attente", full: (n) => `${n} (plein : les plus anciennes sont perdues)`, tendency: "Tendance (par 3 h)", rainP: "Risque de pluie (modèle)", wait: "45 min de mesures requises",
    mqtt: "Messages envoyés au serveur (MQTT)", serial: "Moniteur série",
    footer: "Matériel et firmware : Aya Laajoul. Modèle de pluie : Kaoutar. Câblage simplifié ; le mode batterie n'est pas simulé.",
    steps: [
      "La station lit ses capteurs une fois par minute. La LED verte qui respire veut dire que tout va bien.",
      "De l'eau tombe sur le capteur de pluie. La station le voit aussitôt : LED bleue, trois bips, et une alerte part vers le serveur.",
      "Le Wi-Fi est coupé et cinq minutes passent. La LED clignote en rouge ; les mesures attendent dans la puce.",
      "Le Wi-Fi revient. Les mesures gardées partent, la plus ancienne d'abord : rien n'est perdu.",
      "Une heure passe en six secondes : l'air devient humide et la pression baisse. Le modèle prévoit la pluie, calculé sur la puce, puis elle arrive.",
      "À toi : débranche un capteur, change la météo, et lis les messages plus bas.",
    ],
    states: { off: "Démarrage", ok: "Tout va bien", rainSoon: "Pluie prévue par le modèle", rainNow: "Il pleut !", fault: "Un capteur ne répond plus", offline: "Hors ligne : les mesures sont gardées" },
    dry: "sec", wet: "mouillé", noData: "débranché", failed: "La simulation n'a pas pu démarrer. Recharge la page pour réessayer.", code: "Code et matériel sur GitHub",
    tour: "Visite guidée", stop: "Arrêter", nextStep: "Suivant", end: "Terminer",
  },
  en: {
    title: "virtual board", simulated: "Simulation", other: "FR", soundOn: "Sound on", soundOff: "Sound off",
    intro: "The station's real ESP32 program runs here on a virtual board. Only the sensors, the Wi-Fi and the server are simulated.",
    introLinked: "The station's real program runs here on a virtual board. Its messages go to the real backend and show up on the dashboard.",
    links: { linked: "Linked to the dashboard", lost: "Dashboard unreachable, retrying", replaced: "Another board has taken over: restart to resume" },
    clock: "Station clock", next: (s) => `next reading in ${s} s`, retry: (s) => `next try in ${s} s`,
    ldr: "Light (LDR)", plate: "Rain sensor", led: "RGB LED", buzzer: "Buzzer",
    pour: "Pour water", storm: "Bring the rain in (1 h)", minute: "Skip one minute", reset: "Restart",
    weather: "The weather around the sensors", weatherNote: "The station measures once a minute. The rain sensor reacts at once.",
    t: "Temperature", h: "Humidity", p: "Pressure", light: "Light", water: "Water",
    plugs: "Connections (switch off to break)", plugsNote: "The station notices a missing sensor at its next reading.", measure: "Measure now", dht: "DHT22", bmp: "BMP280", wifi: "Wi-Fi", broker: "MQTT server",
    queued: "Readings waiting", full: (n) => `${n} (full: the oldest are being dropped)`, tendency: "Trend (per 3 h)", rainP: "Chance of rain (model)", wait: "needs 45 min of readings",
    mqtt: "Messages sent to the server (MQTT)", serial: "Serial monitor",
    footer: "Hardware and firmware: Aya Laajoul. Rain model: Kaoutar. Wiring is simplified; battery mode is not simulated.",
    steps: [
      "The station reads its sensors once a minute. The green light that breathes means all is well.",
      "Water falls on the rain sensor. The station sees it at once: blue light, three beeps, and an alert to the server.",
      "The Wi-Fi is cut and five minutes go by. The light blinks red and the readings wait on the chip.",
      "The Wi-Fi is back. The waiting readings leave, oldest first: nothing is lost.",
      "An hour goes by in six seconds: the air gets damp and the pressure falls. The model on the chip predicts rain, then it comes.",
      "Your turn: unplug a sensor, change the weather, and read the messages below.",
    ],
    states: { off: "Starting", ok: "All good", rainSoon: "The model predicts rain", rainNow: "It's raining!", fault: "A sensor stopped answering", offline: "Offline: readings are kept" },
    dry: "dry", wet: "wet", noData: "unplugged", failed: "The simulation could not start. Reload the page to try again.", code: "Code and hardware on GitHub",
    tour: "Guided tour", stop: "Stop", nextStep: "Next", end: "Finish",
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

// The choices of the previous visit. Storage can be blocked: the page works without it.
function remember(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(`nimbus-${key}`);
    localStorage.setItem(`nimbus-${key}`, value);
  } catch { /* not remembered */ }
  return null;
}

let lang = remember("lang") ?? (navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en");
if (!(lang in texts)) lang = "en";
let t = texts[lang];
let board;
let bytes;
let weather = { ...FAIR };
let plugs = { dht: true, bmp: true, wifi: true, broker: true };
let stormMinutes = 0;
let stormStart = null;
let stormTime = 0;
let lastReadingAt = 0;
let sound = remember("sound") !== "off";
let wateredAt = -Infinity;
let step = -1; // of the guided tour, -1 = not started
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
  document.body.classList.add("failed");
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
  if (stormMinutes < 3) weather.water = 100; // and here it is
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
  // The plate dries, except while someone sets the slider (with the keyboard too)
  if (weather.water > 0 && stormMinutes === 0 && !$("s-water").matches(":active") && now - wateredAt > 4000) {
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
const number = (v, digits) =>
  v.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false, signDisplay: "negative" });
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
  text("state-mini", t.states[board.pattern]);
  text("link", linkState ? t.links[linkState] : "");
  $("link").dataset.state = linkState;
  text("clock", clockText(board.clock));
  const retry = Math.ceil(board.retryMs / 1000);
  text("next", retry ? t.retry(retry) : t.next(Math.max(0, Math.ceil(60 - (board.clock - lastReadingAt)))));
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
  text("queued", board.queued < board.queueSize ? String(board.queued) : t.full(board.queued));
  const known = Number.isFinite(board.rainP);
  text("tendency", Number.isFinite(board.tendency) ? `${number(board.tendency, 1)} hPa` : "–");
  text("rain-p", known ? `${number(board.rainP * 100, 0)} %` : t.wait);
  for (const id of ["storm", "minute", "measure", "guide-next"]) $(id).disabled = stormMinutes > 0;
}

// ---------------------------------------------------------------- guided tour
function plug(key, on) {
  $(`p-${key}`).checked = plugs[key] = on;
  applyInputs();
}
function skipMinute() {
  applyInputs();
  board.run(60_000);
}
function storm() {
  stormStart = { ...weather };
  stormMinutes = 60;
  stormTime = 0;
}
const STEPS = [
  () => {},
  pour,
  () => { weather.water = 0; plug("wifi", false); for (let i = 0; i < 5; i++) skipMinute(); },
  () => { plug("wifi", true); skipMinute(); },
  storm,
  () => {},
];
function showStep() {
  $("guide").hidden = step < 0;
  $("tour").hidden = step >= 0;
  if (step < 0) return;
  text("guide-text", `${step + 1}/${STEPS.length}  ${t.steps[step]}`);
  text("guide-next", step === STEPS.length - 1 ? t.end : t.nextStep);
}
async function startTour() {
  for (const key of Object.keys(plugs)) $(`p-${key}`).checked = plugs[key] = true;
  await restart();
  step = 0;
  showStep();
  $("guide-next").focus({ preventScroll: true });
}
function endTour() {
  if (step === 2) plug("wifi", true); // don't leave the visitor with a broken board
  step = -1;
  showStep();
  $("tour").focus({ preventScroll: true });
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
  showStep();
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
      if (key === "water") wateredAt = performance.now();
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
  storm();
  render();
});
for (const id of ["minute", "measure"]) {
  $(id).addEventListener("click", () => {
    skipMinute();
    render();
  });
}
$("tour").addEventListener("click", () => startTour().catch(fail));
$("guide-stop").addEventListener("click", endTour);
$("guide-next").addEventListener("click", () => {
  if (++step === STEPS.length) return endTour();
  STEPS[step]();
  showStep();
  render();
});
$("reset").addEventListener("click", () => {
  for (const key of Object.keys(plugs)) $(`p-${key}`).checked = plugs[key] = true;
  $("error").hidden = true;
  step = -1;
  showStep();
  restart().catch(fail);
});
$("lang").addEventListener("click", () => {
  lang = lang === "fr" ? "en" : "fr";
  remember("lang", lang);
  translate();
});
$("sound").addEventListener("click", () => {
  sound = !sound;
  remember("sound", sound ? "on" : "off");
  translate();
});

buildControls();
translate();
try {
  const response = await fetch("nimbus.wasm");
  if (!response.ok) throw new Error(`nimbus.wasm: ${response.status}`);
  bytes = await response.arrayBuffer();
  await restart();
  document.body.classList.add("ready");
  // On a phone the board scrolls out of sight while you use the switches: keep its state in the bar
  new IntersectionObserver(([e]) => { $("state-mini").hidden = e.isIntersecting; }).observe($("state"));
  requestAnimationFrame(frame);
  if (link) setInterval(() => running && link.beat(), 1000);
} catch (error) {
  fail(error);
}
