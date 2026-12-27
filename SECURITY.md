# Security and operations

Relay is an unaudited testnet reference implementation. Only use disposable testnet accounts and public demo data. Report defects through GitHub security advisories if enabled, or open a minimal issue without secrets. Never post .private/, seed phrases, real payroll or private logs.

## Trust boundaries

- The owner signs a fixed batch. The contract derives funding from the sum of positive row amounts and restricts refunds to the owner after expiry. There is no administrator, cancellation before expiry, or upgrade function.
- An executor can trigger any open row immediately. It cannot choose the amount or recipient. Distinct indices or batch IDs are distinct obligations. An application must bind real-world invoice identities to stable IDs and prevent duplicate imports.
- The CLI checks the testnet passphrase and deployed WASM against deployment.json through one public RPC. Trust the checkout, local OS, dependencies and RPC. This comparison detects deployment mistakes but cannot independently validate a dishonest RPC. The plan checksum detects changed instructions when compared to an independently retained digest. It does not authenticate the reviewer.
- Treat every machine holding .private/ as a signer. Files use restricted permissions on POSIX but are unencrypted. Use a trusted, dedicated directory. Do not share it between operators. The console is exclusively for a trusted local user. Other processes on that computer can forge HTTP headers.
- Recipients, amounts and settlement events are public. Do not upload personal identifiers. Local worker logs are diagnostic. They are not signed receipts.

## Incident response

1. Stop dispatch. Preserve the public ID, funding hash and last known snapshot. Do not generate another ID for the same obligation.
2. Check the testnet and contract with relay doctor. Read relay status against the reviewed plan. A transport error never establishes that a payment failed.
3. If funding was interrupted, re-run fund with the same reviewed plan and checksum. An existing journal triggers reconciliation without submitting again. On unresolved funding, independently check the saved hash and batch state. Only after definitive failure or expiry of the transaction and confirmed absence of the batch, archive its local journal and resubmit the same plan. Never remove signer files during recovery.
4. On another machine initialize disposable testnet accounts, then run relay recover with the original public plan. After expiry only the original owner can refund. Failed transfers leave the row open. Check each destination account before funding.
5. Export a snapshot after settlement and verify it separately. If the testnet was reset, start a new test deployment and retain previous evidence as historical data. Never silently change deployment.json during a recovery.

## Production release gates

Before any mainnet design, commission independent contract and integration review, isolate signing in managed custody with explicit spending policy, implement authenticated multi-user access, enforce business-level duplicate prevention, model fee and reserve limits, drill ledger archival and restoration, test RPC failover, monitor settlement latency and outstanding liabilities, and establish legal and privacy controls. The pinned native token address is testnet-specific. Swapping the endpoint alone will not port this contract.

## Public lab

The static site has no hosted secrets or remote signing endpoint. Its JavaScript, origin, browser extensions, testnet RPC, Horizon, Friendbot and wallet provider are trust dependencies. Generated keys pass between the page and its workers in memory. A Web Worker is a lifecycle boundary, not an isolation boundary against a compromised site. The browser rate limit only paces requests per tab. Local storage holds the most recent public reference, including the funding transaction hash. Public snapshots must be verified before use. Exporting a log does not prove when its events occurred.

Use test assets only. The separate XLM and USDC deployments pin different token contracts and check their WASM hashes against deployment.json and usdc.json. The USDC flow depends on issuer controls, continued authorization, recipient headroom and testnet liquidity. Keep both asset and batch identity when switching operators. If the extension disconnects, verify funding by public reference before considering a new batch. Refunds require the original signer. Lost disposable keys cannot authorize refunds.
