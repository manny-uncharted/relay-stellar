import test from "node:test";
import assert from "node:assert/strict";
import { report, fund } from "../stellar.mjs";
test("every settlement order yields the expected outstanding amount", () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    amount: BigInt(2 ** i),
  }));
  for (let paid = 0; paid < 256; paid++) {
    const remaining = BigInt(255 - paid);
    const b = { rows, paid, remaining, refunded: 0n, deadline: 5 };
    assert.equal(report(b).remaining, String(remaining));
    assert.equal(
      report({ ...b, refunded: remaining, remaining: 0n }).remaining,
      "0",
    );
    assert.throws(() => report({ ...b, remaining: remaining + 1n }));
  }
});
test("bit 31", () =>
  assert(
    report({
      rows: Array(32).fill({ amount: 1n }),
      paid: 2 ** 31,
      remaining: 31n,
      refunded: 0n,
      deadline: 5,
    }).rows[31].paid,
  ));
test("reject malformed amounts before signing", async () => {
  for (const amounts of [[], [-1], [0], [1.5], [101], Array(9).fill(1), ["1"]])
    await assert.rejects(fund(amounts));
});

import { parsePayroll } from "../payroll.mjs";
import { Keypair } from "@stellar/stellar-sdk";
test("CSV preserves stroops and rejects ambiguous amounts or repeated addresses", () => {
  const a = Keypair.random().publicKey();
  const csv = "recipient,xlm\n" + a + ",";
  assert.equal(parsePayroll(csv + "10.0000001")[0].amount, 100000001n);
  for (const input of ["0", "-1", "0.00000001", "1e4", "1,2", "1\n" + a + ",1"])
    assert.throws(() => parsePayroll(csv + input));
});
