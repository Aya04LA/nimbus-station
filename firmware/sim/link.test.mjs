// The link between the virtual board and the dashboard demo: node --test firmware/sim/link.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { createLink } from "./web/link.js";

const answer = (status, body = {}) => ({ ok: status < 400, status, json: async () => body });
const settle = () => new Promise((r) => setTimeout(r, 30));

function server(reply = () => answer(200)) {
  const got = [];
  const states = [];
  let sessions = 0;
  const fetch = async (path, { body }) => {
    if (path === "/link/start") return answer(200, { session: `s${++sessions}`, clock: 100 });
    const sent = JSON.parse(body);
    const response = reply(sent, got.length);
    if (response.ok) got.push(...sent.messages.map((m) => m[1]));
    return response;
  };
  const link = createLink({ clock: () => 100, fetch, retryMs: 5, onState: (s) => states.push(s) });
  return { link, got, states };
}

test("messages arrive once and in order", async () => {
  const { link, got } = server();
  await link.start();
  for (const m of ["a", "b", "c", "d"]) link.send("t", m);
  await settle();
  assert.deepEqual(got, ["a", "b", "c", "d"]);
});

test("a server that stops answering loses nothing", async () => {
  let down = 2;
  const { link, got, states } = server(() => {
    if (down-- > 0) throw new Error("no network");
    return answer(200);
  });
  await link.start();
  link.send("t", "a");
  link.send("t", "b");
  await settle();
  assert.deepEqual(got, ["a", "b"]);
  assert.deepEqual(states, ["linked", "lost", "linked"]);
});

test("a second board silences the first, which can start again", async () => {
  let replaced = true;
  const { link, got, states } = server(() => answer(replaced ? 409 : 200));
  await link.start();
  link.send("t", "old");
  await settle();
  link.send("t", "ignored");
  await settle();
  assert.deepEqual(got, []);
  assert.deepEqual(states, ["linked", "replaced"]);
  replaced = false;
  await link.start();
  link.send("t", "new");
  await settle();
  assert.deepEqual(got, ["new"]);
});
