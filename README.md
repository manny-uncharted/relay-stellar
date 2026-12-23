# Relay • Recoverable payouts on Stellar

Kill the payout process just after it submits a payment. Start another process with a different signer. It reads the funded obligations directly from Soroban and pays only the rows still open.

Built for teams operating contractor payroll and marketplace distributions. A timeout after submission leaves the operator uncertain whether retrying would pay someone twice. Relay makes each row settle at most once across independent executors, including when both submit concurrently. Anyone can cover execution fees. Only the funding owner chooses destinations and amounts.

![Relay after completing the live batch](evidence/console.png)

## How to run

Use Node 24 or 26 and npm. No environment variables, private keys or Rust installation required for the demo.

```sh
git clone https://github.com/manny-uncharted/relay-stellar.git
cd relay-stellar
npm ci
npm run demo
```

Open http://127.0.0.1:4177 and wait for testnet account creation. Friendbot and Stellar RPC must be reachable. First run creates an isolated local treasury, two fee signers and eight recipients in .private/. Never share that directory. Retry setup if the faucet is busy.

1. The first view shows the published testnet example. Click **New payout**, **Review payout**, then **Fund 80 test XLM**. Each comma-separated whole amount goes to a separate generated test account.
2. Click **Start A**. Click **Kill worker** after a Submitted event. The console sends SIGKILL. The transaction may still settle. Refresh the ledger.
3. Click **Race A & B** on one open row. Both prepare before submission. Inspect the competing hashes in the evidence download.
4. Click **Recover with B**. Each new process queries contract state without a local progress database.
5. Test replay after completion. Each settled row must return contract error 1 in simulation. Export the report and open **Verify evidence** to compare it with Stellar. **Batch history** retains local snapshots across restarts.

## Next.js operator workspace

The App Router frontend uses React, TypeScript, bundled IBM Plex fonts and an SVG settlement map driven by the contract bitmap. The Node server manages the Next request handler and real child processes. Keep it on loopback. It needs a writable persistent working directory. A static export or serverless function cannot supervise these workers. No external database or hosted signing service is required.

Use `npm run dev` for local development or `npm run build` followed by `npm start` for production mode. Use one process per working directory. Browser history shows the latest 100 local batches. The server persists snapshots in .private/console.json. Refresh the ledger to see payments executed outside the console. Historical views are snapshots. Verify them before relying on them.

To test with the server running, install Chromium with `npx playwright install chromium` and run `node tests/browser.mjs`. The optional `--live` flag funds and completes a new 80 test XLM batch and kills a worker. Start with no open batch. Screenshots go to .private/. The CLI remains independently usable without running Next.js.

## Check the published run

```sh
npm run verify -- evidence/run.json
```

The verifier reads the deployed contract through Stellar RPC and compares the current rows, amounts in stroops, payment flags, deadline and accounting to the supplied snapshot. It does not authenticate local worker logs or historical transaction hashes. Use the explorer to cross-check those separately.

