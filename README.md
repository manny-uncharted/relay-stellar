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

1. Fund the suggested 80 test XLM batch. Each comma-separated whole amount goes to a separate generated test account.
2. Start A. Click **Kill worker** after a Submitted event. The console sends SIGKILL. The transaction may still settle. Refresh the ledger.
3. Race A and B on one open row. Both prepare before submission. Inspect the competing hashes in the evidence download.
4. Recover with B. Each new process queries contract state without a local progress database.
5. Test replay after completion. Each settled row must return contract error 1 in simulation. Download the report before creating another batch.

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

## Use your own testnet recipients

After account setup, stop the console. Create a UTF-8 CSV with the literal header `recipient,xlm` and one existing Stellar testnet G address and decimal XLM amount per line. Use 1–32 unique accounts, no quoting and up to seven fractional digits. Use a stable 64-character lowercase hexadecimal batch ID from your payout system. Retain it across retries.

```sh
node payroll.mjs payroll.csv "$BATCH_ID"
node payroll.mjs payroll.csv "$BATCH_ID" --fund
node cli.mjs A ".private/$BATCH_ID.json"
node cli.mjs B ".private/$BATCH_ID.json"
npm run verify -- ".private/$BATCH_ID.json"
```

Review the preview in stroops before funding. One test XLM equals 10,000,000 stroops. A second funding attempt with the same owner and ID fails even if the CSV changes. A different ID creates a separate obligation. The console manages its own demo batch independently of these CLI batches.
