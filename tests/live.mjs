import { fork } from "node:child_process";
import { read, save, inspect, init, fund } from "../stellar.mjs";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
await init();
if (!process.argv.includes("--existing")) await fund([10, 15, 25, 30]);
const m = read(".private/current.json");
const events = [];
function run(mode) {
  return new Promise((resolve, reject) => {
    const child = fork("cli.mjs", [mode]);
    child.on("message", (event) => {
      events.push({ mode, ...event });
      console.log(event);
      if (mode === "A" && event.message === "Submitted") child.kill("SIGKILL");
    });
    child.on("exit", (code, signal) =>
      code === 0 || signal === "SIGKILL" ? resolve() : reject(Error(mode)),
    );
  });
}
await run("A");
assert.equal(events.at(-1).message, "Submitted");
await sleep(8000);
await run("race");
await run("B");
await run("replay");
const report = await inspect(m);
assert.equal(report.remaining, "0");
assert(report.rows.every((r) => r.paid));
assert.equal(events.filter((e) => e.message === "Replay rejected").length, 4);
save(".private/run.json", { ...m, ...report, events });
