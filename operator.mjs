import { createHash } from "node:crypto";
import { Networks, StrKey } from "@stellar/stellar-sdk";
import { read, server, retryRead } from "./stellar.mjs";
export const deployment = read(new URL("./deployment.json", import.meta.url));
export const usdcDeployment = read(new URL("./usdc.json", import.meta.url));
export const network = "stellar:testnet";
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export function validateRef(m) {
  if (m?.asset !== undefined && !["XLM", "USDC"].includes(m.asset))
    throw Error("Unsupported asset");
  const target = m?.asset === "USDC" ? usdcDeployment : deployment;
  if (
    !m ||
    typeof m.owner !== "string" ||
    !StrKey.isValidEd25519PublicKey(m.owner) ||
    typeof m.id !== "string" ||
    !/^[a-f0-9]{64}$/.test(m.id)
  )
    throw Error("Expected owner G address and 64 lowercase hex batch ID");
  if (
    (m.contract !== undefined && m.contract !== target.contract) ||
    (m.network !== undefined && m.network !== network)
  )
    throw Error("Wrong network or contract");
  return {
    network,
    contract: target.contract,
    ...(m.asset === "USDC" ? { asset: "USDC" } : {}),
    owner: m.owner,
    id: m.id,
  };
}
export function planFor(ref, rows) {
  const identity = validateRef(ref);
  if (!Array.isArray(rows) || !rows.length || rows.length > 32)
    throw Error("Invalid plan size");
  const seen = new Set();
  const payments = rows.map((r) => {
    const recipient = r.recipient.toString(),
      amount = String(r.amount);
    if (
      !StrKey.isValidEd25519PublicKey(recipient) ||
      seen.has(recipient) ||
      !/^[1-9][0-9]{0,13}$/.test(amount)
    )
      throw Error("Invalid payment");
    seen.add(recipient);
    return { recipient, amount };
  });
  const plan = {
    version: 1,
    ...identity,
    ...(ref.sdp !== undefined ? { sdp: ref.sdp } : {}),
    rows: payments,
    total: payments.reduce((a, r) => a + BigInt(r.amount), 0n).toString(),
  };
  return { ...plan, checksum: digest(JSON.stringify(plan)) };
}
export function checkPlan(m, expected) {
  const plan = planFor(m, m.rows);
  if (
    plan.checksum !== expected ||
    plan.checksum !== m.checksum ||
    plan.total !== m.total ||
    m.version !== 1 ||
    m.contract !== plan.contract ||
    m.network !== plan.network
  )
    throw Error("Plan changed or confirmation does not match");
  return plan;
}
export function compareRows(expected, actual) {
  if (
    !Array.isArray(expected) ||
    actual.length !== expected.length ||
    actual.some(
      (row, i) =>
        row.recipient !== expected[i].recipient ||
        row.amount !== expected[i].amount,
    )
  )
    throw Error("Batch does not match intended recipients and amounts");
}
export async function doctor(client = server, asset = "XLM") {
  const target = asset === "USDC" ? usdcDeployment : deployment;
  const net = await retryRead(() => client.getNetwork());
  if (net.passphrase !== Networks.TESTNET) throw Error("Unexpected network");
  const bytes = await retryRead(() =>
    client.getContractWasmByContractId(target.contract),
  );
  if (digest(bytes) !== target.wasm) throw Error("Deployment WASM mismatch");
  const ledger = await retryRead(() => client.getLatestLedger());
  return {
    network,
    contract: target.contract,
    wasm: target.wasm,
    ledger: ledger.sequence,
  };
}
