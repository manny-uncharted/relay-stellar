"use client";
import { useRef, useState, useEffect } from "react";
import {
  Play,
  ArrowUpRight,
  ShieldCheck,
  Download,
  GitFork,
  PowerOff,
  Clock3,
  Unplug,
  Wallet,
  FileJson,
  RotateCcw,
} from "lucide-react";
import dynamic from "next/dynamic";
import { RouteMap } from "./route-map";
import { Batch, Log, Row, amount, short, status, explorer, sum } from "./model";
import native from "../deployment.json";
import usd from "../usdc.json";
import crash from "../evidence/XLM-crash.json";
import race from "../evidence/XLM-race.json";
import trust from "../evidence/USDC-trust.json";
import expiry from "../evidence/XLM-expiry.json";
import "./lab.css";
const Results = dynamic(() => import("./results"));
const base = "/relay-stellar";
const repo = "https://github.com/manny-uncharted/relay-stellar";
const scenarios = [
  [
    "crash",
    "Worker crash",
    PowerOff,
    "Terminate A after submission. Start B with no payment history and replay every completed row.",
    crash,
  ],
  [
    "race",
    "Concurrent workers",
    GitFork,
    "Two fee signers race for the first row. Check both transaction outcomes on Stellar.",
    race,
  ],
  [
    "trust",
    "Missing trustline",
    Unplug,
    "Remove a USDC trustline after funding. Check the refused transfer, restore trust and resume.",
    trust,
  ],
  [
    "expiry",
    "Expired batch",
    Clock3,
    "Wait for the 25-second payout window to close, then reclaim the unspent balance.",
    expiry,
  ],
] as const;
type Asset = "XLM" | "USDC";
type Ref = { owner: string; id: string; asset: Asset; contract?: string };
type Credentials = { owner: string; secrets: string[] };
const pass = "Test SDF Network ; September 2015";
const address = /^G[A-Z2-7]{55}$/;
function parse(csv: string) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== "recipient,amount" || !lines.length || lines.length > 32)
    throw Error("Expected recipient,amount and 1–32 rows");
  const seen = new Set();
  return lines.map((line) => {
    const [recipient, n, ...extra] = line.split(",");
    if (
      extra.length ||
      !address.test(recipient) ||
      seen.has(recipient) ||
      !/^\d{1,6}(\.\d{1,7})?$/.test(n)
    )
      throw Error("Invalid address, amount or repeated recipient");
    const [whole, frac = ""] = n.split(".");
    const amount = BigInt(whole) * 10000000n + BigInt(frac.padEnd(7, "0"));
    if (amount <= 0n) throw Error("Amounts must be positive");
    seen.add(recipient);
    return { amount: String(amount), recipient, paid: false };
  });
}
export default function Lab() {
  const [index, choose] = useState(0),
    [asset, setAsset] = useState<Asset>("XLM"),
    [view, tab] = useState("Lab");
  const [batch, set] = useState<Batch | null>(null),
    [events, feed] = useState<Log[]>([]),
    [busy, wait] = useState(""),
    [error, fail] = useState(""),
    [result, report] = useState("");
  const [locked, lock] = useState(false);
  const [ref, remember] = useState<Ref | null>(null),
    [rows, review] = useState<Row[]>([]),
    [csv, edit] = useState("recipient,amount\n"),
    [wallet, connect] = useState(""),
    [input, load] = useState("");
  const [scenario, label, , description, example] = scenarios[index];
  const sample = example as unknown as Batch;
  const worker = useRef<Worker | null>(null),
    running = useRef(false);
  useEffect(() => {
    if (location.hash === "#demo") tab("Demo");
    if (location.hash === "#results") tab("Results");
    try {
      const x = JSON.parse(localStorage.getItem("relay.reference") || "null");
      if (x) remember(x);
    } catch {}
    return () => worker.current?.terminate();
  }, []);
  const b =
    batch ||
    (!busy && !error && !events.length && view === "Lab" ? sample : null);
  const logs = events.length
    ? events
    : batch || busy || error
      ? []
      : view === "Lab"
        ? [...(sample.events || [])].reverse()
        : [];
  function note(e: Log) {
    feed((old) => [e, ...old]);
  }
  function reset() {
    set(null);
    feed([]);
    fail("");
    report("");
  }
  async function extension() {
    const { VarialModule } = await import("../vendor/varial");
    const w = new VarialModule();
    await w.runChecks();
    if ((await w.getNetwork()).networkPassphrase !== pass)
      throw Error("Switch Varial to Stellar testnet.");
    return w;
  }
  async function link() {
    try {
      fail("");
      connect("");
      const w = await extension();
      connect((await w.getAddress({})).address);
    } catch (e) {
      fail(
        (e as Error)?.message ||
          "Install or unlock the Varial browser extension.",
      );
    }
  }
  function task(
    req: Record<string, unknown>,
  ): Promise<Credentials | string | true> {
    return new Promise((resolve, reject) => {
      const w = new Worker(base + "/relay-worker.js");
      worker.current = w;
      function end() {
        w.terminate();
        worker.current = null;
      }
      w.onerror = () => {
        end();
        reject(Error("Worker stopped unexpectedly. Use the recovery tab."));
      };
      w.onmessage = async ({ data: { type, data } }) => {
        switch (type) {
          case "sign":
            try {
              const v = await extension();
              if (
                data.address !== wallet ||
                (await v.getAddress({ skipRequestAccess: true })).address !==
                  wallet
              )
                throw Error("Wallet mismatch");
              const tx = await v.signTransaction(data.xdr, {
                networkPassphrase: pass,
                address: wallet,
              });
              w.postMessage({ signed: tx.signedTxXdr });
            } catch {
              w.postMessage({ cancel: true });
            }
            break;
          case "event":
            note(data);
            break;
          case "snapshot":
            set((old: Batch | null) => ({
              ...data,
              funding:
                data.funding ||
                (old?.id === data.id ? old?.funding : undefined),
            }));
            break;
          case "reference":
            if (view === "Wallet") lock(true);
            remember(data);
            try {
              localStorage.setItem("relay.reference", JSON.stringify(data));
            } catch {}
            break;
          case "crash":
            end();
            note({ message: "Worker A terminated before receipt", hash: data });
            resolve(data);
            break;
          case "error":
            end();
            reject(Error(data));
            break;
          case "keys":
          case "done":
            end();
            resolve(data);
            break;
        }
      };
      w.postMessage(req);
    });
  }
  async function start(cmd: string, target?: Batch | Ref) {
    if (running.current) return;
    running.current = true;
    if (cmd === "verify") {
      fail("");
      report("");
      if (b === target) {
        set(b);
        feed(logs);
      } else reset();
    } else reset();
    wait(cmd === "verify" ? "Checking Stellar" : "A");
    try {
      if (!["verify", "refund"].includes(cmd)) {
        const now = Date.now(),
          last = Number(sessionStorage.getItem("relay.last") || 0);
        if (now - last < 12000)
          throw Error("Allow 12 seconds between faucet requests.");
        sessionStorage.setItem("relay.last", String(now));
      }
      const k = ["verify", "refund"].includes(cmd)
        ? { secrets: [], owner: "" }
        : ((await task({ cmd: "keys" })) as Credentials);
      const params = {
        cmd,
        scenario: view === "Wallet" ? "wallet" : scenario,
        asset: target?.asset || asset,
        id:
          target?.id ||
          crypto.randomUUID().replaceAll("-", "") +
            crypto.randomUUID().replaceAll("-", ""),
        owner: target?.owner || (view === "Wallet" ? wallet : k.owner),
        secrets: k.secrets,
        rows: view === "Wallet" && cmd === "start" ? rows : undefined,
        expected:
          cmd === "verify" && target && "rows" in target ? target : undefined,
      };
      const res = await task(params);
      if (typeof res === "string") {
        wait("B");
        await task({ ...params, cmd: "resume", hash: res });
      }
      report(
        cmd === "verify" ? "Verified on Stellar" : "Reconciled on Stellar",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      running.current = false;
      wait("");
    }
  }
  function file() {
    if (!b) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ ...b, events: [...logs].reverse() }, null, 2)],
        { type: "application/json" },
      ),
    );
    a.download = "relay-" + b.id + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function fromInput(cmd: string) {
    try {
      const { id, owner, asset, contract, ...rest } = JSON.parse(input);
      if (rest.network !== undefined && rest.network !== "stellar:testnet")
        throw Error("Expected Stellar testnet");
      if (cmd === "refund" && wallet !== owner)
        throw Error("Connect the original owner in Wallet first.");
      if (
        !address.test(owner) ||
        !/^[a-f0-9]{64}$/.test(id) ||
        !["XLM", "USDC"].includes(asset || "XLM") ||
        (contract && contract !== (asset === "USDC" ? usd : native).contract)
      )
        throw Error("Invalid reference or contract");
      start(cmd, { ...rest, id, owner, contract, asset: asset || "XLM" });
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <main className="lab">
      <header className="between">
        <a className="brand" href={base + "/"}>
          <svg width="32" height="28" viewBox="0 0 35 28" aria-hidden>
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              d="M2 5H22L12 23H32M2 14H7M27 14H32"
            />
          </svg>
          Relay
        </a>
        <nav>
          {["Lab", "Recovery", "Wallet", "Results", "Demo"].map((t) => (
            <button
              key={t}
              disabled={!!busy}
              className="plain"
              aria-current={view === t ? "page" : undefined}
              onClick={() => {
                tab(t);
                reset();
                if (t === "Wallet") {
                  setAsset("XLM");
                  review([]);
                } else if (t === "Lab")
                  setAsset(scenario === "trust" ? "USDC" : "XLM");
                history.replaceState(
                  null,
                  "",
                  t === "Demo"
                    ? "#demo"
                    : t === "Results"
                      ? "#results"
                      : location.pathname,
                );
              }}
            >
              {t}
            </button>
          ))}
        </nav>
        <span className="network">
          <i />
          Stellar testnet
        </span>
      </header>
      <div className="stage">
        <div className="between intro">
          <h1>
            {view === "Lab"
              ? "Payout chaos lab"
              : view === "Recovery"
                ? "Recover or verify"
                : view === "Demo"
                  ? "Watch a real recovery"
                  : view === "Results"
                    ? "Recovery benchmarks"
                    : "Wallet payouts"}
          </h1>
          <a href={repo} target="_blank" rel="noreferrer">
            Source & CLI <ArrowUpRight />
          </a>
        </div>
        {view === "Results" ? (
          <Results
            inspect={(record) => {
              tab("Recovery");
              reset();
              history.replaceState(null, "", location.pathname);
              load(JSON.stringify(record));
              start("verify", record);
            }}
          />
        ) : view === "Demo" ? (
          <>
            <video
              controls
              playsInline
              preload="metadata"
              src={base + "/relay.mp4"}
              aria-label="Relay testnet recovery demonstration with embedded captions"
            />
            <p>
              Recorded on Stellar testnet. The video has embedded captions and
              no sound.
            </p>
          </>
        ) : (
          <>
            {view === "Lab" ? (
              <>
                <div className="cases">
                  {scenarios.map(([key, name, Icon], i) => (
                    <button
                      key={key}
                      aria-pressed={index === i}
                      disabled={!!busy}
                      onClick={() => {
                        choose(i);
                        reset();
                        setAsset(i === 2 ? "USDC" : "XLM");
                      }}
                    >
                      <Icon />
                      {name}
                    </button>
                  ))}
                </div>
                <div className="between launch">
                  <p>{description}</p>
                  <div className="tools">
                    <select
                      aria-label="Test asset"
                      value={asset}
                      disabled={!!busy || scenario === "trust"}
                      onChange={(e) => {
                        reset();
                        setAsset(e.target.value as Asset);
                      }}
                    >
                      <option>XLM</option>
                      <option>USDC</option>
                    </select>
                    <button
                      disabled={!!busy}
                      className="primary"
                      onClick={() => start("start")}
                    >
                      <Play />
                      {busy ? "Running…" : "Run experiment"}
                    </button>
                  </div>
                </div>
              </>
            ) : view === "Recovery" ? (
              <div className="panel">
                <p>
                  Use a public owner and batch ID or import a Relay snapshot.
                  Recovery spends only disposable network fees and triggers the
                  original payments. For a refund after expiry, first connect
                  the original owner in Wallet.
                </p>
                <div className="tools">
                  <label>
                    <FileJson /> Load JSON{" "}
                    <input
                      type="file"
                      accept=".json"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file && file.size < 1000000)
                          load(await file.text());
                      }}
                    />
                  </label>
                  {ref && (
                    <button onClick={() => load(JSON.stringify(ref))}>
                      Last funded batch
                    </button>
                  )}
                </div>
                <textarea
                  aria-label="Batch reference"
                  placeholder='{"owner":"G…","id":"…","asset":"XLM"}'
                  value={input}
                  onChange={(e) => load(e.target.value)}
                />
                <div className="tools">
                  <button disabled={!!busy} onClick={() => fromInput("verify")}>
                    <ShieldCheck />
                    Verify record
                  </button>
                  <button
                    className="primary"
                    disabled={!!busy}
                    onClick={() => fromInput("recover")}
                  >
                    <RotateCcw />
                    Recover open rows
                  </button>
                  <button disabled={!!busy} onClick={() => fromInput("refund")}>
                    Refund expired balance
                  </button>
                </div>
              </div>
            ) : (
              <div className="panel">
                <p>
                  Connect Varial (formerly Freighter) on testnet. Your wallet
                  signs a 24-hour batch. Paste 1–32 testnet addresses and
                  decimal amounts below. A disposable executor pays the
                  subsequent settlement fees. All amounts and addresses are
                  public.
                </p>
                <div className="tools">
                  <button
                    title={wallet || undefined}
                    disabled={!!busy}
                    onClick={link}
                  >
                    <Wallet />
                    {wallet ? short(wallet) : "Connect Varial"}
                  </button>
                  <select
                    aria-label="Payout asset"
                    disabled={!!busy}
                    value={asset}
                    onChange={(e) => {
                      setAsset(e.target.value as Asset);
                      review([]);
                    }}
                  >
                    <option>XLM</option>
                    <option>USDC</option>
                  </select>
                </div>
                <textarea
                  aria-label="Recipient CSV"
                  disabled={!!busy}
                  value={csv}
                  onChange={(e) => {
                    edit(e.target.value);
                    review([]);
                  }}
                />
                <button
                  disabled={!!busy}
                  onClick={() => {
                    try {
                      fail("");
                      review(parse(csv));
                    } catch (e) {
                      fail((e as Error).message);
                    }
                  }}
                >
                  Review destinations
                </button>
                {rows.map((r) => (
                  <div key={r.recipient} className="review">
                    <code>{r.recipient}</code>
                    {amount(r.amount)} {asset}
                  </div>
                ))}
                {!!rows.length && (
                  <button
                    disabled={!wallet || !!busy || locked}
                    className="primary"
                    onClick={() => start("start")}
                  >
                    {locked
                      ? "Funding requested · check Recovery"
                      : "Sign and pay " + amount(sum(rows)) + " test " + asset}
                  </button>
                )}
              </div>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="between signal">
              <strong role="status">
                {busy
                  ? busy === "B"
                    ? "Recovering with worker B"
                    : busy === "A"
                      ? "Running on Stellar…"
                      : busy
                  : result ||
                    (!batch && b
                      ? "Published example · " + b.asset
                      : b
                        ? status(b)
                        : "")}
              </strong>
              {b && (
                <div className="tools">
                  <button
                    className="plain"
                    disabled={!!busy}
                    onClick={() => start("verify", b)}
                  >
                    <ShieldCheck />
                    Verify live
                  </button>
                  <button className="plain" onClick={file}>
                    <Download />
                    JSON
                  </button>
                </div>
              )}
            </div>
            {b && <RouteMap batch={b} job={busy} />}
            <div className="labGrid">
              <section>
                <h2>Settlement record</h2>
                {b ? (
                  <>
                    {b.rows.map((r, i) => (
                      <div className="line" key={i}>
                        <code title={r.recipient}>{short(r.recipient)}</code>
                        <b>
                          {amount(r.amount)} {b.asset}
                        </b>
                        <span>
                          {r.paid
                            ? "Paid"
                            : b.refunded !== "0"
                              ? "Refunded"
                              : "Open"}
                        </span>
                      </div>
                    ))}
                    <a
                      className="tx"
                      href={explorer + "contract/" + b.contract}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Inspect contract <ArrowUpRight />
                    </a>
                  </>
                ) : (
                  <p>
                    {busy
                      ? "Waiting for ledger confirmation. Keep this tab open."
                      : "A verified batch appears here."}
                  </p>
                )}
              </section>
              <section>
                <h2>Execution log</h2>
                <div className="stream">
                  {logs.map((e, i) => (
                    <div className="line" key={i}>
                      <span>{e.message}</span>
                      {e.hash && (
                        <a
                          href={explorer + "tx/" + e.hash}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <code>{short(e.hash)}</code> ↗
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
        <footer className="between">
          <p>Test assets only · Public transfers · No production funds</p>
          <a
            href={repo + "/issues/new?template=operator-feedback.md"}
            target="_blank"
            rel="noreferrer"
          >
            Share operator feedback ↗
          </a>
        </footer>
      </div>
    </main>
  );
}
