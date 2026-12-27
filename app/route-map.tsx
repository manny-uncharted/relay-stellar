import { Batch, amount, sum } from "./model";
import { useId } from "react";
export function RouteMap({ batch: b, job }: { batch: Batch; job: string }) {
  const n = b.rows.length,
    done = b.rows.filter((r) => r.paid),
    total = sum(b.rows);
  const id = useId().replace(/:/g, "");
  return (
    <section className="route">
      <div className="figures">
        <span>Batch total</span>
        <h2>
          {amount(total)} <small>{b.asset ?? "XLM"}</small>
        </h2>
        <div className="stats">
          <div>
            <span>Settled</span>
            <b>{amount(sum(done))}</b>
          </div>
          <div>
            <span>{b.refunded === "0" ? "Remaining" : "Refunded"}</span>
            <b>{amount(b.refunded === "0" ? b.remaining : b.refunded)}</b>
          </div>
          <div>
            <span>Paid</span>
            <b>
              {done.length} / {n}
            </b>
          </div>
        </div>
      </div>
      <svg
        className="map"
        viewBox="0 0 456 178"
        role="img"
        aria-label={
          done.length +
          " of " +
          n +
          " payouts settled. " +
          (job ? "Active job " + job : "Workers idle")
        }
      >
        <defs>
          <pattern id={id} width="13" height="13" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".85" fill="#538476" opacity=".55" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={"url(#" + id + ")"} />
        {["A", "B"].map((k, i) => {
          const active = job === k || job === "race",
            y = i ? 123 : 55;
          return (
            <g key={k}>
              <path
                d={"M110 " + y + " H134 C164 " + y + " 155 89 188 89 H207"}
                fill="none"
                stroke={active ? "#cdfa80" : "#72a696"}
                strokeWidth="1.6"
                className={active ? "flow" : ""}
              />
              <rect
                x="8"
                y={y - 16}
                width="102"
                height="32"
                rx="7"
                fill="#123e35"
                stroke={active ? "#caf87c" : "#56887b"}
              />
              <circle
                cx="23"
                cy={y}
                r="3.6"
                fill={active ? "#caf87c" : "#9dc1b6"}
              />
              <text x="35" y={y + 4} fill="#ecfff8" fontSize="13">
                Worker {k}
              </text>
            </g>
          );
        })}
        {b.rows.map((r, i) => {
          const y = n === 1 ? 89 : 25 + (128 * i) / (n - 1),
            color = r.paid ? "#c7f691" : "#85ac9f";
          return (
            <g key={i}>
              <path
                d={"M252 89 H273 C326 89 299 " + y + " 355 " + y + " H410"}
                stroke={color}
                strokeWidth={n > 10 ? 1 : 1.6}
                opacity={n > 10 ? 0.68 : 1}
                fill="none"
              />
              <circle
                cx="410"
                cy={y}
                r={Math.min(7, 58 / n)}
                fill={r.paid ? color : "#123c33"}
                stroke={color}
              />
              {n <= 8 && (
                <>
                  <text x="428" y={y + 4} fontSize="11" fill="#dcf8ea">
                    {String(i + 1).padStart(2, "0")}
                  </text>
                  {r.paid && (
                    <path
                      d={"M407 " + y + " l2 2 4 -4"}
                      stroke="#133b32"
                      fill="none"
                      strokeWidth="1.6"
                    />
                  )}
                </>
              )}
            </g>
          );
        })}
        <rect
          x="194"
          y="59"
          width="60"
          height="60"
          rx="14"
          fill="#143b32"
          stroke="#659b85"
        />
        <rect x="200" y="65" width="48" height="48" rx="10" fill="#c7f691" />
        <path
          d="M209 81h20l-10 16h20m-30-8h5m20 0h5"
          stroke="#10392f"
          strokeWidth="4"
          fill="none"
        />
        <text x="224" y="138" textAnchor="middle" fill="#d8f5e9" fontSize="12">
          Soroban
        </text>
      </svg>
    </section>
  );
}
