const $ = (id) => document.getElementById(id);
const el = (tag, text) => {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
};
const short = (x) => x.slice(0, 6) + "…" + x.slice(-5);
const xlm = (x) => Number(x) / 1e7;
let pending = false,
  error = "",
  last = "",
  batch;
function row(root, ...nodes) {
  const line = el("div", "");
  line.className = "bar";
  line.append(...nodes);
  $(root).append(line);
}
function render({ snapshot: s, job, busy, ready, events, contract }) {
  batch = s;
  const active = s && s.remaining !== "0",
    expired = s && Date.now() / 1000 >= s.deadline;
  $("contract").href =
    "https://stellar.expert/explorer/testnet/contract/" + contract;
  $("status").textContent =
    error ||
    (job
      ? "Running · " + job
      : busy || pending
        ? "Waiting for Stellar…"
        : !ready
          ? "Account setup incomplete"
          : !s
            ? "Create a batch to begin."
            : active
              ? expired
                ? "Expired. Return outstanding funds."
                : "Start A, kill it after submission, then recover with B."
              : s.refunded !== "0"
                ? "Batch refunded"
                : "All payments settled. Test a replay or fund a new batch.");
  $("create").hidden = !!active;
  for (const btn of document.querySelectorAll("button")) {
    btn.disabled = busy || pending || !!job || !ready;
  }
  $("setup").hidden = ready || busy;
  $("setup").disabled = pending;
  $("kill").disabled = !["A", "B"].includes(job);
  for (const id of ["A", "B", "race", "kill"])
    $(id).hidden = !active || expired;
  $("refund").hidden = !active || !expired;
  $("replay").hidden = !s || active || s.refunded !== "0";
  $("download").hidden = !s;
  $("events").replaceChildren();
  for (const e of events) {
    const a = el("a", e.hash ? short(e.hash) : "");
    if (e.hash) {
      a.href = "https://stellar.expert/explorer/testnet/tx/" + e.hash;
      a.target = "_blank";
      a.rel = "noopener";
    }
    row(
      "events",
      el(
        "span",
        e.message + (e.index !== undefined ? " · " + (e.index + 1) : ""),
      ),
      e.hash
        ? a
        : el(
            "small",
            e.error ??
              (e.outstanding !== undefined ? e.outstanding + " open" : ""),
          ),
    );
  }
  $("rows").replaceChildren();
  $("track").replaceChildren();
  if (!s) {
    $("rows").textContent = "No funded batch yet.";
    return;
  }
  let total = 0,
    count = 0;
  for (const r of s.rows) {
    if (r.paid) {
      total += xlm(r.amount);
      count++;
    }
    const marker = el("i", "");
    marker.className = r.paid ? "paid" : "";
    $("track").append(marker);
    const address = el("code", short(r.recipient));
    address.title = r.recipient;
    row(
      "rows",
      address,
      el("span", xlm(r.amount) + " XLM"),
      el(
        "small",
        r.paid ? "✓ Settled" : s.refunded !== "0" ? "Refunded" : "Outstanding",
      ),
    );
  }
  $("count").textContent = count + " / " + s.rows.length + " paid";
  $("total").textContent = total + " XLM";
  $("remaining").textContent = xlm(s.remaining) + " XLM remaining";
  $("batch").textContent = short(s.id);
  $("download").href =
    "data:application/json;charset=utf-8," +
    encodeURIComponent(JSON.stringify({ ...s, contract, events }, null, 2));
}
async function poll() {
  try {
    const data = await (await fetch("/state")).text();
    const signature = data + pending + error;
    if (signature !== last) {
      render(JSON.parse(data));
      last = signature;
    }
  } catch {
    $("status").textContent = "Console disconnected. Retrying…";
    last = "";
  }
}
async function act(id) {
  if (pending) return;
  pending = true;
  error = "";
  try {
    const amounts = $("amounts").value.split(",").map(Number);
    const request = fetch("/" + id, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amounts, id: batch?.id }),
    });
    await poll();
    const res = await request;
    if (!res.ok) error = (await res.json()).error;
  } catch (e) {
    error = e.message;
  } finally {
    pending = false;
    await poll();
  }
}
$("create").onsubmit = (e) => {
  e.preventDefault();
  act("fund");
};
for (const btn of document.querySelectorAll("button:not(#fund)"))
  btn.onclick = () => act(btn.id);
poll();
setInterval(poll, 1200);
