import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { sdpPlan, sdpClient, reconcile, refreshSDP } from "../sdp.mjs";
import { checkPlan } from "../operator.mjs";
const acct = () => Keypair.random().publicKey();
const owner = acct(),
  recipients = { a: acct(), b: acct() };
const ids = { disbursement: "one", payments: ["b", "a"] };
const mock = (id) => ({
  id,
  disbursement: { id: "one" },
  type: "DISBURSEMENT",
  external_payment_id: id,
  asset: { code: "XLM", issuer: "" },
  status: "CANCELED",
  status_history: [{ status: "CANCELED" }, { status: "READY" }],
  stellar_transaction_id: "",
  stellar_operation_id: "",
  receiver_wallet: {
    stellar_address: recipients[id],
    receiver: { email: "private@example.org" },
  },
  amount: "1.0000001",
});
test("SDP selection is order-independent, exact, and binds the local source to a reviewed plan", async () => {
  const p = await sdpPlan(owner, ids, mock);
  assert.equal(p.total, "20000002");
  assert.equal(p.rows[0].recipient, recipients.a);
  assert(!JSON.stringify(p).includes("example.org"));
  assert.deepEqual(
    p,
    await sdpPlan(owner, { ...ids, payments: ["a", "b"] }, mock),
  );
  assert.equal(
    p.id,
    (await sdpPlan(owner, { ...ids, payments: ["b"] }, mock)).id,
  );
  assert.throws(() => checkPlan({ ...p, sdp: ids }, p.checksum));
  await assert.rejects(
    refreshSDP(p, (id) => ({ ...mock(id), amount: "3" })),
    /changed/,
  );
  const joined = reconcile(p, {
    rows: p.rows.map((r, i) => ({ ...r, paid: i === 0 })),
    remaining: "0",
    refunded: "10000001",
  });
  assert.deepEqual(
    joined.rows.map((r) => [r.payment, r.relay]),
    [
      ["a", "PAID"],
      ["b", "REFUNDED"],
    ],
  );
  assert.throws(() => reconcile(p, { rows: p.rows.toReversed() }));
});
test("SDP rejects ambiguous, duplicate, previously submitted, memo-dependent and mismatched instructions", async () => {
  for (const payments of [
    [],
    ["a", "a"],
    ["../a"],
    Array.from({ length: 33 }, (_, i) => String(i)),
  ])
    await assert.rejects(sdpPlan(owner, { ...ids, payments }, mock));
  for (const change of [
    ...["FAILED", "PENDING", "PAUSED", "READY", "DRAFT", "SUCCESS"].map(
      (status) => ({ status }),
    ),
    { status_history: [{ status: "PENDING" }, { status: "CANCELED" }] },
    { asset: { code: "USDC", issuer: acct() } },
    { stellar_transaction_id: "a".repeat(64) },
    { stellar_operation_id: "1" },
    { circle_transaction_id: "c" },
    { id: "bad" },
    { type: "DIRECT" },
    { disbursement: { id: "two" } },
    { external_payment_id: "b" },
    { receiver_wallet: { stellar_address: recipients.a, stellar_memo: "1" } },
    { receiver_wallet: { stellar_address: recipients.b } },
    { amount: "0" },
    { amount: "1e3" },
    { amount: "1.00000001" },
  ])
    await assert.rejects(
      sdpPlan(owner, ids, (id) => ({
        ...mock(id),
        ...(id === "a" ? change : {}),
      })),
    );
});
test("SDP supports only pinned test USDC and native XLM in separate plans", async () => {
  const usd = (id) => ({
    ...mock(id),
    asset: {
      code: "USDC",
      issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    },
  });
  assert.equal((await sdpPlan(owner, ids, usd)).asset, "USDC");
  await assert.rejects(
    sdpPlan(owner, ids, (id) => (id === "a" ? usd(id) : mock(id))),
    /Mixed/,
  );
});
test("API calls use the configured origin with no redirects, reject malformed responses and never echo response bodies", async () => {
  const env = { SDP_URL: "https://example.org", SDP_API_KEY: "SDP_fixture" };
  for (const url of [
    "http://example.org",
    "https://user@example.org",
    "https://example.org/path",
  ])
    assert.throws(() => sdpClient({ ...env, SDP_URL: url }));
  const client = sdpClient(env, async (url, o) => {
    assert.equal(url.href, "https://example.org/payments/a");
    assert.equal(o.redirect, "error");
    assert.equal(o.headers.Authorization, "SDP_fixture");
    return Response.json(mock("a"));
  });
  assert.deepEqual(await client("a"), mock("a"));
  await assert.rejects(client("a/../b"));
  const bad = sdpClient(
    env,
    async () => new Response("private", { status: 401 }),
  );
  await assert.rejects(bad("a"), /^Error: SDP payment lookup failed \(401\)$/);
});
