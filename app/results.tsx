import small from "../evidence/benchmarks/4.json";
import medium from "../evidence/benchmarks/8.json";
import full from "../evidence/benchmarks/32.json";
import { amount, explorer } from "./model";
const runs = [small, medium, full];
const source = "https://github.com/manny-uncharted/relay-stellar/blob/main/";
export default function Results({
  inspect,
}: {
  inspect: (record: typeof small) => void;
}) {
  return (
    <section className="bench">
      <p>
        On December 30, 2026 we killed worker A after it submitted row one. A
        different signer finished each batch. Pick a run to compare its saved
        record with Stellar.
      </p>
      <div className="runs">
        {runs.map((run) => (
          <article key={run.id}>
            <h2>{run.rows.length} recipients</h2>
            <strong>{(run.recoveryMs / 1000).toFixed(1)} s</strong>
            <span>Crash to final balance check</span>
            <dl>
              <dt>Paid</dt>
              <dd>
                {run.rows.filter((r) => r.paid).length} of {run.rows.length}
              </dd>
              <dt>Fees</dt>
              <dd>{amount(run.feeStroops)} XLM</dd>
              <dt>Replays blocked</dt>
              <dd>
                {run.rejected.length} of {run.rows.length}
              </dd>
            </dl>
            <button className="primary" onClick={() => inspect(run)}>
              Verify {run.rows.length} payouts
            </button>
            <a
              href={explorer + "tx/" + run.funding}
              target="_blank"
              rel="noreferrer"
            >
              Funding transaction ↗
            </a>
            <a
              href={source + "evidence/benchmarks/" + run.rows.length + ".json"}
              target="_blank"
              rel="noreferrer"
            >
              All receipts ↗
            </a>
          </article>
        ))}
      </div>
      <p>
        One testnet run per size. Each recipient received 1 test XLM. Fees
        include funding and settlement. The recovery timer includes the first
        confirmation and excludes the duplicate simulations. Live verification
        checks recipients, amounts and settlement state. Timings were recorded
        locally.
      </p>
      <div className="handoff">
        <h2>Stellar Disbursement Platform</h2>
        <p>
          The CLI imports canceled payments that were never submitted, checks
          them again before funding and matches each SDP payment ID to its
          Stellar result.
        </p>
        <div className="tools">
          <a href={source + "SDP.md"} target="_blank" rel="noreferrer">
            Try the handoff ↗
          </a>
          <a href={source + "BENCHMARKS.md"} target="_blank" rel="noreferrer">
            Reproduce the benchmarks ↗
          </a>
        </div>
      </div>
    </section>
  );
}
