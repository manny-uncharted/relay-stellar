// Read-only handoff. SDP must have canceled these rows before any funding.
import { retryRead } from "./stellar.mjs";
import { StrKey } from "@stellar/stellar-sdk";
import { digest, planFor, compareRows } from "./operator.mjs";

const testIssuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const validId = (s) =>
  typeof s === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(s);
export function selection(m) {
  if (
    !validId(m?.disbursement) ||
    !Array.isArray(m.payments) ||
    !m.payments.length ||
    m.payments.length > 32 ||
    !m.payments.every(validId) ||
    new Set(m.payments).size !== m.payments.length
  )
    throw Error("Expected an SDP disbursement ID and 1–32 unique payment IDs");
  return { disbursement: m.disbursement, payments: [...m.payments].sort() };
}
export function sdpClient(env = process.env, request = fetch) {
  if (!env.SDP_URL || !env.SDP_API_KEY)
    throw Error("Set SDP_URL and SDP_API_KEY for a test tenant");
  const url = new URL(env.SDP_URL);
  const local = url.protocol === "http:" && url.hostname === "127.0.0.1";
  if (
    (url.protocol !== "https:" && !local) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw Error("Use an HTTPS SDP origin (loopback HTTP for tests)");
  return async (id) => {
    if (!validId(id)) throw Error("Invalid payment ID");
    const r = await retryRead(() =>
      request(new URL("/payments/" + id, url), {
        headers: { Authorization: env.SDP_API_KEY, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      }),
    ).catch((e) => {
      throw Error("SDP read failed (" + (e.cause?.code ?? e.name) + ")");
    });
    if (
      r.status !== 200 ||
      !r.headers.get("content-type")?.includes("application/json")
    )
      throw Error("SDP payment lookup failed (" + r.status + ")");
    let text = "";
    for await (const chunk of r.body.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      if (text.length > 262144) throw Error("Oversized SDP response");
    }
    try {
      return JSON.parse(text);
    } catch {
      throw Error("Invalid SDP response");
    }
  };
}
function assetOf(a) {
  if (a?.deleted_at) throw Error("Inactive asset");
  if (["XLM", "NATIVE"].includes(a?.code) && a.issuer === "") return "XLM";
  if (a?.code === "USDC" && a.issuer === testIssuer) return "USDC";
  throw Error("Unexpected SDP asset or issuer");
}
export async function sdpPlan(owner, manifest, load = sdpClient()) {
  const source = selection(manifest);
  const rows = [],
    external = new Set();
  let asset;
  for (const id of source.payments) {
    const p = await load(id);
    if (
      p?.id !== id ||
      p.type !== "DISBURSEMENT" ||
      p.disbursement?.id !== source.disbursement
    )
      throw Error("SDP identity mismatch");
    if (
      p.status !== "CANCELED" ||
      p.stellar_transaction_id !== "" ||
      p.stellar_operation_id !== "" ||
      p.circle_transaction_id ||
      !Array.isArray(p.status_history) ||
      !p.status_history.some((h) => h.status === "CANCELED") ||
      p.status_history.some(
        (h) => !["DRAFT", "READY", "PAUSED", "CANCELED"].includes(h.status),
      )
    )
      throw Error("Only canceled, never submitted payments may be handed off");
    if (p.external_payment_id) {
      if (external.has(p.external_payment_id))
        throw Error("Duplicate external payment");
      external.add(p.external_payment_id);
    }
    const wallet = p.receiver_wallet;
    if (
      !wallet ||
      wallet.stellar_memo ||
      wallet.stellar_memo_type ||
      !StrKey.isValidEd25519PublicKey(wallet.stellar_address || "")
    )
      throw Error("Requires a memo-free Stellar account per recipient");
    const code = assetOf(p.asset);
    if (asset && asset !== code) throw Error("Mixed SDP assets");
    asset = code;
    if (typeof p.amount !== "string" || !/^\d{1,7}(\.\d{1,7})?$/.test(p.amount))
      throw Error("Invalid SDP amount");
    const [whole, fraction = ""] = p.amount.split(".");
    rows.push({
      recipient: wallet.stellar_address,
      amount: BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, "0")),
    });
  }
  // A changed subset or order must never create a second batch for this disbursement.
  return planFor(
    {
      owner,
      asset,
      id: digest("relay:sdp:v1:" + source.disbursement),
      sdp: source,
    },
    rows,
  );
}
export async function refreshSDP(plan, load = sdpClient()) {
  const fresh = await sdpPlan(plan.owner, plan.sdp, load);
  if (fresh.checksum !== plan.checksum) throw Error("SDP changed after review");
  return fresh;
}
export function reconcile(plan, live) {
  compareRows(plan.rows, live.rows);
  return {
    network: plan.network,
    contract: plan.contract,
    owner: plan.owner,
    id: plan.id,
    asset: plan.asset ?? "XLM",
    disbursement: plan.sdp.disbursement,
    remaining: live.remaining,
    refunded: live.refunded,
    rows: live.rows.map((row, index) => ({
      payment: plan.sdp.payments[index],
      index,
      amount: row.amount,
      sdp: "CANCELED",
      relay: row.paid ? "PAID" : live.refunded !== "0" ? "REFUNDED" : "OPEN",
    })),
  };
}