- [Testnet contract](https://stellar.expert/explorer/testnet/contract/CDAKWKA3W26IQ5GURTTB6Z2MXMJDL2NPDSPRTBBM6AD3MENBR7NDGGD3) and [deployment metadata](deployment.json)
- [Funding](https://stellar.expert/explorer/testnet/tx/63eba3ed69678c67597e5d9961ff55171b711b121cfcbeb915c38700f878f6c2) and [interrupted submission](https://stellar.expert/explorer/testnet/tx/e5f45eaae3c9d66322f0d9746fdf3005261b0a65f97272f939a77f76a577b190)
- [Race winner](https://stellar.expert/explorer/testnet/tx/dd601dfa50954332f40dfb46f6185d3dab4063b060a2d0693d93090cbcfcc5b4) and [failed competitor](https://stellar.expert/explorer/testnet/tx/84d31c7ef08b061f28d2075c58879b1b72b05ea1aadae577264c8a75bd8626db)
- [Full run](evidence/run.json) includes the final two settlements and four duplicate simulation results.

For recovery on another computer, copy only a JSON file containing the public owner and id fields. Run `node cli.mjs bootstrap batch.json` from a fresh clone after npm ci. This provisions an independent testnet signer and resumes outstanding payments. The original owner key is needed only for funding and expired refunds.

## Contract and tests

Rust 1.100.1, wasm32v1-none target, Stellar CLI 30.0.1, Soroban SDK 30.0.0. The demo uses the existing deployment. To build and test locally:

```sh
rustup target add wasm32v1-none
stellar contract build
cargo test --locked
npm test
```

Run `node tests/live.mjs` in a separate fresh checkout for a new testnet crash, race, recovery and replay run. It replaces the local active batch pointer and saves .private/run.json. To deploy a separate testnet instance after building in a disposable checkout, run `node --input-type=module -e "import {init,deploy} from './stellar.mjs'; await init(); await deploy()"`. This replaces deployment.json.

The contract stores up to 32 immutable obligations per owner and batch ID in one persistent record. Each index maps to one bit. Settlement updates the bit and balance and invokes the native asset contract atomically. Transfer failure rolls the update back. The owner can reclaim outstanding funds after expiry. The demo uses 24 hours. The contract caps deadlines at seven days.

## Boundaries

This is an unaudited Stellar testnet implementation. No mainnet support, USDC, private payroll, AI model, or hosted signing service. The console is single-operator and loopback only. Keys are local plaintext with restricted file permissions. Use disposable accounts. Never expose the server to a network. Amounts and recipients are public. Anyone can trigger a committed payment before expiry. Failed attempts may cost testnet fees.

The guarantee is per owner, batch ID and index. A new batch or direct transfer can duplicate a business obligation. Completion requires available executors, reachable RPC, live or restored contract state and valid recipients. Check ambiguous funding against the saved hash before retrying. Testnet resets invalidate evidence. Production use would require custody controls, independent review, archival monitoring and operational recovery procedures.

Created for Stellar Hacks Full Orbit. New contract, console, CLI and failure harness built with Codex assistance. Uses the public Stellar SDKs. No Veridex service or earlier payment gateway is required.

## Operator CLI

After npm ci, run `./relay.mjs --help` or `npm run relay -- --help`. For a local shell command, add the checked-out directory to your tooling with a shell function. This uses the locked dependency tree and never publishes to a registry.

```sh
RELAY_BIN="$PWD/relay.mjs"
relay() { node "$RELAY_BIN" "$@"; }
relay doctor
relay verify evidence/run.json --json
relay init
```

The doctor checks the network passphrase and deployed WASM digest. Only init creates accounts in this flow. Keep the working directory private. For payroll, supply a UTF-8 CSV headed `recipient,xlm` with one existing testnet G address and decimal amount per line. Use 1–32 unique accounts and up to seven fractional digits. No quoting. One test XLM equals 10,000,000 stroops.

```sh
# Generate once for a new obligation set. Save the ID for all retries.
BATCH_ID=$(openssl rand -hex 32)
relay plan payroll.csv --id "$BATCH_ID" --out .private/plan.json
# Review the destination list and total, then enter the displayed checksum.
read -r CHECKSUM
relay fund .private/plan.json --confirm "$CHECKSUM"
relay execute .private/plan.json
# If A stops, B independently finds open rows.
relay recover .private/plan.json
relay export .private/plan.json --out .private/settled.json
relay verify .private/settled.json --json
```

The checksum binds testnet, contract, treasury, ID, order, recipients and amounts. The deadline is set at funding time to 24 hours. The funding transaction hash is saved before broadcast. A second fund command checks an existing journal against Stellar and stops on uncertainty. Reusing an existing ID with changed rows is an error. Plans and exports refuse to overwrite files.

To test concurrency, run `relay race PLAN` before execution. To simulate duplicate attempts after completion and before expiry, run `relay replay PLAN`. After expiry use `relay refund PLAN --confirm "$BATCH_ID"` from the original owner directory. Anyone can inspect a batch with `relay status FILE` using just a JSON object containing owner and id.

Use `--json` for newline-delimited events. Exit code 0 indicates command success. A successful status or verify command may still report open obligations. Check remaining and refunded separately. A nonzero exit after submission requires reconciliation. Transient reads have bounded retries. Writes are never blindly retried. The CLI caps fees at one test XLM per transaction.

See [security boundaries and recovery procedures](SECURITY.md). The CLI is available from this repository only. No npm registry package is required.
