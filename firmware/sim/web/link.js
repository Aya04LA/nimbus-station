// Sends what the board publishes to the laptop demo of nimbus-insights (`python -m nimbus.demo --board`),
// in place of the MQTT broker. No DOM here: tested in ../link.test.mjs.

const BATCH = 500;
const RETRY_MS = 1000;

// onState receives "linked", "lost" (retrying) or "replaced" (another board has started: give up)
export function createLink({ clock, onState = () => {}, onStored = () => {}, fetch = globalThis.fetch, retryMs = RETRY_MS }) {
  let session = null;
  let queue = [];
  let sending = false;
  let state = "";

  const set = (next) => {
    if (next !== state) onState((state = next));
  };
  const post = (path, body) =>
    fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  // One request at a time, so that messages arrive in order. A failed batch is sent again.
  async function flush() {
    if (sending || !session) return;
    sending = true;
    const mine = session;
    const batch = queue.slice(0, BATCH);
    let ok = false;
    try {
      const response = await post("/link", { session: mine, clock: clock(), messages: batch });
      if (session === mine) {
        ok = response.ok;
        if (ok) {
          queue.splice(0, batch.length);
          set("linked");
          if (batch.length) onStored();
        } else if (response.status === 409) {
          session = null;
          queue = [];
          set("replaced");
        } else {
          set("lost");
        }
      }
    } catch {
      if (session === mine) set("lost");
    }
    sending = false;
    if (session && queue.length) {
      if (ok || session !== mine) flush();
      else setTimeout(flush, retryMs);
    }
  }

  return {
    // Announces a fresh board. Returns the time and weather it must start with.
    async start() {
      session = null;
      queue = [];
      const response = await post("/link/start", {});
      if (!response.ok) throw new Error(`/link/start: ${response.status}`);
      const begin = await response.json();
      session = begin.session;
      set("linked");
      return begin;
    },
    send(topic, payload) {
      if (!session) return;
      queue.push([topic, payload]);
      flush();
    },
    beat: flush, // tells the server the board's time, even when there is nothing to send
  };
}
