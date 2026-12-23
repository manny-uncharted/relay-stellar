import {
  Address,
  Contract,
  Networks,
  TransactionBuilder,
  Operation,
  Keypair,
  nativeToScVal as val,
  scValToNative as decode,
  rpc,
} from "@stellar/stellar-sdk";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  renameSync,
} from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { randomBytes } from "node:crypto";
export const server = new rpc.Server("https://soroban-testnet.stellar.org", {
  timeout: 15000,
});
export const read = (p) => JSON.parse(readFileSync(p, "utf8"));
export function save(p, data) {
  const tmp = p + "." + randomBytes(8).toString("hex");
  writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, p);
}
export function key(name) {
  mkdirSync(".private", { recursive: true, mode: 0o700 });
  const path = ".private/" + name;
  if (!existsSync(path))
    writeFileSync(path, Keypair.random().secret(), { mode: 0o600, flag: "wx" });
  return Keypair.fromSecret(readFileSync(path, "utf8"));
}
async function txFor(pub, ops) {
  const t = new TransactionBuilder(await server.getAccount(pub), {
    fee: "1000",
    networkPassphrase: Networks.TESTNET,
  });
  for (const op of ops) t.addOperation(op);
  return t.setTimeout(90).build();
}
export async function prepare(k, op) {
  const t = await txFor(k.publicKey(), Array.isArray(op) ? op : [op]);
  const tx = Array.isArray(op) ? t : await server.prepareTransaction(t);
  tx.sign(k);
  return tx;
}
export async function send(tx, notify = () => {}) {
  const hash = Buffer.from(tx.hash()).toString("hex");
  const result = await server.sendTransaction(tx);
  if (!["PENDING", "DUPLICATE"].includes(result.status))
    throw Error("Submission " + result.status + " " + hash);
  notify(hash);
  for (let i = 0; i < 45; i++) {
    await sleep(1000);
    const receipt = await server.getTransaction(hash);
    if (receipt.status === "FAILED") throw Error("Failed " + hash);
    if (receipt.status === "SUCCESS")
      return {
        hash,
        ledger: receipt.ledger,
        value: receipt.returnValue ? decode(receipt.returnValue) : null,
      };
  }
  throw Error("Unconfirmed " + hash);
}
export async function init() {
  const k = key("owner"),
    pub = k.publicKey();
  try {
    await server.getAccount(pub);
  } catch (e) {
    if (
      !e.message.includes("not found") &&
      !e.message.includes("Account not found") &&
      !e.message.includes("not exist")
    )
      throw e;
    const res = await fetch("https://friendbot.stellar.org/?addr=" + pub, {
      signal: AbortSignal.timeout(40000),
    });
    if (!res.ok) throw Error("Friendbot " + res.status);
  }
  const names = [
    "A",
    "B",
    ...Array.from({ length: 8 }, (_, i) => "recipient" + i),
  ];
  const ops = [];
  for (const name of names) {
    const destination = key(name).publicKey();
    try {
      await server.getAccount(destination);
    } catch (e) {
      if (!e.message.includes("not found") && !e.message.includes("not exist"))
        throw e;
      ops.push(Operation.createAccount({ destination, startingBalance: "10" }));
    }
  }
  if (ops.length) await send(await prepare(k, ops));
}
export async function deploy() {
  const k = key("owner");
  const upload = await send(
    await prepare(
      k,
      Operation.uploadContractWasm({
        wasm: readFileSync("target/wasm32v1-none/release/relay.wasm"),
      }),
    ),
  );
  const deployed = await send(
    await prepare(
      k,
      Operation.createCustomContract({
        address: new Address(k.publicKey()),
        wasmHash: upload.value,
        salt: randomBytes(32),
      }),
    ),
  );
  save("deployment.json", {
    contract: deployed.value,
    deploy: deployed.hash,
    upload: upload.hash,
    wasm: Buffer.from(upload.value).toString("hex"),
  });
}
function call(m, method, ...args) {
  if (!/^[0-9a-f]{64}$/.test(m.id)) throw Error("Invalid batch ID");
  return new Contract(read("deployment.json").contract).call(
    method,
    new Address(m.owner).toScVal(),
    val(Buffer.from(m.id, "hex")),
    ...args,
  );
}
export async function fund(amounts) {
  if (
    !Array.isArray(amounts) ||
    !amounts.length ||
    amounts.length > 8 ||
    amounts.some((x) => !Number.isSafeInteger(x) || x < 1 || x > 100)
  )
    throw Error("Use 1–8 whole XLM amounts from 1 to 100");
  const k = key("owner");
  const m = { owner: k.publicKey(), id: randomBytes(32).toString("hex") };
  const rows = amounts.map((x, i) => ({
    amount: BigInt(x) * 10000000n,
    recipient: new Address(key("recipient" + i).publicKey()),
  }));
  return fundRows(k, m, rows, ".private/current.json");
}
export async function fundRows(k, m, rows, path) {
  const deadline = Math.floor(Date.now() / 1000) + 86400;
  const op = call(
    m,
    "fund",
    val(
      rows.map((r) =>
        val(r, {
          type: { amount: ["symbol", "i128"], recipient: ["symbol", null] },
        }),
      ),
    ),
    val(deadline, { type: "u64" }),
  );
  const tx = await prepare(k, op);
  save(path, {
    ...m,
    funding: Buffer.from(tx.hash()).toString("hex"),
  });
  const receipt = await send(tx);
  save(path, { ...m, funding: receipt.hash });
  return m;
}
export async function inspect(m) {
  const t = await txFor(m.owner, [call(m, "get")]);
  const res = await server.simulateTransaction(t);
  if (!res.result) throw Error(res.error || "No batch found");
  return report(decode(res.result.retval));
}
export function report(b) {
  const rows = b.rows.map((r, i) => ({
    recipient: r.recipient,
    amount: r.amount.toString(),
    paid: Boolean(b.paid & (1 << i)),
  }));
  const outstanding = b.rows.reduce(
    (s, r, i) => s + (rows[i].paid ? 0n : r.amount),
    0n,
  );
  if (
    outstanding !== b.remaining + b.refunded ||
    b.remaining < 0n ||
    b.refunded < 0n ||
    b.rows.some((r) => r.amount <= 0n)
  )
    throw Error("Accounting invariant violated");
  return {
    rows,
    remaining: String(b.remaining),
    refunded: String(b.refunded),
    deadline: Number(b.deadline),
  };
}
export const settlement = (k, m, i) =>
  prepare(k, call(m, "settle", val(i, { type: "u32" })));
export const refund = (m) => sendOwner(m);
async function sendOwner(m) {
  return send(await prepare(key("owner"), call(m, "refund")));
}
