# Relay • Recoverable payouts on Stellar

[**Run Relay in your browser**](https://manny-uncharted.github.io/relay-stellar/) · [Watch the 75-second video](https://manny-uncharted.github.io/relay-stellar/#demo) · [Download MP4](https://manny-uncharted.github.io/relay-stellar/relay.mp4) · [Operator research](MARKET.md)

**What happens if the payroll server dies between submitting a transfer and receiving its receipt?** Relay lets an independent executor read a prefunded payout list on Stellar and finish just the open rows. The executor needs its own fee account and the public batch reference. It never needs the original payroll key or payment database.

### Check the results

- **Crash recovery.** We killed the first worker immediately after submission. A second signer finished all 4, 8 and 32 payouts in 23.194, 52.830 and 190.105 seconds respectively, measured from process exit to the final read. Across those three testnet runs, all 44 duplicate simulations were rejected. [Measurements, fees and receipts](BENCHMARKS.md) · [Browser verification](https://relay-stellar-lab.floweryanole.chatgpt.site/relay-stellar/#results)
- **Stellar Disbursement Platform.** The CLI imports canceled instructions with no submission history and reconciles them against Soroban. We exercised the upstream SDP 7.2.0 payment handler with synthetic records and settled 3.75 test XLM. [Reproduce the handoff](SDP.md) · [Reconciliation report](evidence/sdp/report.json)
- **Wallet signing.** A disposable Varial 5.55.0 wallet signed a one-recipient batch through the local static build. A separate worker paid 1 test XLM. [Funding](https://stellar.expert/explorer/testnet/tx/76bbc490c11517bcee5b4ca2bced1f8a48b32ecb52ca2b548938588734288180) · [Settlement](https://stellar.expert/explorer/testnet/tx/1f3f10471dbe6aca3da696bfb7b552a37e6b0f704ffc1b37a473ae54ce47f939) · [Wallet record](evidence/varial.json)

### Try it in two minutes

Open the public lab and choose **Worker crash → Run experiment**. No wallet or account needed. The initial record is a labelled historical example. A fresh run creates a disposable treasury, two fee accounts and four recipients. Worker A submits the first transfer and terminates before checking the receipt. B checks that transaction, reads the contract, and finishes the batch. Look for 4/4 paid, zero remaining and four rejected replay simulations. Click **Verify live** and download **JSON**. The [caption transcript](scripts/relay.srt) accompanies the video.

| Break the workflow | What to check | Published record |
|---|---|---|
| Interrupt the first worker | B reconciles the submitted hash before continuing | [XLM crash](evidence/XLM-crash.json) |
| Race two different signers | One payment succeeds for row zero | [XLM race](evidence/XLM-race.json) |
| Remove the first recipient’s USDC trustline after funding | Simulation rejects the transfer. The row stays open until trust returns | [USDC recovery](evidence/USDC-trust.json) |
| Let 25 seconds elapse | Only the owner can reclaim the outstanding 80 XLM | [XLM refund](evidence/XLM-expiry.json) |

The public Next.js export runs Stellar SDK calls in Web Workers. The local Next.js console uses separate OS processes and supports SIGKILL. Both use the same XLM contract. Each deployment fixes its asset at compile time.

- **Test XLM** — [CDAKWKA3W26IQ5GURTTB6Z2MXMJDL2NPDSPRTBBM6AD3MENBR7NDGGD3](deployment.json)
- **Test USDC** — [CALYVZJOP24GC47CP3WWNSYEACN4ZOFEF7ILZTPCYGVH4DNHORTPEWSU](usdc.json) · [funding transaction](https://stellar.expert/explorer/testnet/tx/dff2d92c26b1ed8f10728e5630af288410536ed0f2e5e9856a8fa6224deba30e)

The [test USDC issuer](https://developers.stellar.org/docs/build/agentic-payments/x402) is `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`. The lab checks its derived asset contract. Disposable USDC experiments acquire 0.1 test USDC via a strict-receive path with a maximum spend of 10 test XLM. No route or an unavailable faucet can prevent a fresh experiment. **Verify live** works without either. Testnet resets or archived contracts can interrupt verification.

### Bring your own testnet wallet

The optional Wallet tab uses a [desktop Varial adapter](vendor/varial.js) adapted from Stellar Wallets Kit 2.8.0 under its [MIT license](vendor/LICENSE), via the Freighter API. Connect a funded disposable testnet wallet, select the asset and paste a CSV headed `recipient,amount` with 1–32 unique existing G addresses. Use decimal amounts with up to seven fractional digits. USDC requires an authorized trustline with enough capacity. Review the recipients and total in Relay and verify the transaction in your wallet. Your account signs a 24-hour batch. A disposable executor covers settlement fees.

The browser saves the most recent public reference in local storage before broadcasting. Keep a separate copy. If interrupted, use **Recovery → Last funded batch → Verify record** before considering another payment. Import a public snapshot on another machine to recover open rows. For expired wallet funds connect the original account and select **Refund expired balance**. Disposable lab keys disappear when the session ends. Never enter real payroll, wallet secrets or mainnet funds.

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

For the static public frontend, run `npm run site` and serve the contents of `.next-site/` under `/relay-stellar/` on HTTPS or localhost. The deployed gh-pages branch contains that export and a .nojekyll marker. No server or environment secrets are used. With Chromium installed, `node tests/lab.mjs` tests the public site. Set LAB_URL for a different deployment, CHROMIUM_PATH for an existing browser, or append --live to exercise a fresh payout. The local console creates XLM batches. The CLI supports both deployments. Keep the asset field intact for USDC.

## Next.js operator workspace

The App Router frontend uses React, TypeScript, bundled IBM Plex fonts and an SVG settlement map driven by the contract bitmap. The Node server manages the Next request handler and real child processes. Keep it on loopback. It needs a writable persistent working directory. A static export or serverless function cannot supervise these workers. No external database or hosted signing service is required.

Use `npm run dev` for local development or `npm run build` followed by `npm start` for production mode. Use one process per working directory. Browser history shows the latest 100 local batches. The server persists snapshots in .private/console.json. Refresh the ledger to see payments executed outside the console. Historical views are snapshots. Verify them before relying on them.

To test with the server running, install Chromium with `npx playwright install chromium` and run `node tests/browser.mjs`. The optional `--live` flag funds and completes a new 80 test XLM batch and kills a worker. Start with no open batch. Screenshots go to .private/. The CLI remains independently usable without running Next.js.

## Check the published run

```sh
npm run verify -- evidence/run.json
npm run verify -- evidence/USDC-trust.json
npm run verify -- evidence/benchmarks/32.json
npm run verify -- evidence/sdp/settled.json
npm run verify -- evidence/varial.json
```

The verifier reads the deployed contract through Stellar RPC and compares the current rows, amounts in stroops, payment flags, deadline and accounting to the supplied snapshot. It does not authenticate local worker logs or historical transaction hashes. Use the explorer to cross-check those separately.

- [Testnet contract](https://stellar.expert/explorer/testnet/contract/CDAKWKA3W26IQ5GURTTB6Z2MXMJDL2NPDSPRTBBM6AD3MENBR7NDGGD3) and [deployment metadata](deployment.json)
- [Funding](https://stellar.expert/explorer/testnet/tx/63eba3ed69678c67597e5d9961ff55171b711b121cfcbeb915c38700f878f6c2) and [interrupted submission](https://stellar.expert/explorer/testnet/tx/e5f45eaae3c9d66322f0d9746fdf3005261b0a65f97272f939a77f76a577b190)
- [Race winner](https://stellar.expert/explorer/testnet/tx/dd601dfa50954332f40dfb46f6185d3dab4063b060a2d0693d93090cbcfcc5b4) and [failed competitor](https://stellar.expert/explorer/testnet/tx/84d31c7ef08b061f28d2075c58879b1b72b05ea1aadae577264c8a75bd8626db)
- [Full run](evidence/run.json) includes the final two settlements and four duplicate simulation results.

For recovery on another computer, copy only a JSON file containing the public owner, id and asset fields. Run `node cli.mjs bootstrap batch.json` from a fresh clone after npm ci. This provisions an independent testnet signer and resumes outstanding payments. The original owner key is needed only for funding and expired refunds.

## Contract and tests

Rust 1.100.1, wasm32v1-none target, Stellar CLI 30.0.1, Soroban SDK 30.0.0. The demo uses the existing deployment. To build and test locally:

```sh
rustup target add wasm32v1-none
stellar contract build
cargo test --locked
cargo test --locked --features usdc
stellar contract build --features usdc
npm test
```

Run `node tests/live.mjs` in a separate fresh checkout for a new testnet crash, race, recovery and replay run. It replaces the local active batch pointer and saves .private/run.json. To deploy a separate testnet instance after building the default XLM target in a disposable checkout, run `node --input-type=module -e "import {init,deploy} from './stellar.mjs'; await init(); await deploy()"`. This replaces deployment.json.

The contract stores up to 32 immutable obligations per owner and batch ID in one persistent record. Each index maps to one bit. Settlement updates the bit and balance and invokes the pinned asset contract atomically. Transfer failure rolls the update back. The owner can reclaim outstanding funds after expiry. The demo uses 24 hours. The contract caps deadlines at seven days.

### Local release checks

Run `npm run check` for Node tests, type checking, the Next.js server build, Rust formatting and both asset test suites, then the static export. Run `npm run test:sdp` separately with the [SDP prerequisites](SDP.md). Neither check initiates a payout.

The [optional extension test](tests/varial.mjs) uses a fresh Playwright profile, accepts the wallet terms on your behalf, creates a disposable account and signs 1 test XLM to a fixed test recipient. Run only if you have reviewed and agreed to the [Varial terms](https://varialwallet.com/terms). Use an unpacked copy of the [official extension](https://chromewebstore.google.com/detail/varial-wallet/bcacfldlkkdogcmkkibnjlakofdplcbk) version 5.55.0. Never supply a wallet profile or seed phrase. This test covers desktop XLM funding and settlement. It does not cover USDC signing or expired refunds.

```sh
npm run site
npx playwright install chromium
mkdir -p .private/web
cp -R .next-site/. .private/web/relay-stellar/
python3 -m http.server 4319 --bind 127.0.0.1 --directory .private/web
# In a second terminal from the repository root
VARIAL_EXTENSION_PATH=/path/to/unpacked-extension VARIAL_TERMS_ACCEPTED=yes node tests/varial.mjs
npm run verify -- .private/varial-result.json
```

## Boundaries

The console is single-operator and loopback only. Keys are local plaintext with restricted file permissions. Use disposable accounts. Never expose the server to a network. Anyone can trigger a committed payment before expiry. Failed attempts may cost testnet fees.

The guarantee is per contract, owner, batch ID and index. A new batch or direct transfer can duplicate a business obligation. Completion requires available executors, reachable RPC, live or restored contract state and valid recipients. Check ambiguous funding against the saved hash before retrying. Testnet resets invalidate evidence. Production use would require custody controls, independent review, archival monitoring and operational recovery procedures.

Relay was created for Stellar Hacks Full Orbit using the public Stellar SDKs. No Veridex service or earlier payment gateway is required.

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

For USDC, use `relay plan-usdc` with the header `recipient,usdc` and a testnet treasury already provisioned with that asset. The CLI does not acquire USDC or set up trustlines. Check recipient trustlines before signing. The public lab can provision its own disposable USDC accounts.

The checksum binds testnet, contract, treasury, ID, order, recipients and amounts. The deadline is set at funding time to 24 hours. The funding transaction hash is saved before broadcast. A second fund command checks an existing journal against Stellar and stops on uncertainty. Reusing an existing ID with changed rows is an error. Plans and exports refuse to overwrite files.

To test concurrency, run `relay race PLAN` before execution. To simulate duplicate attempts after completion and before expiry, run `relay replay PLAN`. After expiry use `relay refund PLAN --confirm "$BATCH_ID"` from the original owner directory. Anyone can inspect a batch with `relay status FILE` using just a JSON object containing owner and id.

Use `--json` for newline-delimited events. Exit code 0 indicates command success. A successful status or verify command may still report open obligations. Check remaining and refunded separately. A nonzero exit after submission requires reconciliation. Transient reads have bounded retries. Writes are never blindly retried. The CLI caps fees at one test XLM per transaction.

See [security boundaries and recovery procedures](SECURITY.md). The CLI is available from this repository only. No npm registry package is required.
