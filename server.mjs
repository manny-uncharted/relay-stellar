import next from "next";
import { randomBytes } from "node:crypto";
import { parsePayroll } from "./payroll.mjs";
import { doctor, validateRef, compareRows } from "./operator.mjs";
import { createServer } from "node:http";
import { fork } from "node:child_process";
import { existsSync } from "node:fs";
import { init, read, fund, inspect, key, save, fundRows } from "./stellar.mjs";
const url = "http://127.0.0.1:4177",
  path = ".private/current.json";
const app = next({
  dev: process.argv.includes("--dev"),
  hostname: "127.0.0.1",
  port: 4177,
});
await app.prepare();
const handle = app.getRequestHandler();
const store = ".private/console.json";
const history = existsSync(store) ? read(store) : [];
const sample = read("evidence/run.json");
sample.name = "Contractor payroll";
sample.events.reverse();
let checked,
  accounts = [];
function persist() {
  if (!snapshot) return;
  const entry = { ...snapshot, events, checked };
  const index = history.findIndex((b) => b.id === snapshot.id);
  if (index >= 0) history[index] = entry;
  else history.unshift(entry);
  save(store, history);
}
let worker,
  busy = false,
  events =
    history.find((b) => b.id === (existsSync(path) ? read(path).id : null))
      ?.events ?? [],
  job = "",
  ready = false;
function note(message, data = {}) {
  events.unshift({ message, time: Date.now(), mode: job, ...data });
  events.length = Math.min(events.length, 160);
  persist();
}
const current = () => (existsSync(path) ? read(path) : null);
let snapshot = null,
  checking;
async function refresh() {
  const m = current();
  if (!m) return;
  if (checking) return checking;
  checking = inspect(m)
    .then((s) => {
      if (current()?.id === m.id) {
        snapshot = { ...m, ...s };
        checked = Date.now();
        persist();
      }
    })
    .finally(() => (checking = null));
  return checking;
}
async function action(cmd, body) {
  if (
    cmd === "kill" &&
    body.id === snapshot?.id &&
    worker &&
    ["A", "B"].includes(job)
  ) {
    worker.kill("SIGKILL");
    return;
  }
  if (worker || busy) throw Error("Operation in progress");
  busy = true;
  try {
    if (cmd === "setup") {
      const health = await doctor();
      await init();
      accounts = Array.from({ length: 8 }, (_, i) =>
        key("recipient" + i, false).publicKey(),
      );
      ready = true;
      await refresh();
      note("Accounts ready", { ledger: health.ledger });
      return;
    }
    if (!ready) throw Error("Initialize accounts first");
    await refresh();
    if (cmd === "fund") {
      if ((snapshot?.id ?? null) !== (body.id ?? null))
        throw Error("Batch changed. Refresh before funding.");
      if (snapshot && snapshot.remaining !== "0")
        throw Error("Finish or refund the active batch");
      if (
        typeof body.name !== "string" ||
        !body.name.trim() ||
        body.name.length > 64
      )
        throw Error("Invalid batch name");
      if (body.csv) {
        const rows = parsePayroll(body.csv);
        const k = key("owner", false);
        await fundRows(
          k,
          { owner: k.publicKey(), id: randomBytes(32).toString("hex") },
          rows,
          path,
        );
      } else await fund(body.amounts);
      save(path, { ...current(), name: body.name.trim() });
      events = [];
      snapshot = null;
      await refresh();
      note("Batch funded", { hash: current().funding });
      return;
    }
    if (
      !snapshot ||
      body.id !== snapshot.id ||
      !["A", "B", "race", "replay", "refund"].includes(cmd)
    )
      throw Error("Check active batch");
    job = cmd;
    worker = fork("cli.mjs", [cmd]);
    worker.on("message", (e) => {
      note(e.message, e);
      if (
        [
          "Confirmed",
          "Reconciled on ledger",
          "One confirmed settlement",
        ].includes(e.message)
      )
        refresh().catch(() => note("Refresh failed"));
    });
    worker.on("exit", (code, signal) => {
      note(
        signal ? "Worker killed" : code ? "Worker stopped" : "Worker finished",
      );
      worker = null;
      job = "";
      refresh().catch(() => note("Refresh failed"));
    });
  } finally {
    busy = false;
  }
}
createServer(async (req, res) => {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'" +
      (process.argv.includes("--dev") ? " 'unsafe-eval'" : "") +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  if (req.headers.host !== new URL(url).host) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (!req.url.startsWith("/api/")) return handle(req, res);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  try {
    if (req.headers["x-relay"] !== "console")
      throw Error("Missing console header");
    if (req.url === "/api/state" && req.method === "GET") {
      return res.end(
        JSON.stringify({
          snapshot,
          events,
          job,
          busy,
          ready,
          accounts,
          history: history.slice(0, 100),
          sample,
          checked,
          contract: read("deployment.json").contract,
        }),
      );
    }
    if (
      req.method !== "POST" ||
      req.headers.origin !== url ||
      req.headers["content-type"] !== "application/json"
    )
      throw Error("Invalid request");
    let raw = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 32768) throw Error("Request too large");
    }
    const body = JSON.parse(raw);
    const cmd = req.url.slice(5);
    if (cmd === "preview") {
      return res.end(
        JSON.stringify({
          rows: parsePayroll(body.csv).map((r) => ({
            recipient: r.recipient.toString(),
            amount: r.amount.toString(),
            paid: false,
          })),
        }),
      );
    }
    if (cmd === "verify") {
      const ref = validateRef(body);
      const live = await inspect(ref);
      if (body.rows) {
        compareRows(body.rows, live.rows);
        if (
          body.rows.some((r, i) => r.paid !== live.rows[i].paid) ||
          body.remaining !== live.remaining ||
          body.refunded !== live.refunded ||
          body.deadline !== live.deadline
        )
          throw Error("Snapshot is stale or inconsistent");
      }
      return res.end(JSON.stringify({ ...ref, ...live, checked: Date.now() }));
    }
    if (cmd === "refresh") await refresh();
    else await action(cmd, body);
    res.end("{}");
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: String(e.message || e).slice(0, 250) }));
  }
}).listen(4177, "127.0.0.1", () => {
  console.log(url);
  action("setup").catch((e) => note("Setup failed", { error: String(e) }));
});
