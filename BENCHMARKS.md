# Recovery after SIGKILL

[Verify a batch in the browser](https://relay-stellar-lab.floweryanole.chatgpt.site/relay-stellar/#results) · [Benchmark source](scripts/benchmark.mjs)

On December 30, 2026, we ran one sequential XLM payout per batch size on Stellar testnet. Every recipient was owed 1 test XLM. Worker A submitted row zero and was killed with SIGKILL on its submission event. The controller polled the public hash until success. A separate Node process with signer B read the contract and paid rows 1 through N−1. Each run ended with no outstanding or refunded balance.

| Recipients and receipts | First confirmation | B through final read | Total recovery | Charged XLM | Duplicate simulations rejected |
|---|---:|---:|---:|---:|---:|
| [4](evidence/benchmarks/4.json) | 2.620 s | 20.574 s | 23.194 s | 0.0185927 | 4/4 |
| [8](evidence/benchmarks/8.json) | 1.815 s | 51.015 s | 52.830 s | 0.0306654 | 8/8 |
| [32](evidence/benchmarks/32.json) | 3.800 s | 186.306 s | 190.105 s | 0.1065523 | 32/32 |

Each interval was independently rounded to milliseconds. Recovery starts on process exit and ends when the controller reads and checks the resulting Stellar state. It includes network latency, polling, signing, simulations needed to build transfers and process startup. Account creation, initial funding, replay simulations and receipt collection are outside that timer. Fees sum the result XDR feeCharged field for funding and the N successful settlements, excluding setup. One XLM is 10,000,000 stroops. The 44 subsequent simulations returned contract error 1. They were never broadcast.

These observations illustrate how duration grows with sequential execution. One run per size cannot establish percentiles, a reliability rate, production throughput or a service guarantee. An initial instrumentation attempt stopped after funding because the SDK exposes feeCharged as a property. That batch was recovered separately and is excluded from the timed series.

## Reproduce

Run on macOS or Linux with Node 24 or 26, npm and access to Friendbot and Stellar testnet RPC.

```sh
npm ci
npm run bench -- 4 8 32
npm run verify -- evidence/benchmarks/32.json
```

The harness creates a disposable working directory under .private and prints the path. Keep its signer directory private. Only result-*.json contains publishable benchmark output. The verifier checks final contract state. The funding and payment hashes in each file can be checked independently on [Stellar Expert](https://stellar.expert/explorer/testnet). Timings and process termination are local observations. If a run stops, inspect batch-N.json and use the original ID with the CLI. Do not start another batch as a retry.
