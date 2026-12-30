import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Address, Keypair, Operation } from "@stellar/stellar-sdk";
import {
  key,
  prepare,
  send,
  inspect,
  fundRows,
  read,
  save,
  server,
  retryRead,
} from "../stellar.mjs";
import { doctor, validateRef, compareRows } from "../operator.mjs";
const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
const sizes = process.argv.slice(2).map(Number);
if (!sizes.length) sizes.push(4, 8, 32);
assert(
  sizes.length <= 5 &&
    sizes.every((n) => Number.isInteger(n) && n >= 2 && n <= 32),
);
mkdirSync(".private", { recursive: true, mode: 0o700 });
const dir = mkdtempSync(".private/bench-");
console.log("Saving public reports under", dir);
process.chdir(dir);
await doctor();
const owner = key("owner"),
  a = key("A"),
  b = key("B");
const dest = Array.from({ length: Math.max(...sizes) }, () =>
  Keypair.random().publicKey(),
);
const faucet = await fetch(
  "https://friendbot.stellar.org/?addr=" + owner.publicKey(),
  { signal: AbortSignal.timeout(60000) },
);
assert(faucet.ok, "Friendbot " + faucet.status);
const setup = await send(
  await prepare(
    owner,
    [a.publicKey(), b.publicKey(), ...dest].map((destination) =>
      Operation.createAccount({ destination, startingBalance: "5" }),
    ),
  ),
);
const ms = (since) => Math.round(performance.now() - since);
async function receipt(hash) {
  for (let i = 0; i < 45; i++) {
    const r = await retryRead(() => server.getTransaction(hash));
    if (r.status === "SUCCESS")
      return {
        hash,
        ledger: r.ledger,
        feeStroops: r.resultXdr.feeCharged.toString(),
      };
    assert.notEqual(r.status, "FAILED");
    await sleep(900);
  }
  throw Error("Unconfirmed " + hash);
}
function worker(mode, path, events) {
  return new Promise((ok, fail) => {
    const child = fork(cli, [mode, path], {
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    child.on("message", (e) => {
      events.push({ mode, ...e });
      console.log(mode, e.message, e.index ?? "", e.error ?? "");
      if (mode === "A" && e.message === "Submitted") child.kill("SIGKILL");
    });
    child.on("error", fail);
    child.on("exit", (code, signal) =>
      (mode === "A" ? signal === "SIGKILL" : code === 0)
        ? ok()
        : fail(Error("Worker failed: " + mode)),
    );
  });
}
for (const [index, n] of sizes.entries()) {
  const ref = validateRef({
    owner: owner.publicKey(),
    id: randomBytes(32).toString("hex"),
  });
  const rows = dest
    .slice(0, n)
    .map((recipient) => ({
      recipient: new Address(recipient),
      amount: 10000000n,
    }));
  const path = "batch-" + index + ".json",
    events = [];
  const started = new Date().toISOString();
  const begin = performance.now();
  await fundRows(owner, ref, rows, path);
  const fundingMs = ms(begin);
  const { funding } = read(path);
  const fundReceipt = await receipt(funding);
  console.log("Funded", n, ref.id);
  await worker("A", path, events);
  const killed = performance.now();
  assert.equal(events.at(-1).message, "Submitted");
  const first = await receipt(events.at(-1).hash);
  const confirmationMs = ms(killed);
  const resume = performance.now();
  await worker("B", path, events);
  const end = await inspect(ref);
  const workerBMs = ms(resume),
    recoveryMs = ms(killed);
  compareRows(
    rows.map((r) => ({
      recipient: r.recipient.toString(),
      amount: String(r.amount),
    })),
    end.rows,
  );
  assert.equal(end.remaining, "0");
  assert.equal(end.refunded, "0");
  assert(end.rows.every((r) => r.paid));
  const confirmed = events.filter(
    (e) => e.mode === "B" && e.message === "Confirmed",
  );
  assert.deepEqual(
    confirmed.map((e) => e.index),
    Array.from({ length: n - 1 }, (_, i) => i + 1),
  );
  await worker("replay", path, events);
  const rejected = events
    .filter((e) => e.message === "Replay rejected")
    .map((e) => e.index);
  assert.deepEqual(
    rejected,
    Array.from({ length: n }, (_, i) => i),
  );
  const payments = [first];
  for (const e of confirmed) payments.push(await receipt(e.hash));
  const feeStroops = [fundReceipt, ...payments]
    .reduce((s, r) => s + BigInt(r.feeStroops), 0n)
    .toString();
  const report = {
    ...ref,
    ...end,
    funding,
    started,
    setup: setup.hash,
    workerA: a.publicKey(),
    workerB: b.publicKey(),
    fundingMs,
    confirmationMs,
    workerBMs,
    recoveryMs,
    rejected,
    feeStroops,
    fundReceipt,
    payments,
  };
  save("result-" + index + ".json", report);
  console.log("PASS", { n, recoveryMs, feeStroops, replays: rejected.length });
}
