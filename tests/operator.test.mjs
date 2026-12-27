import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import {
  checkPlan,
  planFor,
  doctor,
  validateRef,
  compareRows,
} from "../operator.mjs";
const addr = () => Keypair.random().publicKey();
const ref = { owner: addr(), id: "a".repeat(64) };
const rows = [
  { recipient: addr(), amount: "1" },
  { recipient: addr(), amount: "10000001" },
];
test("a plan binds identity, row order, amounts and deployment", () => {
  const plan = planFor(ref, rows);
  assert.equal(plan.total, "10000002");
  assert.deepEqual(checkPlan(plan, plan.checksum), plan);
  for (const change of [
    { owner: addr() },
    { network: "stellar:pubnet" },
    { contract: "different" },
    { rows: rows.toReversed() },
    { total: "1" },
    { id: "b".repeat(64) },
    { rows: [{ ...rows[0], amount: "2" }, rows[1]] },
  ]) {
    assert.throws(() => checkPlan({ ...plan, ...change }, plan.checksum));
  }
  assert.throws(() => checkPlan(plan, "wrong"));
  assert.throws(() => compareRows(rows, rows.toReversed()));
  assert.throws(() => validateRef({ ...ref, id: "../" }));
});
test("doctor refuses unexpected network or executable", async () => {
  const rpc = {
    getNetwork: async () => ({ passphrase: Networks.PUBLIC }),
    getContractWasmByContractId: async () => Buffer.from("other"),
  };
  await assert.rejects(doctor(rpc), /network/);
  rpc.getNetwork = async () => ({ passphrase: Networks.TESTNET });
  await assert.rejects(doctor(rpc), /WASM/);
});
test("CLI rejects unsupported operations and never overwrites a plan", () => {
  const cwd = mkdtempSync(join(tmpdir(), "relay-cli-"));
  const run = (...argv) =>
    spawnSync(process.execPath, [resolve("relay.mjs"), ...argv], {
      cwd,
      encoding: "utf8",
    });
  assert.equal(run("--help").status, 0);
  assert.equal(run("execute", "x", "--force").status, 1);
  assert.equal(run("fund", "x").status, 1);
  writeFileSync(
    join(cwd, "pay.csv"),
    "recipient,xlm\n" + rows[0].recipient + ",0.0000001",
  );
  const args = [
    "plan",
    "pay.csv",
    "--id",
    ref.id,
    "--out",
    "plan.json",
    "--json",
  ];
  assert.match(JSON.parse(run(...args).stderr).error, /init/);
  mkdirSync(join(cwd, ".private"), { mode: 0o700 });
  writeFileSync(join(cwd, ".private", "owner"), Keypair.random().secret(), {
    mode: 0o600,
  });
  const first = run(...args);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(JSON.parse(first.stdout).total, "1");
  assert.equal(run(...args).status, 1);
  const plan = JSON.parse(readFileSync(join(cwd, "plan.json")));
  assert.equal(JSON.parse(first.stdout).checksum, plan.checksum);
  const usdArgs = [
    "plan-usdc",
    "pay.csv",
    "--id",
    ref.id,
    "--out",
    "usd.json",
    "--json",
  ];
  assert.equal(run(...usdArgs).status, 1);
  writeFileSync(
    join(cwd, "pay.csv"),
    "recipient,usdc\n" + rows[0].recipient + ",0.0000001",
  );
  const usd = JSON.parse(run(...usdArgs).stdout);
  assert.equal(usd.asset, "USDC");
  assert.equal(usd.total, "1");
  assert.notEqual(usd.checksum, plan.checksum);
  assert.notEqual(usd.contract, plan.contract);
  assert.equal(run("fund", "plan.json", "--confirm", "invalid").status, 1);
});
test("USDC verification binds the asset and contract together", () => {
  const usd = validateRef({ ...ref, asset: "USDC" });
  const xlm = validateRef(ref);
  assert.notEqual(usd.contract, xlm.contract);
  assert.throws(() => validateRef({ ...usd, asset: "XLM" }));
  assert.throws(() => validateRef({ ...xlm, asset: "USDC" }));
  assert.throws(() => validateRef({ ...ref, asset: "USD" }));
});
