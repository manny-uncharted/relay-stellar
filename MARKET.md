# Who would run Relay?

Start with a payroll platform paying small groups of contractors in stablecoins. During an incident, an on-call operator may have a batch ID and network access while the dispatch database is unavailable. Relay tests whether a second operator can complete those obligations with an independent fee account.

## Evidence and limits

[Stellar’s Bigger case study](https://stellar.org/case-studies/bigger) describes contractor payments through the Stellar Disbursement Platform. [SDP](https://stellar.org/products-and-tools/disbursement-platform) already covers bulk payments, and its [upload API](https://developers.stellar.org/docs/platforms/stellar-disbursement-platform/api-reference/upload-disbursement-instructions) accepts disbursement instructions. These are evidence for the workflow. They do not establish demand for Relay or a partnership.

A payments team can retain the original signed transaction, use [time bounds and transaction status](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions), and reconcile against its own database. That is a sensible choice when that database and the original instructions remain available. Relay moves the obligation list, available balance and per-row authorization onto Stellar. Operators trade prefunding, public recipients, a 32-row cap and per-row execution costs for independent recovery. It is a settlement component. Teams still need onboarding, payroll controls, business-level deduplication and compliance.

## Validation plan

No interviews, customers, savings or adoption are claimed. Interview two payroll or marketplace operators, two stablecoin infrastructure engineers and one Stellar disbursement developer. Ask about the last ambiguous transfer, the evidence required to retry, time spent and who held signing access. Then have them recover a test batch from a reference alone. Record time to a reconciled balance, incorrect retries, requests for help and whether prefunding or public destinations rule it out. Ask what they would pilot and why. Publish only consented, anonymized findings.

[Share public, non-sensitive feedback](https://github.com/manny-uncharted/relay-stellar/issues/new?template=operator-feedback.md).
