# Relay

[Verify the benchmarks in your browser](https://relay-stellar-lab.floweryanole.chatgpt.site/relay-stellar/#results) · [Run the public lab](https://manny-uncharted.github.io/relay-stellar/) · [Watch the 75-second demo](https://manny-uncharted.github.io/relay-stellar/relay.mp4) · [Source and setup](https://github.com/manny-uncharted/relay-stellar)

A payroll worker sends a payment and crashes before it gets a receipt. Should the operator retry? Relay lets a second worker find the answer on Stellar, even without the first worker’s database or the treasury key.

A Soroban contract holds up to 32 prefunded payouts. The owner fixes each recipient, amount and expiry. Independent fee signers can trigger an open row. The token transfer and the paid flag commit together. Each contract, owner, batch ID and row index can settle at most once.

## Try breaking payroll

Choose Worker crash → Run experiment. Watch a fresh 80 test XLM batch recover after the browser terminates worker A. Worker B reconciles the transaction and pays the remaining recipients. Then check four rejected replay simulations and verify the final state on Stellar. No wallet required.

Race two signers, remove and restore a test USDC trustline, or let a batch expire and refund the balance. Download the JSON and pass it to another operator. The local Next.js console uses real OS processes. The CLI supports CSV planning, checksummed funding, recovery and verification.

## What ran on testnet

We killed worker A immediately after submission. Recovery took 23.194 seconds for 4 recipients, 52.830 seconds for 8 and 190.105 seconds for 32. The 32-recipient batch cost 0.1065523 XLM in funding and settlement fees. All 44 duplicate simulations were rejected. One run per size. [Benchmarks and receipts](https://github.com/manny-uncharted/relay-stellar/blob/main/BENCHMARKS.md)

For [Stellar Disbursement Platform](https://github.com/manny-uncharted/relay-stellar/blob/main/SDP.md) operators, the CLI reads canceled instructions with no submission history and matches payment IDs to settled rows. We ran the upstream 7.2.0 payment handler with synthetic records and test authentication. Worker B paid 3.75 test XLM across two recipients. After a network error we resumed reconciliation without paying again. The adapter leaves SDP unchanged.

A disposable Varial 5.55.0 wallet also signed a [1 test XLM batch](https://github.com/manny-uncharted/relay-stellar/blob/main/evidence/varial.json) through the local browser build.

- XLM contract — CDAKWKA3W26IQ5GURTTB6Z2MXMJDL2NPDSPRTBBM6AD3MENBR7NDGGD3
- USDC contract — CALYVZJOP24GC47CP3WWNSYEACN4ZOFEF7ILZTPCYGVH4DNHORTPEWSU
- [Public testnet records](https://github.com/manny-uncharted/relay-stellar/tree/main/evidence)

With Node 24+, run `npm ci` then `npm run demo`. Check the USDC record with `npm run verify -- evidence/USDC-trust.json`.

Built for contractor payroll and marketplace operators. A new batch can still duplicate an invoice.
