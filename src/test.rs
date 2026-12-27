use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec,
};
#[contract]
struct Stub;
#[contractimpl]
impl Stub {
    pub fn transfer(_env: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        assert!(from != to && amount != 13);
    }
}
#[test]
fn lifecycle() {
    let e = Env::default();
    e.mock_all_auths();
    e.register_at(&asset(&e).address, Stub, ());
    let c = RelayClient::new(&e, &e.register(Relay, ()));
    let owner = Address::generate(&e);
    let id = BytesN::from_array(&e, &[1; 32]);
    let row = |amount| Row {
        amount,
        recipient: Address::generate(&e),
    };
    assert!(c.try_fund(&owner, &id, &vec![&e, row(0)], &100).is_err());
    let rows = vec![&e, row(10), row(13), row(20)];
    c.fund(&owner, &id, &rows, &100);
    assert!(c.try_fund(&owner, &id, &rows, &100).is_err());
    assert!(c.try_refund(&owner, &id).is_err());
    assert!(c.try_settle(&owner, &id, &3).is_err());
    c.settle(&owner, &id, &2);
    assert!(c.try_settle(&owner, &id, &2).is_err());
    assert!(c.try_settle(&owner, &id, &1).is_err());
    let b = c.get(&owner, &id);
    assert_eq!((b.paid, b.remaining), (4, 23));
    e.ledger().set_timestamp(100);
    assert!(c.try_settle(&owner, &id, &0).is_err());
    c.refund(&owner, &id);
    assert!(c.try_refund(&owner, &id).is_err());
    let b = c.get(&owner, &id);
    assert_eq!((b.refunded, b.remaining), (23, 0));
}

#[test]
fn rejects_unauthorized_funding() {
    let e = Env::default();
    e.register_at(&asset(&e).address, Stub, ());
    let c = RelayClient::new(&e, &e.register(Relay, ()));
    let owner = Address::generate(&e);
    let id = BytesN::from_array(&e, &[2; 32]);
    let rows = vec![
        &e,
        Row {
            amount: 1,
            recipient: Address::generate(&e),
        },
    ];
    assert!(c.try_fund(&owner, &id, &rows, &50).is_err());
    assert!(c.try_get(&owner, &id).is_err());
}

#[test]
fn independent_owners_and_high_bit() {
    let e = Env::default();
    e.mock_all_auths();
    e.register_at(&asset(&e).address, Stub, ());
    let c = RelayClient::new(&e, &e.register(Relay, ()));
    let a = Address::generate(&e);
    let b = Address::generate(&e);
    let id = BytesN::from_array(&e, &[3; 32]);
    let mut rows = Vec::new(&e);
    for _ in 0..32 {
        rows.push_back(Row {
            amount: 1,
            recipient: Address::generate(&e),
        });
    }
    c.fund(&a, &id, &rows, &50);
    c.fund(&b, &id, &rows, &50);
    c.settle(&a, &id, &31);
    assert_eq!(c.get(&a, &id).paid, 1 << 31);
    assert_eq!(c.get(&b, &id).paid, 0);
    assert!(c.try_settle(&a, &id, &31).is_err());
    assert_eq!(c.get(&a, &id).remaining, 31);
    rows.push_back(Row {
        amount: 1,
        recipient: Address::generate(&e),
    });
    assert!(c
        .try_fund(&b, &BytesN::from_array(&e, &[4; 32]), &rows, &50)
        .is_err());
}

#[test]
fn conserves_value_across_reordered_and_repeated_attempts() {
    for seed in 1_u32..=16 {
        let e = Env::default();
        e.mock_all_auths();
        e.register_at(&asset(&e).address, Stub, ());
        let c = RelayClient::new(&e, &e.register(Relay, ()));
        let owner = Address::generate(&e);
        let id = BytesN::from_array(&e, &[seed as u8; 32]);
        let mut rows = Vec::new(&e);
        for amount in (1..=8).map(|i| i * 2) {
            rows.push_back(Row {
                amount,
                recipient: Address::generate(&e),
            });
        }
        c.fund(&owner, &id, &rows, &100);
        let mut paid = 0_u32;
        let mut disbursed = 0_i128;
        let mut state = seed;
        for _ in 0..12 {
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            let i = state >> 29;
            let bit = 1 << i;
            let first = paid & bit == 0;
            assert_eq!(c.try_settle(&owner, &id, &i).is_ok(), first);
            if first {
                disbursed += (i as i128 + 1) * 2;
                paid |= bit;
            }
            let b = c.get(&owner, &id);
            assert_eq!((b.paid, b.remaining + disbursed), (paid, 72));
        }
        e.ledger().set_timestamp(100);
        if disbursed < 72 {
            c.refund(&owner, &id);
        }
        let b = c.get(&owner, &id);
        assert_eq!((b.remaining, b.refunded + disbursed), (0, 72));
    }
}
