"use client";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  Plus,
  History,
  Network,
  Terminal,
  FileCheck2,
  RefreshCw,
  Download,
  Search,
  CheckCheck,
  Copy,
  Play,
  Square,
  GitFork,
  RotateCcw,
  ShieldCheck,
  Activity,
  CircleCheck,
  Clock3,
  ChevronRight,
  FileText,
  Box,
  Wallet,
  Menu,
  X,
} from "lucide-react";
import {
  api,
  State,
  Batch,
  short,
  title,
  status,
  amount,
  sum,
  explorer,
  Log,
} from "./model";
import { RouteMap } from "./route-map";
import { Compose } from "./compose";
const nav = [
  ["batch", "Payouts", Network],
  ["history", "Batch history", History],
  ["verify", "Verify evidence", FileCheck2],
  ["cli", "Developer tools", Terminal],
] as const;
function Copyable({ value }: { value: string }) {
  const [ok, set] = useState(false);
  return (
    <button
      className="plain copy"
      title={value}
      aria-label={"Copy " + value}
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        set(true);
        setTimeout(() => set(false), 1600);
      }}
    >
      <code>{ok ? "Copied" : short(value)}</code>
      {ok ? <CheckCheck /> : <Copy />}
    </button>
  );
}
function Logbook({ events }: { events: Log[] }) {
  return (
    <aside className="log">
      <h3>
        <Activity /> Activity
      </h3>
      {!events.length && <p>No recorded worker events for this batch.</p>}
      {events.map((e, i) => (
        <div className="entry" key={i}>
          <div>
            <b>
              {e.message}
              {e.index !== undefined
                ? " · " + String(e.index + 1).padStart(2, "0")
                : ""}
            </b>
            {e.time && (
              <time>{new Date(e.time).toLocaleTimeString("en-GB")}</time>
            )}
          </div>
          {e.error && <p>{e.error}</p>}
          {e.hash && (
            <a
              href={explorer + "tx/" + e.hash}
              target="_blank"
              rel="noreferrer"
            >
              {short(e.hash)} <ArrowUpRight />
            </a>
          )}
          {e.ledger && <small>Ledger {e.ledger}</small>}
          {e.results?.map((r) => {
            const failed = typeof r === "string",
              hash = failed ? r.split(" ").at(-1) : r.hash;
            return hash && /^[a-f0-9]{64}$/.test(hash) ? (
              <a
                key={hash}
                href={explorer + "tx/" + hash}
                target="_blank"
                rel="noreferrer"
              >
                {failed ? "Failed" : "Confirmed"} · {short(hash)}{" "}
                <ArrowUpRight />
              </a>
            ) : null;
          })}
        </div>
      ))}
    </aside>
  );
}
function Ledger({ b }: { b: Batch }) {
  const [q, search] = useState(""),
    [filter, choose] = useState("");
  const rows = b.rows
    .map((r, i) => ({
      ...r,
      i,
      state: r.paid ? "Settled" : b.refunded === "0" ? "Open" : "Refunded",
    }))
    .filter(
      (r) =>
        r.recipient.includes(q.toUpperCase().trim()) &&
        (!filter || r.state === filter),
    );
  return (
    <div className="ledger">
      <div className="between">
        <h3>
          Recipients <span>{b.rows.length}</span>
        </h3>
        <div className="tools">
          <label className="search">
            <Search />
            <input
              aria-label="Find address"
              placeholder="Find address"
              autoComplete="off"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="Payment status"
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All rows</option>
            <option>Settled</option>
            <option>Open</option>
            <option>Refunded</option>
          </select>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Destination</th>
            <th>Amount</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.i}>
              <td>{String(r.i + 1).padStart(2, "0")}</td>
              <td>
                <Copyable value={r.recipient} />
              </td>
              <td>
                {amount(r.amount)} <small>{b.asset ?? "XLM"}</small>
              </td>
              <td>
                <span className={r.paid ? "tag paid" : "tag"}>
                  {r.paid ? <CircleCheck /> : <Clock3 />}
                  {r.state}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>No matching recipients.</p>}
      <div className="meta">
        Treasury <Copyable value={b.owner} />
      </div>
      <div className="meta">
        Deadline <time>{new Date(b.deadline * 1000).toLocaleString()}</time>
      </div>
      {b.funding && (
        <a
          className="tx"
          target="_blank"
          rel="noreferrer"
          href={explorer + "tx/" + b.funding}
        >
          Funding transaction <ArrowUpRight />
        </a>
      )}
    </div>
  );
}
function Verify() {
  const [v, set] = useState<Batch>(),
    [error, fail] = useState(""),
    [pending, wait] = useState(false);
  return (
    <div className="sheet">
      <h1>Verify evidence</h1>
      <p>
        Compare a Relay export with the current Soroban record. Historical
        worker messages are excluded.
      </p>
      <label className="upload">
        <FileText />
        Snapshot JSON
        <input
          type="file"
          accept=".json"
          disabled={pending}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            set(undefined);
            fail("");
            wait(true);
            try {
              if (file.size > 1000000)
                throw Error("Choose a snapshot under 1 MB.");
              const {
                rows,
                id,
                owner,
                remaining,
                refunded,
                deadline,
                contract,
                network,
              } = JSON.parse(await file.text());
              if (!Array.isArray(rows)) throw Error("Missing payment rows");
              set(
                await api("verify", {
                  rows,
                  id,
                  owner,
                  remaining,
                  refunded,
                  deadline,
                  contract,
                  network,
                }),
              );
            } catch (e) {
              fail((e as Error).message);
            } finally {
              wait(false);
            }
          }}
        />
      </label>
      {pending && <p role="status">Reading Stellar…</p>}
      {error && <p role="alert">{error}</p>}
      {v && (
        <>
          <h3>
            <ShieldCheck /> Matches live ledger
          </h3>
          <Ledger b={v} />
        </>
      )}
    </div>
  );
}
function save(b: Batch, contract: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [JSON.stringify({ ...b, contract, network: "stellar:testnet" }, null, 2)],
      { type: "application/json" },
    ),
  );
  a.download = "relay-" + b.id + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
