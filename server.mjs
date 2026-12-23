import { createServer } from "node:http";
import { fork } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { init, read, fund, inspect } from "./stellar.mjs";
const url = "http://127.0.0.1:4177",
  path = ".private/current.json";
let worker,
  busy = false,
  events = [],
  job = "",
  ready = false;
function note(message, data = {}) {
  events.unshift({ message, ...data });
  events.length = Math.min(events.length, 60);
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
      if (current()?.id === m.id) snapshot = { ...m, ...s };
    })
    .finally(() => (checking = null));
  return checking;
}
async function action(cmd, body) {
  if (cmd === "kill" && worker && ["A", "B"].includes(job)) {
    worker.kill("SIGKILL");
    return;
  }
  if (worker || busy) throw Error("Operation in progress");
  busy = true;
  try {
    if (cmd === "setup") {
      await init();
      ready = true;
      await refresh();
      note("Accounts ready");
      return;
    }
    if (!ready) throw Error("Initialize accounts first");
    await refresh();
    if (cmd === "fund") {
      if (snapshot && snapshot.remaining !== "0")
        throw Error("Finish or refund the active batch");
      await fund(body.amounts);
      events = [];
      snapshot = null;
      await refresh();
      note("Batch funded");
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
      if (e.message === "Confirmed")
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
const files = {
  "/": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};
createServer(async (req, res) => {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  try {
    if (req.headers.host !== new URL(url).host) throw Error("Wrong host");
    if (Object.hasOwn(files, req.url)) {
      const [file, type] = files[req.url];
      res.setHeader("Content-Type", type + "; charset=utf-8");
      return res.end(readFileSync("public/" + file));
    }
    if (req.url === "/state") {
      return res.end(
        JSON.stringify({
          snapshot,
          events,
          job,
          busy,
          ready,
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
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 2048) throw Error("Request too large");
    }
    if (req.url === "/refresh") await refresh();
    else await action(req.url.slice(1), JSON.parse(raw));
    res.end("{}");
  } catch (e) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: String(e.message || e).slice(0, 250) }));
  }
}).listen(4177, "127.0.0.1", () => {
  console.log(url);
  action("setup").catch((e) => note("Setup failed", { error: String(e) }));
});
