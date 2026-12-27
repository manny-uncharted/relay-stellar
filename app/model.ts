export type Row = { recipient: string; amount: string; paid: boolean };
export type Log = {
  message: string;
  time?: number;
  error?: string;
  mode?: string;
  hash?: string;
  ledger?: number;
  index?: number;
  results?: (string | { hash: string })[];
};
export type Batch = {
  asset?: "USDC" | "XLM";
  contract?: string;
  id: string;
  name?: string;
  owner: string;
  rows: Row[];
  remaining: string;
  refunded: string;
  deadline: number;
  funding?: string;
  events?: Log[];
  checked?: number;
};
export type State = {
  snapshot: Batch | null;
  events: Log[];
  sample: Batch;
  history: Batch[];
  accounts: string[];
  checked?: number;
  contract: string;
  job: string;
  ready: boolean;
  busy: boolean;
};
export const short = (s: string) => s.slice(0, 6) + "…" + s.slice(-5);
export const amount = (s: string | bigint) => {
  const n = BigInt(s);
  return (
    (n / 10000000n).toLocaleString("en-US") +
    ("." + (n % 10000000n).toString().padStart(7, "0"))
      .replace(/0+$/, "")
      .replace(/\.$/, "")
  );
};
export const sum = (rows: Row[]) =>
  rows.reduce((a, r) => a + BigInt(r.amount), 0n);
export const explorer = "https://stellar.expert/explorer/testnet/";
export const title = (b: Batch) => b.name || "Contractor payroll";
export const status = (b: Batch) =>
  b.refunded !== "0"
    ? "Refunded"
    : b.remaining === "0"
      ? "Settled"
      : Date.now() >= b.deadline * 1000
        ? "Expired"
        : b.rows.some((r) => r.paid)
          ? "In progress"
          : "Funded";
export async function api(cmd: string, body?: unknown) {
  const r = await fetch("/api/" + cmd, {
    method: body ? "POST" : "GET",
    headers: { "X-Relay": "console", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(120000),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed");
  return data;
}
