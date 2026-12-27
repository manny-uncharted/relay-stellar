import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  nativeToScVal as val,
  scValToNative as decode,
  rpc,
  StrKey,
} from "@stellar/stellar-sdk";
import native from "../deployment.json";
import usd from "../usdc.json";
const pass = Networks.TESTNET,
  issuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const coin = new Asset("USDC", issuer);
const R = new rpc.Server("https://soroban-testnet.stellar.org", {
  timeout: 30000,
});
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const post = (type, data) => self.postMessage({ type, data });
const log = (message, info = {}) =>
  post("event", { message, time: Date.now(), ...info });
const hex = (x) =>
  Array.from(x, (b) => b.toString(16).padStart(2, "0")).join("");
let keys, token, ref, deploy;
const pub = (k) => k.publicKey();
const account = (x) => new Address(x).toScVal();
const idVal = (id) =>
  val(Uint8Array.from(id.match(/../g), (x) => parseInt(x, 16)));
async function get(path) {
  const res = await fetch("https://horizon-testnet.stellar.org/" + path, {
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw Error("Stellar data service returned " + res.status);
  return res.json();
}
async function build(source, ops) {
  const builder = new TransactionBuilder(await R.getAccount(source), {
    fee: "1000",
    networkPassphrase: pass,
  });
  for (const op of ops) builder.addOperation(op);
  return builder.setTimeout(90).build();
}
function call(fn, ...args) {
  return new Contract(deploy.contract).call(
    fn,
    account(ref.owner),
    idVal(ref.id),
    ...args,
  );
}
async function prepare(signer, op) {
  const source = signer ? pub(signer) : ref.owner;
  const t = await R.prepareTransaction(await build(source, [op]));
  if (BigInt(t.fee) > 10000000n) throw Error("Fee above 1 test XLM");
  if (signer) t.sign(signer);
  else {
    post("sign", { xdr: t.toXDR(), address: source });
    const signed = await new Promise((resolve, reject) => {
      self.onmessage = ({ data }) =>
        data.signed
          ? resolve(data.signed)
          : reject(Error("Wallet request cancelled"));
    });
    const tx = TransactionBuilder.fromXDR(signed, pass);
    if (hex(t.hash()) !== hex(tx.hash()))
      throw Error("Wallet changed transaction");
    return tx;
  }
  return t;
}
async function confirm(hash) {
  for (let i = 0; i < 45; i++) {
    await sleep(1100);
    const r = await R.getTransaction(hash).catch(() => null);
    if (!r) continue;
    if (r.status === "SUCCESS" || r.status === "FAILED") return r.status;
  }
  throw Error("Unknown outcome. Inspect " + hash);
}
async function submit(tx, label, crash = false) {
  const hash = hex(tx.hash());
  log(label + " · signed", { hash });
  const { status } = await R.sendTransaction(tx);
  if (!["PENDING", "DUPLICATE"].includes(status))
    throw Error("Submission " + status);
  if (crash) {
    post("crash", hash);
    return new Promise(() => {});
  }
  const result = await confirm(hash);
  log(label + " · " + result.toLowerCase(), { hash });
  if (result !== "SUCCESS") throw Error("Failed transaction " + hash);
  return hash;
}
async function classic(signer, ops, label, extras = []) {
  const t = await build(pub(signer), ops);
  t.sign(signer, ...extras);
  return submit(t, label);
}
async function read() {
  const res = await R.simulateTransaction(
    await build(ref.owner, [call("get")]),
  );
  if (!res.result)
    throw Error("Batch unreadable. Check network, owner and ID.");
  const b = decode(res.result.retval);
  const rows = b.rows.map((r, i) => ({
    recipient: r.recipient,
    amount: String(r.amount),
    paid: !!(b.paid & (1 << i)),
  }));
  if (
    rows.reduce((a, r) => a + (r.paid ? 0n : BigInt(r.amount)), 0n) !==
    b.remaining + b.refunded
  )
    throw Error("Accounting mismatch");
  const snapshot = {
    ...ref,
    asset: token,
    network: "stellar:testnet",
    contract: deploy.contract,
    rows,
    remaining: String(b.remaining),
    refunded: String(b.refunded),
    deadline: Number(b.deadline),
    checked: Date.now(),
  };
  post("snapshot", snapshot);
  return snapshot;
}
async function trust(k, remove = false) {
  await classic(
    k,
    [Operation.changeTrust({ asset: coin, ...(remove ? { limit: "0" } : {}) })],
    remove ? "Trustline removed" : "Trustline restored",
  );
}
async function sponsor(key) {
  const res = await fetch("https://friendbot.stellar.org/?addr=" + pub(key), {
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw Error("Worker faucet unavailable");
}
async function setup() {
  const [owner, ...rest] = keys;
  const res = await fetch("https://friendbot.stellar.org/?addr=" + pub(owner), {
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok)
    throw Error("Friendbot unavailable (" + res.status + "). Retry later.");
  log("Disposable testnet treasury ready");
  const ops = rest.map((k) =>
    Operation.createAccount({ destination: pub(k), startingBalance: "5" }),
  );
  const signers = token === "USDC" ? rest.slice(2) : [];
  if (token === "USDC") {
    for (const k of [owner, ...signers])
      ops.push(Operation.changeTrust({ source: pub(k), asset: coin }));
  }
  await classic(owner, ops, "Provision accounts", signers);
  if (token === "USDC") {
    const url =
      "paths/strict-receive?source_assets=native&destination_asset_type=credit_alphanum4&destination_asset_code=USDC&destination_asset_issuer=" +
      issuer +
      "&destination_amount=0.1";
    const quote = (await get(url))._embedded.records[0];
    if (!quote || Number(quote.source_amount) > 9)
      throw Error("No testnet USDC route below the 10 XLM limit");
    const path = quote.path.map((a) =>
      a.asset_type === "native"
        ? Asset.native()
        : new Asset(a.asset_code, a.asset_issuer),
    );
    await classic(
      owner,
      [
        Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(),
          sendMax: "10",
          destination: pub(owner),
          destAsset: coin,
          destAmount: "0.1",
          path,
        }),
      ],
      "Acquire 0.1 test USDC",
    );
  }
}
function units(s) {
  const [n, f = ""] = s.split(".");
  return BigInt(n) * 10000000n + BigInt(f.padEnd(7, "0"));
}
async function preflight(rows) {
  const total = rows.reduce((a, r) => a + BigInt(r.amount), 0n);
  await Promise.all(
    [ref.owner, ...rows.map((r) => r.recipient)].map(async (address, i) => {
      const details = await get("accounts/" + address);
      const line = details.balances.find((b) =>
        token === "XLM"
          ? b.asset_type === "native"
          : b.asset_code === "USDC" && b.asset_issuer === issuer,
      );
      if (!line || line.is_authorized === false)
        throw Error(
          "Missing or unauthorized " + token + " trustline for " + address,
        );
      const balance = units(line.balance);
      if (!i && balance - units(line.selling_liabilities || "0") < total)
        throw Error("Insufficient " + token + " balance");
      if (
        i &&
        line.limit &&
        units(line.limit) - balance - units(line.buying_liabilities || "0") <
          BigInt(rows[i - 1].amount)
      )
        throw Error("Recipient limit exceeded");
    }),
  );
  log("Balances and destinations checked");
}
async function fund(rows, ttl, wallet) {
  await preflight(rows);
  const deadline = Math.floor(Date.now() / 1000) + ttl;
  const args = val(
    rows.map((r) =>
      val(
        { amount: BigInt(r.amount), recipient: new Address(r.recipient) },
        { type: { amount: ["symbol", "i128"], recipient: ["symbol", null] } },
      ),
    ),
  );
  const tx = await prepare(
    wallet ? null : keys[0],
    call("fund", args, val(deadline, { type: "u64" })),
  );
  post("reference", { ...ref, funding: hex(tx.hash()) });
  ref.funding = await submit(tx, "Fund batch");
  return read();
}
const settle = (k, i) => prepare(k, call("settle", val(i, { type: "u32" })));
async function run({
  cmd,
  asset,
  owner,
  id,
  secrets,
  scenario,
  hash,
  rows,
  expected,
}) {
  token = asset;
  if (
    !["XLM", "USDC"].includes(token) ||
    !StrKey.isValidEd25519PublicKey(owner) ||
    !/^[0-9a-f]{64}$/.test(id)
  )
    throw Error("Invalid batch reference");
  deploy = token === "USDC" ? usd : native;
  ref = { owner, id, asset: token, contract: deploy.contract };
  keys = secrets.map((s) => Keypair.fromSecret(s));
  const [treasury, a, b] = keys;
  if (
    coin.contractId(pass) !==
    "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"
  )
    throw Error("Issuer mismatch");
  if ((await R.getNetwork()).passphrase !== pass)
    throw Error("Unexpected network");
  const wasm = await R.getContractWasmByContractId(deploy.contract);
  if (
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", wasm))) !==
    deploy.wasm
  )
    throw Error("Unexpected contract executable");
  if (cmd === "verify") {
    const live = await read();
    if (
      expected &&
      ((expected.contract && expected.contract !== deploy.contract) ||
        (expected.network && expected.network !== "stellar:testnet") ||
        live.rows.length !== expected.rows.length ||
        live.rows.some((r, i) =>
          ["recipient", "amount", "paid"].some(
            (k) => r[k] !== expected.rows[i][k],
          ),
        ) ||
        ["remaining", "refunded", "deadline"].some(
          (k) => live[k] !== expected[k],
        ))
    )
      throw Error("Snapshot differs from the live batch");
    log("Live ledger and accounting verified");
    return;
  }
  if (cmd === "refund") {
    const before = await read();
    if (before.remaining === "0" || Date.now() < before.deadline * 1000)
      throw Error("No expired balance to refund");
    await submit(await prepare(null, call("refund")), "Refund expired balance");
    const after = await read();
    if (after.refunded !== before.remaining || after.remaining !== "0")
      throw Error("Refund mismatch");
    return;
  }
  if (cmd === "start") {
    if (rows) await sponsor(b);
    else await setup();
    if (!rows)
      rows = keys
        .slice(3)
        .map((k, i) => ({
          recipient: pub(k),
          amount: String(
            [10, 15, 25, 30][i] * (token === "XLM" ? 10000000 : 10000),
          ),
        }));
    await fund(
      rows,
      scenario === "expiry" ? 25 : 86400,
      owner !== pub(treasury),
    );
    if (scenario === "expiry") {
      log("Waiting for ledger expiry");
      await sleep(29000);
      await submit(
        await prepare(treasury, call("refund")),
        "Refund expired balance",
      );
      const snapshot = await read();
      if (snapshot.refunded === "0") throw Error("Refund missing");
      return;
    }
    if (scenario === "trust") {
      await trust(keys[3], true);
      try {
        await settle(a, 0);
        throw Error("Unexpected simulation success");
      } catch (e) {
        if (!String(e).includes("HostError")) throw e;
        const live = await read();
        if (live.rows[0].paid) throw Error("Failed transfer counted");
        log("Transfer simulation rejected · row still open");
      }
      await trust(keys[3]);
    }
    if (scenario === "crash")
      await submit(await settle(a, 0), "Worker A", true);
    if (scenario === "race") {
      const txs = await Promise.all([settle(a, 0), settle(b, 0)]);
      const results = await Promise.allSettled(
        txs.map((tx, i) => submit(tx, i ? "Worker B" : "Worker A")),
      );
      if (
        results.filter((r) => r.status === "fulfilled").length !== 1 ||
        !(await read()).rows[0].paid
      )
        throw Error("Race inconclusive");
      log("Two attempts · one confirmed payment");
    }
  } else if (cmd === "resume") {
    log("Worker B checking the in-flight transaction");
    const outcome = await confirm(hash);
    log("In-flight transaction · " + outcome.toLowerCase(), { hash });
  } else if (cmd === "recover") {
    await sponsor(b);
  } else throw Error("Unknown command");
  const live = await read();
  if (
    cmd === "recover" &&
    (live.remaining === "0" || Date.now() >= live.deadline * 1000)
  ) {
    if (live.remaining !== "0")
      throw Error("Expired. Only the owner can reclaim the balance.");
    log("No open balance");
    return;
  }
  log(
    "Worker B found " + live.rows.filter((r) => !r.paid).length + " open rows",
  );
  for (const [i, r] of live.rows.entries()) {
    if (r.paid) continue;
    try {
      await submit(await settle(b, i), "Payment " + (i + 1));
    } catch (e) {
      if (!(await read()).rows[i].paid) throw e;
      log("Row " + (i + 1) + " already settled on Stellar");
    }
    await read();
  }
  for (const i of live.rows.keys()) {
    try {
      await settle(b, i);
    } catch (e) {
      if (String(e).includes("Error(Contract, #1)")) continue;
      throw e;
    }
    throw Error("Replay unexpectedly accepted");
  }
  log(live.rows.length + " duplicate simulations rejected");
  const end = await read();
  if (end.remaining !== "0" || end.rows.some((r) => !r.paid))
    throw Error("Unsettled rows remain");
  log("All rows paid · balance reconciled");
}
self.onmessage = async ({ data }) => {
  try {
    if (data.cmd === "keys") {
      const generated = Array.from({ length: 7 }, () => Keypair.random());
      post("keys", {
        owner: pub(generated[0]),
        secrets: generated.map((k) => k.secret()),
      });
      return;
    }
    await run(data);
    post("done", true);
  } catch (e) {
    post(
      "error",
      String(e.message || e)
        .replace(/S[A-Z2-7]{55}/g, "[redacted]")
        .slice(0, 200),
    );
  }
};
