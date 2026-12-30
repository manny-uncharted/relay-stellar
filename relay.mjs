#!/usr/bin/env node
import { sdpPlan, refreshSDP, reconcile } from "./sdp.mjs";
import { parseArgs } from "node:util";
import { readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { Address } from "@stellar/stellar-sdk";
import { parsePayroll } from "./payroll.mjs";
import { run } from "./cli.mjs";
import { init, key, inspect, fundRows, read } from "./stellar.mjs";
import {
  doctor,
  planFor,
  checkPlan,
  validateRef,
  compareRows,
} from "./operator.mjs";
const usage = `Relay | Stellar testnet only
Usage: relay COMMAND [FILE] [OPTIONS]

  doctor                         Verify network, ledger and deployed WASM
  init                           Create isolated Friendbot test accounts here
  plan CSV --id HEX --out FILE   Plan test XLM from recipient,xlm CSV
  plan-usdc CSV --id HEX --out FILE   Plan test USDC from recipient,usdc CSV
  sdp-plan IDS --out PLAN         Import never-submitted canceled SDP payments
  sdp-reconcile PLAN --out FILE  Join current SDP status to live Stellar rows
  fund PLAN --confirm CHECKSUM   Fund exactly the reviewed rows for 24 hours
  status FILE                    Read live rows and outstanding balance
  execute FILE                   Settle open rows with A
  recover FILE                   Reconcile with a different fee signer B
  race FILE                      Compete for one open row using A and B
  replay FILE                    Simulate duplicates on a completed batch
  export FILE --out SNAPSHOT     Save live state without keys
  verify SNAPSHOT                Compare the snapshot with live contract state
  refund FILE --confirm HEX      Return expired balance to its original owner

FILE accepts a plan, snapshot, or JSON with owner and id. Include asset "USDC" for USDC. HEX is a stable
64-character lowercase hex ID. Use --json for newline-delimited events.
State lives in .private/ under the working directory. Use a trusted directory.
Run relay --version to print the package version.`;
const commands = {
  doctor: [],
  init: [],
  plan: ["id", "out"],
  "plan-usdc": ["id", "out"],
  "sdp-plan": ["out"],
  "sdp-reconcile": ["out"],
  fund: ["confirm"],
  status: [],
  execute: [],
  recover: [],
  race: [],
  replay: [],
  export: ["out"],
  verify: [],
  refund: ["confirm"],
};
let json = process.argv.includes("--json");
function emit(message, data = {}) {
  console.log(
    json
      ? JSON.stringify({ message, ...data })
      : message + "\n" + JSON.stringify(data, null, 2),
  );
}
function write(path, data) {
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
}
function limited(path) {
  const st = statSync(path);
  if (!st.isFile() || st.size > 1048576)
    throw Error("Expected a regular file up to 1 MiB");
  return readFileSync(path, "utf8");
}
async function main() {
  const { values: v, positionals: p } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: "boolean" },
      version: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      id: { type: "string" },
      out: { type: "string" },
      confirm: { type: "string" },
    },
  });
  const [cmd, path] = p;
  if (v.version)
    return console.log(
      read(new URL("./package.json", import.meta.url)).version,
    );
  if (!cmd || v.help || cmd === "help") return console.log(usage);
  if (
    !Object.hasOwn(commands, cmd) ||
    p.length !== (["init", "doctor"].includes(cmd) ? 1 : 2)
  )
    throw Error("Unknown command or wrong file count. See relay --help");
  const allowed = commands[cmd];
  if (
    allowed.some((k) => !v[k]) ||
    Object.keys(v).some((k) => k !== "json" && !allowed.includes(k))
  )
    throw Error("Missing or unexpected flag. See relay --help");
  if (cmd === "plan" || cmd === "plan-usdc") {
    const asset = cmd === "plan-usdc" ? "USDC" : "XLM";
    const rows = parsePayroll(limited(path), asset);
    const plan = planFor(
      { asset, id: v.id, owner: key("owner", false).publicKey() },
      rows,
    );
    write(v.out, plan);
    return emit("Review before funding", plan);
  }
  if (cmd === "init" || cmd === "doctor") {
    const info = await doctor();
    if (cmd === "init") {
      await init();
      info.owner = key("owner").publicKey();
      info.recipients = Array.from({ length: 8 }, (_, i) =>
        key("recipient" + i).publicKey(),
      );
    }
    return emit("Testnet ready", info);
  }
  if (cmd === "sdp-plan") {
    const plan = await sdpPlan(
      key("owner", false).publicKey(),
      JSON.parse(limited(path)),
    );
    write(v.out, plan);
    return emit("Review canceled SDP handoff", plan);
  }
  const m = JSON.parse(limited(path)),
    ref = validateRef(m);
  if (cmd === "fund") {
    const plan = checkPlan(m, v.confirm);
    const owner = key("owner", false);
    if (owner.publicKey() !== ref.owner) throw Error("Different local owner");
    await doctor(undefined, ref.asset);
    const journal =
      ".private/" + (ref.asset === "USDC" ? "usdc-" : "") + ref.id + ".json";
    if (existsSync(journal)) {
      const prev = read(journal);
      if (prev.owner !== ref.owner || prev.id !== ref.id)
        throw Error("Journal mismatch");
      let state;
      try {
        state = await inspect(ref);
      } catch {
        throw Error(
          "Unresolved funding. Check transaction " +
            prev.funding +
            " before retrying. Keep the same batch ID.",
        );
      }
      compareRows(plan.rows, state.rows);
      return emit("Already funded. No submission made", { ...ref, ...state });
    }
    if (plan.sdp !== undefined) await refreshSDP(plan);
    await fundRows(
      owner,
      ref,
      plan.rows.map((r) => ({
        recipient: new Address(r.recipient),
        amount: BigInt(r.amount),
      })),
      journal,
    );
    return emit("Funded", read(journal));
  }
  if (cmd === "refund" && v.confirm !== m.id)
    throw Error("Confirm the exact batch ID");
  if (cmd === "verify" && !Array.isArray(m.rows))
    throw Error("Expected an exported snapshot");
  if (m.checksum !== undefined) checkPlan(m, m.checksum);
  await doctor(undefined, ref.asset);
  if (cmd === "verify") return run(cmd, m, emit);
  const state = await inspect(ref);
  if (m.rows !== undefined) compareRows(m.rows, state.rows);
  if (cmd === "sdp-reconcile") {
    if (!m.sdp || !m.checksum) throw Error("Expected SDP plan");
    const fresh = await refreshSDP(checkPlan(m, m.checksum));
    const report = reconcile(fresh, state);
    write(v.out, report);
    return emit("Reconciled canceled SDP records", report);
  }
  if (cmd === "status" || cmd === "export") {
    const snapshot = { ...ref, ...state };
    if (cmd === "export") write(v.out, snapshot);
    return emit("Live batch", snapshot);
  }
  const mode = cmd === "execute" ? "A" : cmd === "recover" ? "B" : cmd;
  if (mode === "refund") {
    if (key("owner", false).publicKey() !== ref.owner)
      throw Error("Different local owner");
  } else if (mode === "race") {
    key("A", false);
    key("B", false);
  } else key(mode === "replay" ? "B" : mode, false);
  await run(mode, ref, emit);
}
main().catch((e) => {
  const error = String(e.message || e)
    .replace(/S[A-Z2-7]{55}/g, "[redacted]")
    .slice(0, 360);
  console.error(json ? JSON.stringify({ error }) : "Relay: " + error);
  process.exitCode = 1;
});
