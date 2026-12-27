import { Address, StrKey } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { key, fundRows } from "./stellar.mjs";

// A narrow CSV dialect avoids rounding, ambiguous quoting and implicit columns.
export function parsePayroll(text, asset = "XLM") {
  if (!["XLM", "USDC"].includes(asset)) throw Error("Unsupported asset");
  const expected = "recipient," + asset.toLowerCase();
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (header !== expected || lines.length < 1 || lines.length > 32)
    throw Error("Expected " + expected + " and 1–32 rows");
  const seen = new Set();
  return lines.map((line, i) => {
    const [address, quantity, ...extra] = line.split(",");
    if (
      extra.length ||
      !StrKey.isValidEd25519PublicKey(address) ||
      seen.has(address) ||
      !/^\d{1,7}(\.\d{1,7})?$/.test(quantity)
    )
      throw Error(
        "Invalid or repeated recipient or invalid " +
          asset +
          " at row " +
          (i + 2),
      );
    seen.add(address);
    const [whole, fraction = ""] = quantity.split(".");
    const amount = BigInt(whole) * 10000000n + BigInt(fraction.padEnd(7, "0"));
    if (!amount) throw Error("Zero payment");
    return { recipient: new Address(address), amount };
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , file, id, mode] = process.argv;
  if (!/^[a-f0-9]{64}$/.test(id))
    throw Error("Provide a stable lowercase 64-hex batch ID");
  const rows = parsePayroll(readFileSync(file, "utf8"));
  const k = key("owner");
  const m = { owner: k.publicKey(), id };
  console.log(
    m,
    rows.map((r) => ({
      recipient: r.recipient.toString(),
      stroops: String(r.amount),
    })),
  );
  if (mode === "--fund") {
    const path = ".private/" + id + ".json";
    await fundRows(k, m, rows, path);
    console.log("Funded on testnet. Execute with node cli.mjs A " + path);
  } else
    console.log("Preview only. Append --fund to authorize testnet funding.");
}
