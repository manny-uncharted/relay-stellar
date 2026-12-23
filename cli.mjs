import {
  read,
  inspect,
  settlement,
  key,
  send,
  init,
  refund,
} from "./stellar.mjs";
export async function run(cmd, m, log) {
  if (cmd === "bootstrap") await init();
  const state = await inspect(m);
  if (cmd === "verify") {
    if (
      m.rows &&
      (m.remaining !== state.remaining ||
        m.refunded !== state.refunded ||
        m.deadline !== state.deadline)
    )
      throw Error("Accounting mismatch");
    if (
      m.rows &&
      (m.rows.length !== state.rows.length ||
        state.rows.some(
          (r, i) =>
            r.recipient !== m.rows[i].recipient ||
            r.amount !== m.rows[i].amount ||
            r.paid !== m.rows[i].paid,
        ))
    )
      throw Error("Evidence mismatch");
    log("Checked live batch and accounting", {
      owner: m.owner,
      id: m.id,
      ...state,
    });
    return;
  }
  if (cmd === "refund") {
    log("Refund confirmed", await refund(m));
    return;
  }
  if (state.refunded !== "0") throw Error("Already refunded");
  const i = state.rows.findIndex((r) => !r.paid);
  if (cmd === "replay") {
    if (i !== -1) throw Error("Finish the batch first");
    for (const index of state.rows.keys()) {
      try {
        await settlement(key("B"), m, index);
      } catch (e) {
        if (String(e).includes("Error(Contract, #1)")) {
          log("Replay rejected", { index });
          continue;
        }
        throw e;
      }
      throw Error("Replay unexpectedly simulated");
    }
    return;
  }
  if (i < 0) {
    log("All rows settled");
    return;
  }
  if (cmd === "race") {
    const txs = await Promise.all(
      ["A", "B"].map((n) => settlement(key(n), m, i)),
    );
    const results = await Promise.allSettled(txs.map((t) => send(t)));
    const wins = results.filter((r) => r.status === "fulfilled");
    log("Race results", {
      index: i,
      results: results.map((r) => r.value ?? String(r.reason)),
    });
    if (wins.length !== 1 || !(await inspect(m)).rows[i].paid)
      throw Error("Inconclusive race");
    log("One confirmed settlement", wins[0].value);
    return;
  }
  if (!["A", "B", "bootstrap"].includes(cmd))
    throw Error("Expected A, B, bootstrap, race, refund, replay or verify");
  const k = key(cmd === "A" ? "A" : "B");
  log("Recovered from Stellar", {
    outstanding: state.rows.filter((r) => !r.paid).length,
  });
  for (const [index, row] of state.rows.entries()) {
    if (row.paid) continue;
    try {
      const tx = await settlement(k, m, index);
      const receipt = await send(tx, (hash) =>
        log("Submitted", { index, hash }),
      );
      log("Confirmed", { index, ...receipt });
    } catch (e) {
      if (!(await inspect(m)).rows[index].paid) throw e;
      log("Reconciled on ledger", { index });
    }
  }
}
import { pathToFileURL } from "node:url";
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [cmd, path = ".private/current.json"] = process.argv.slice(2);
  const m = read(path);
  function log(message, details = {}) {
    const event = { message, ...details };
    if (process.send) process.send(event);
    else console.log(JSON.stringify(event));
  }
  run(cmd, m, log).catch((e) => {
    log("Stopped", { error: String(e.message || e).slice(0, 250) });
    process.exitCode = 1;
  });
}
