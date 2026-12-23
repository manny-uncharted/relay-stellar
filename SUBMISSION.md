# Relay

Recover interrupted Stellar payouts from another machine without paying a committed row twice.

## Try breaking payroll

A payout worker sends a transaction and crashes before it gets a receipt. Should the operations team retry? Relay lets a second worker find the answer on Stellar, even if it has never seen the first worker's database.

A Soroban contract holds the funded amount, fixed recipients, amounts and settlement flags. Executors pay network fees and select a row. They cannot supply a different destination or amount. The transfer and settlement flag change together, so two independent workers can race without two successful payments for the same row.

## What ran on Stellar

We funded four recipients with 80 test XLM in total, killed the first worker after submission, raced two signers on one outstanding row, and let the replacement finish the last two payments. All four replay simulations returned the duplicate payment error. We repeated the experiment from a clean GitHub clone.

Testnet contract — CDAKWKA3W26IQ5GURTTB6Z2MXMJDL2NPDSPRTBBM6AD3MENBR7NDGGD3

[Transaction evidence](https://github.com/manny-uncharted/relay-stellar/blob/main/evidence/run.json) · [Source and setup](https://github.com/manny-uncharted/relay-stellar)

Run `npm ci` and `npm run demo` for the console or `npm run verify -- evidence/run.json` to check the published batch directly against Stellar. No credentials required.

Relay is a testnet prototype for payroll and marketplace operations. The contract handles up to 32 public obligations per batch. The local demo uses up to eight generated accounts. Duplicate protection applies to each committed row, not separate batches or transfers outside Relay. Built with Codex assistance. Unaudited and for test assets only.
