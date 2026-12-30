import { test } from "node:test";
import assert from "node:assert/strict";
import { read } from "../stellar.mjs";
import { validateRef } from "../operator.mjs";
for (const size of [4, 8, 32])
  test("published " + size + "-row benchmark reconciles", () => {
    const b = read("evidence/benchmarks/" + size + ".json");
    validateRef(b);
    assert.equal(b.rows.length, size);
    assert.notEqual(b.workerA, b.workerB);
    assert(b.rows.every((r) => r.paid && r.amount === "10000000"));
    assert.equal(b.remaining, "0");
    assert.equal(b.refunded, "0");
    assert.equal(b.payments.length, size);
    assert.deepEqual(
      b.rejected,
      b.rows.map((_, i) => i),
    );
    assert.equal(b.funding, b.fundReceipt.hash);
    const receipts = [b.fundReceipt, ...b.payments];
    assert.equal(new Set(receipts.map((r) => r.hash)).size, size + 1);
    assert.equal(
      receipts.reduce((n, r) => n + BigInt(r.feeStroops), 0n).toString(),
      b.feeStroops,
    );
    assert(Math.abs(b.confirmationMs + b.workerBMs - b.recoveryMs) <= 1);
  });
