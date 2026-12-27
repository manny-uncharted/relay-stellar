# Relay

[Run the public lab](https://manny-uncharted.github.io/relay-stellar/) · [Watch the 75-second demo](https://manny-uncharted.github.io/relay-stellar/relay.mp4) · [Source and setup](https://github.com/manny-uncharted/relay-stellar)

A payroll worker sends a payment and crashes before it gets a receipt. Should the operator retry? Relay lets a second worker find the answer on Stellar, even without the first worker’s database or the treasury key.

A Soroban contract holds up to 32 prefunded payouts. The owner fixes each recipient, amount and expiry. Independent fee signers can trigger an open row. The token transfer and the paid flag commit together. Each contract, owner, batch ID and row index can settle at most once.

## Try breaking payroll

Choose Worker crash → Run experiment. Watch a fresh 80 test XLM batch recover after the browser terminates worker A. Worker B reconciles the transaction and pays the remaining recipients. Then check four rejected replay simulations and verify the final state on Stellar. No wallet required.

Race two signers, remove and restore a test USDC trustline, or let a batch expire and refund the balance. Download the JSON and pass it to another operator. The local Next.js console uses real OS processes. The CLI supports CSV planning, checksummed funding, recovery and verification.

- XLM contract — CDAKWKA3W26IQ5GURTTB6Z2MXMJDL2NPDSPRTBBM6AD3MENBR7NDGGD3
- USDC contract — CALYVZJOP24GC47CP3WWNSYEACN4ZOFEF7ILZTPCYGVH4DNHORTPEWSU
- [Five public testnet records](https://github.com/manny-uncharted/relay-stellar/tree/main/evidence)

With Node 24+, run `npm ci` then `npm run demo`. Check the USDC record with `npm run verify -- evidence/USDC-trust.json`.

Built for contractor payroll and marketplace operators with Codex assistance. Testnet only, public recipients, unaudited. A new batch can still duplicate an invoice. The optional Varial extension signing path awaits hardware or browser extension testing.
