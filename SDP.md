# Handing canceled SDP payouts to Relay

This adapter is for an operator who has deliberately canceled specific **never-submitted** instructions in a Stellar Disbursement Platform test tenant and wants a second executor to finish them through Relay. It reads [SDP payment details](https://github.com/stellar/stellar-disbursement-platform-backend/blob/7.2.0/internal/serve/httphandler/payments_handler.go) over GET /payments/{id}. It never starts, cancels, patches or marks a payment successful in SDP.

## Try the integration without an SDP account

You need Node 24+, Go 1.26 or later, Docker, Git and OpenSSL. Use a POSIX shell from the repository root.

```sh
npm ci
npm run test:sdp
RELAY_LIVE=1 npm run test:sdp
```

The first test creates an isolated PostgreSQL container on a random loopback port and runs the actual SDP 7.2.0 Go handler, migrations and models using a test owner, fixture authorization header and two synthetic canceled payment records. It verifies a plan totaling 3.75 test XLM. The second test also provisions disposable testnet accounts, funds the fixed plan, settles with a second signer, reconciles both IDs against the handler, exports a snapshot and verifies it against Stellar. The test harness supplies the checksum only inside this isolated fixture. No real tenant, hosted authentication or customer data is used. The container stops on exit. The printed working directory includes private keys and must stay private. To reuse a clean checkout of the pinned SDP release, set SDP_CHECKOUT to its path.

## Check the recorded handoff

On December 30 the [reviewed plan](evidence/sdp/plan.json) funded [3.75 test XLM](https://stellar.expert/explorer/testnet/tx/009a21d820e08acbf080b692b8933bc38688b26b681d49eb0216328d8065c631). Worker B confirmed [1.25 XLM](https://stellar.expert/explorer/testnet/tx/b584a8c060eea8aa911ef068bf05ce1baf35c64573b0bbd24fb1bd7dd01ee47b) and [2.50 XLM](https://stellar.expert/explorer/testnet/tx/172d234a70e75b9272273f83b2c0ed3aa5ecc06e4c4f8452f02371f719610506). A network error interrupted the subsequent read. We recreated the synthetic SDP records from the saved payment IDs, amounts and addresses in a fresh database and resumed reconciliation without sending another transaction. The [report](evidence/sdp/report.json) matches both IDs to paid rows. The [worker log](evidence/sdp/events.jsonl) lists both ledger numbers.

```sh
npm run verify -- evidence/sdp/settled.json
RELAY_VERIFY_DIR=evidence/sdp npm run test:sdp
```

The second command exercises the handler and reads Stellar without creating accounts or funding a batch. It is specific to this two-payment test fixture. You can also use the printed working directory of a live fixture run once both transfers are confirmed. Use this mode only for synthetic test records.

## Use a test tenant

1. Confirm that each canceled obligation is still owed. Reconcile external ledgers and exclude independently paid invoices. Use one fixed owner, asset and complete selection of 1–32 rows per disbursement. Configure SDP_URL with the HTTPS origin of a trusted test tenant and SDP_API_KEY with a read-only credential via your secret manager. Never put the key in a plan, browser, repository or shell history.
2. Create a local file named ids.json. Use the internal payment IDs returned by SDP. Do not use recipient IDs or external payment references.

```json
{"disbursement":"disbursement-id","payments":["payment-id-a","payment-id-b"]}
```

3. Initialize Relay and review the proposed public addresses, order, amounts and total. Use only disposable accounts. For USDC, provision test USDC and check trustlines before funding.

```sh
node relay.mjs init
node relay.mjs sdp-plan ids.json --out .private/sdp-plan.json
read -r CHECKSUM
node relay.mjs fund .private/sdp-plan.json --confirm "$CHECKSUM"
node relay.mjs recover .private/sdp-plan.json
node relay.mjs sdp-reconcile .private/sdp-plan.json --out .private/reconciliation.json
```

The adapter sorts IDs, binds them to the reviewed checksum and derives one batch ID from the disbursement ID. A changed selection cannot create another batch under the same owner and contract. It fetches the rows again before initial funding. A previous funding journal triggers reconciliation. Keep private plans and reports local. Only the public owner, batch ID, asset and fixed payout instructions are needed for independent recovery.

### Boundaries

Relay requires CANCELED with cancellation history and no evidence of prior submission. Pending, successful, failed, paused or ambiguous records stop import. The [upstream state machine](https://github.com/stellar/stellar-disbursement-platform-backend/blob/7.2.0/internal/data/payments_state_machine.go) allows failed payments to be retried. Relay therefore excludes them. Memo-dependent addresses, mixed assets, unsupported issuers, repeated recipients and duplicate external IDs within the selection are rejected.

The operator controls the selection. The adapter cannot establish completeness, prove another payment system has never paid the invoice, or lock both systems atomically. Never recreate these payments in SDP after handoff. The local reconciliation report preserves SDP's canceled status and separately records PAID, OPEN or REFUNDED from Soroban. If the tenant becomes unavailable, use the public reference to recover an already funded batch and run reconciliation when service returns.