import Lab from "./lab";
export default function Page() {
  return process.env.NEXT_PUBLIC_PAGES === "yes" ? <Lab /> : <Operator />;
}
function Operator() {
  const [state, set] = useState<State>(),
    [page, go] = useState("batch"),
    [selected, select] = useState(""),
    [error, fail] = useState(""),
    [pending, wait] = useState(""),
    [offline, lost] = useState(false),
    [mobile, menu] = useState(false),
    [matched, verified] = useState("");
  const latest = useRef(0);
  async function poll() {
    const seq = ++latest.current;
    try {
      const s = await api("state");
      if (seq === latest.current) {
        set(s);
        lost(false);
      }
    } catch {
      lost(true);
    }
  }
  useEffect(() => {
    poll();
    const t = setInterval(() => {
      if (!document.hidden) poll();
    }, 1600);
    const route = () => {
      const [p, id] = location.hash.slice(1).split("/");
      go(p || "batch");
      select(id || "");
      menu(false);
      fail("");
      verified("");
    };
    route();
    window.addEventListener("hashchange", route);
    return () => {
      clearInterval(t);
      window.removeEventListener("hashchange", route);
    };
  }, []);
  const s = state;
  const list = s ? [...s.history, s.sample] : [];
  const b = list.find((x) => x.id === selected) || s?.snapshot || s?.sample;
  async function act(cmd: string, body: object = {}) {
    wait(cmd);
    fail("");
    verified("");
    try {
      if (cmd === "verify" && b) {
        const { owner, id, rows, remaining, refunded, deadline } = b;
        await api(cmd, { owner, id, rows, remaining, refunded, deadline });
        verified(id);
      } else await api(cmd, { ...body, id: s?.snapshot?.id });
      await poll();
      if (cmd === "fund") location.hash = "batch";
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait("");
    }
  }
  if (!s || !b)
    return (
      <main className="loading" role="status">
        {offline ? "Console disconnected. Reconnecting…" : "Opening Relay…"}
      </main>
    );
  const current = s.snapshot?.id === b.id,
    active = current && b.remaining !== "0",
    busy = !!(pending || s.busy || s.job || offline),
    job = current ? s.job : "",
    events = current ? s.events : b.events || [],
    expired = status(b) === "Expired";
  const canFund = s.ready && (!s.snapshot || s.snapshot.remaining === "0");
  return (
    <div className="shell">
      <a
        className="skip"
        href="#workspace"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("workspace")?.focus();
        }}
      >
        Skip navigation
      </a>
      <aside className={"nav " + (mobile ? "expanded" : "")}>
        <div className="brand">
          <svg width="32" height="28" viewBox="0 0 35 28" aria-hidden>
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              d="M2 5H22L12 23H32M2 14H7M27 14H32"
            />
          </svg>{" "}
          Relay
          <button aria-label="Toggle navigation" onClick={() => menu(!mobile)}>
            {mobile ? <X /> : <Menu />}
          </button>
        </div>
        <nav>
          <a
            href="https://manny-uncharted.github.io/relay-stellar/"
            target="_blank"
            rel="noreferrer"
          >
            <GitFork />
            Chaos Lab
          </a>
          {nav.map(([id, label, Icon]) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={page === id ? "page" : undefined}
              onClick={() => menu(false)}
            >
              <Icon />
              {label}
            </a>
          ))}
        </nav>
        <div className="bottom">
          <a
            href={explorer + "contract/" + s.contract}
            target="_blank"
            rel="noreferrer"
          >
            <Box />
            Contract <ArrowUpRight />
          </a>
          <a
            href="https://github.com/manny-uncharted/relay-stellar"
            target="_blank"
            rel="noreferrer"
          >
            <Terminal />
            Source code <ArrowUpRight />
          </a>
        </div>
      </aside>
      <main id="workspace" tabIndex={-1}>
        <header className="between">
          <div className="crumb">
            Workspace <ChevronRight />{" "}
            {nav.find((n) => n[0] === page)?.[1] || "New payout"}
          </div>
          <span className="network">
            <i /> Stellar testnet
          </span>
        </header>
        <div className="content">
          {(error || offline) && (
            <p role="alert">
              {offline
                ? "Connection lost. Displaying the last snapshot."
                : error}
            </p>
          )}
          {!s.ready && (
            <div className="notice" role="status">
              {s.busy
                ? "Preparing testnet accounts…"
                : s.events[0]?.error || "Setup required"}
              {!s.busy && (
                <button onClick={() => act("setup")}>Retry setup</button>
              )}
            </div>
          )}
          {pending && <p role="status">Processing {pending}…</p>}
          {page === "new" ? (
            canFund ? (
              <Compose
                accounts={s.accounts}
                busy={busy}
                submit={(data) => act("fund", data)}
              />
            ) : (
              <a href="#batch">Return to current payout</a>
            )
          ) : page === "history" ? (
            <div className="sheet">
              <h1>Batch history</h1>
              <p>Saved on this computer, plus the published testnet run.</p>
              {list.map((x) => (
                <a className="history" href={"#batch/" + x.id} key={x.id}>
                  <div>
                    <b>{title(x)}</b>
                    <code>{short(x.id)}</code>
                  </div>
                  <span>{amount(sum(x.rows))} XLM</span>
                  <span>{status(x)}</span>
                  <ChevronRight />
                </a>
              ))}
            </div>
          ) : page === "verify" ? (
            <Verify />
          ) : page === "cli" ? (
            <div className="sheet">
              <h1>Developer tools</h1>
              <p>
                Run these commands from the repository. The verifier needs no
                private keys.
              </p>
              {[
                "./relay.mjs doctor",
                "./relay.mjs verify evidence/run.json --json",
                "./relay.mjs --help",
              ].map((c) => (
                <pre key={c}>{c}</pre>
              ))}
              <h3>Deployed contract</h3>
              <Copyable value={s.contract} />
              <p>
                <a
                  href="https://github.com/manny-uncharted/relay-stellar#operator-cli"
                  target="_blank"
                  rel="noreferrer"
                >
                  Operator guide <ArrowUpRight />
                </a>
              </p>
            </div>
          ) : (
            <>
              {selected && (
                <a href="#history">
                  <ArrowLeft /> History
                </a>
              )}
              <div className="between heading">
                <div>
                  <h1>{title(b)}</h1>
                  <div className="meta">
                    <span
                      className={status(b) === "Settled" ? "tag paid" : "tag"}
                    >
                      {status(b)}
                    </span>
                    <Copyable value={b.id} />
                    {b.id === s.sample.id && "Published run"}
                  </div>
                </div>
                <div className="tools">
                  <button onClick={() => save({ ...b, events }, s.contract)}>
                    <Download />
                    Export
                  </button>
                  {canFund ? (
                    <a className="button primary" href="#new">
                      <Plus />
                      New payout
                    </a>
                  ) : !current && s.snapshot ? (
                    <a className="button" href="#batch">
                      Active batch
                    </a>
                  ) : null}
                </div>
              </div>
              <RouteMap batch={b} job={job} />
              <div className="between controls">
                <div className="tools">
                  {active && !expired && !job && (
                    <>
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() => act("A")}
                      >
                        <Play />
                        Start A
                      </button>
                      <button disabled={busy} onClick={() => act("B")}>
                        <RotateCcw />
                        Recover with B
                      </button>
                      <button disabled={busy} onClick={() => act("race")}>
                        <GitFork />
                        Race A & B
                      </button>
                    </>
                  )}
                  {active && expired && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (
                          confirm(
                            "Return all remaining test XLM to the funding account?",
                          )
                        )
                          act("refund");
                      }}
                    >
                      <Wallet />
                      Refund expired balance
                    </button>
                  )}
                  {job && <span role="status">Running {job}</span>}
                  {["A", "B"].includes(job) && (
                    <button
                      className="danger"
                      disabled={!!pending}
                      onClick={() => act("kill")}
                    >
                      <Square />
                      Kill worker
                    </button>
                  )}
                  {!active && (
                    <button disabled={busy} onClick={() => act("verify")}>
                      <ShieldCheck />
                      {matched === b.id
                        ? "Matches ledger"
                        : "Verify on Stellar"}
                    </button>
                  )}
                  {current &&
                    !active &&
                    b.refunded === "0" &&
                    Date.now() < b.deadline * 1000 && (
                      <button disabled={busy} onClick={() => act("replay")}>
                        <RotateCcw />
                        Test replay
                      </button>
                    )}
                </div>
                {current && (
                  <button
                    className="plain"
                    disabled={busy}
                    onClick={() => act("refresh")}
                  >
                    <RefreshCw /> Refresh ledger
                  </button>
                )}
              </div>
              {current && events[0]?.message === "Worker killed" && (
                <p className="notice">
                  Worker stopped. A submitted transfer may still settle. Recover
                  with B to check the ledger and continue.
                </p>
              )}
              <div className="details">
                <Ledger key={b.id} b={b} />
                <Logbook events={events} />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
