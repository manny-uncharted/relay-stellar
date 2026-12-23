import { useState } from "react";
import { ArrowRight, Upload, ShieldCheck } from "lucide-react";
import { api, Row, amount, sum } from "./model";
export function Compose({
  accounts,
  submit,
  busy,
}: {
  accounts: string[];
  submit: (data: object) => void;
  busy: boolean;
}) {
  const [name, setName] = useState("Contractor payroll"),
    [csv, setCsv] = useState(""),
    [values, setValues] = useState("10, 15, 25, 30"),
    [review, setReview] = useState<Row[]>([]),
    [error, setError] = useState(""),
    [checking, setChecking] = useState(false);
  const [reading, read] = useState(false);
  const amounts = values.split(",").map(Number);
  async function preview() {
    setError("");
    setChecking(true);
    try {
      if (!name.trim()) throw Error("Give this batch a name.");
      if (csv) setReview((await api("preview", { csv })).rows);
      else {
        if (
          !accounts.length ||
          amounts.length > 8 ||
          amounts.some((v) => !Number.isInteger(v) || v <= 0 || v > 100)
        )
          throw Error("Enter 1–8 whole amounts between 1 and 100 XLM.");
        setReview(
          amounts.map((v, i) => ({
            recipient: accounts[i],
            amount: String(v * 1e7),
            paid: false,
          })),
        );
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }
  return (
    <div className="sheet">
      <h1>{review.length ? "Review payout" : "New payout"}</h1>
      {!review.length ? (
        <>
          <p>
            Choose a demo batch or import your own Stellar testnet addresses.
          </p>
          <label>
            Batch name
            <input
              value={name}
              maxLength={64}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Demo amounts in XLM
            <input
              disabled={!!csv}
              value={values}
              onChange={(e) => setValues(e.target.value)}
            />
          </label>
          <p>
            One whole amount per generated account, separated by commas. Up to
            eight recipients.
          </p>
          <label className="upload">
            <Upload />
            Import CSV
            <input
              type="file"
              disabled={reading}
              accept=".csv"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                setCsv("");
                if (!f) return;
                read(true);
                try {
                  if (f.size > 10000 || !f.size)
                    throw Error("Choose a CSV under 10 KB.");
                  setCsv(await f.text());
                  setError("");
                } catch (e) {
                  setError((e as Error).message);
                  setCsv(" ");
                } finally {
                  read(false);
                }
              }}
            />
          </label>
          <p>
            Use the header <code>recipient,xlm</code> and up to 32 unique
            testnet accounts. Addresses and amounts will be public.
          </p>
          <button
            className="primary"
            disabled={reading || checking || busy}
            onClick={preview}
          >
            Review payout <ArrowRight />
          </button>
        </>
      ) : (
        <>
          <p>
            {name} · {review.length} recipients · 24 hours to settle
          </p>
          {review.map((r) => (
            <div className="review" key={r.recipient}>
              <code>{r.recipient}</code>
              <b>{amount(r.amount)} XLM</b>
            </div>
          ))}
          <p>
            <ShieldCheck /> Anyone can execute these exact payments after
            funding. Unclaimed funds can be refunded after expiry.
          </p>
          <div className="tools">
            <button disabled={busy} onClick={() => setReview([])}>
              Back
            </button>
            <button
              disabled={busy}
              className="primary"
              onClick={() => submit({ name, amounts, csv })}
            >
              Fund {amount(sum(review))} test XLM
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
