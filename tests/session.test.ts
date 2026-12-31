import { test } from "node:test";
import assert from "node:assert/strict";
import { CallSession } from "../src/session.ts";
import type { Participant } from "../src/voice.ts";
import { elapsedCall } from "../src/ui.ts";

const person = (id: string, speaking = false): Participant => ({
  id,
  name: id,
  avatarUrl: null,
  speaking,
  muted: false,
  deafened: false,
  camera: null,
  streaming: null,
  activity: null,
});
const ids = (people: Participant[] | null) => people?.map((value) => value.id);

test("observed join order stays stable through speech and reordered snapshots, and rejoin moves to the end", () => {
  const session = new CallSession();
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "one",
        [person("a"), person("b"), person("c")],
        100,
      ).participants,
    ),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "one",
        [person("a"), person("b", true), person("c")],
        200,
      ).participants,
    ),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "one",
        [person("c", true), person("b", true), person("a")],
        300,
      ).participants,
    ),
    ["a", "b", "c"],
  );
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "one",
        [person("a"), person("b", true), person("c")],
        400,
      ).participants,
    ),
    ["a", "b", "c"],
  );
  session.update("reconnecting", "one", null, 450);
  session.update("connected", "one", [person("b"), person("c")], 500);
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "one",
        [person("a"), person("b"), person("c")],
        600,
      ).participants,
    ),
    ["b", "c", "a"],
  );
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "one",
        [person("d", true), person("a"), person("c"), person("b")],
        650,
      ).participants,
    ),
    ["b", "c", "a", "d"],
  );
  assert.deepEqual(
    ids(
      session.update(
        "connected",
        "two",
        [person("c"), person("b"), person("a")],
        700,
      ).participants,
    ),
    ["c", "b", "a"],
  );
});

test("observed timer survives reconnects and late identity but resets on call and account boundaries", () => {
  const session = new CallSession();
  assert.equal(
    session.update("connecting", null, null, 50).connectedSince,
    null,
  );
  assert.equal(
    session.update("connected", null, null, 100).connectedSince,
    100,
  );
  assert.equal(session.update("connected", "one", [], 200).connectedSince, 100);
  assert.equal(
    session.update("reconnecting", "one", null, 300).connectedSince,
    100,
  );
  assert.equal(session.update("connected", "one", [], 400).connectedSince, 100);
  assert.equal(session.update("connected", "two", [], 500).connectedSince, 500);
  assert.equal(
    session.update("disconnected", null, [], 600).connectedSince,
    null,
  );
  assert.equal(session.update("connected", "two", [], 700).connectedSince, 700);
  session.clear();
  assert.equal(session.update("connected", "two", [], 800).connectedSince, 800);
  assert.equal(elapsedCall(1000, 1000 + (2 * 60 + 3) * 60_000), "02:03");
  assert.equal(elapsedCall(1000, 0), "00:00");
});
