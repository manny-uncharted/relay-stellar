import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "../stellar.mjs";
import { checkPlan, validateRef } from "../operator.mjs";
import { reconcile } from "../sdp.mjs";
import { readFileSync } from "node:fs";

test("published SDP IDs, reviewed plan, settlement and reconciliation agree", () => {
  const get = (name) => read("evidence/sdp/" + name + ".json");
  const plan = get("plan");
  checkPlan(plan, plan.checksum);
  const snapshot = get("settled");
  assert.deepEqual(validateRef(snapshot), validateRef(plan));
  assert.deepEqual(validateRef(snapshot), validateRef(get("funding")));
  assert.deepEqual(plan.sdp.payments, get("ids").payments.toSorted());
  assert.equal(plan.sdp.disbursement, get("ids").disbursement);
  assert.equal(plan.total, "37500000");
  assert.deepEqual(reconcile(plan, snapshot), get("report"));
  const events = readFileSync("evidence/sdp/events.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const confirmed = events.filter((e) => e.message === "Confirmed");
  assert.deepEqual(
    confirmed.map((e) => e.index),
    [0, 1],
  );
  assert.equal(new Set(confirmed.map((e) => e.hash)).size, 2);
  assert(snapshot.rows.every((r) => r.paid));
});

test("published Varial funding matches the one-row settlement", () => {
  const record = read("evidence/varial.json");
  validateRef(record);
  assert.equal(record.rows.length, 1);
  assert.equal(record.rows[0].amount, "10000000");
  assert.equal(record.rows[0].paid, true);
  assert.equal(record.remaining, "0");
  const successful = record.events.filter((e) =>
    e.message.endsWith("· success"),
  );
  assert.equal(successful.length, 2);
  assert.equal(successful[0].hash, record.funding);
  assert.notEqual(successful[1].hash, record.funding);
});
