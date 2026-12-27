#![no_std]
use soroban_sdk::{
    contract, contractevent, contractimpl, contracttype, token, Address, BytesN, Env, Vec,
};

#[contracttype]
#[derive(Clone)]
pub struct Row {
    pub recipient: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone)]
pub struct Batch {
    pub rows: Vec<Row>,
    pub paid: u32,
    pub remaining: i128,
    pub refunded: i128,
    pub deadline: u64,
}
type Id = BytesN<32>;
#[soroban_sdk::contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Failure {
    AlreadyPaid = 1,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub owner: Address,
    #[topic]
    pub id: Id,
    #[topic]
    pub index: u32,
    pub recipient: Address,
    pub amount: i128,
}

#[contract]
pub struct Relay;

fn asset(env: &Env) -> token::Client<'_> {
    token::Client::new(
        env,
        &Address::from_str(
            env,
            #[cfg(feature = "usdc")]
            "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
            #[cfg(not(feature = "usdc"))]
            "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        ),
    )
}
fn save(env: &Env, owner: &Address, id: &Id, batch: &Batch) {
    let key = (owner, id);
    let store = env.storage().persistent();
    store.set(&key, batch);
    store.extend_ttl(&key, 120000, 200000);
}
#[contractimpl]
impl Relay {
    pub fn fund(env: Env, owner: Address, id: Id, rows: Vec<Row>, deadline: u64) {
        owner.require_auth();
        let now = env.ledger().timestamp();
        assert!(
            deadline > now && deadline <= now + 604800,
            "invalid deadline"
        );
        assert!(!rows.is_empty() && rows.len() <= 32, "invalid size");
        assert!(
            !env.storage().persistent().has(&(&owner, &id)),
            "duplicate batch"
        );
        let mut total = 0i128;
        for r in rows.iter() {
            assert!(
                r.amount > 0 && r.recipient != env.current_contract_address(),
                "invalid row"
            );
            total = total.checked_add(r.amount).unwrap();
        }
        save(
            &env,
            &owner,
            &id,
            &Batch {
                rows,
                paid: 0,
                remaining: total,
                refunded: 0,
                deadline,
            },
        );
        asset(&env).transfer(&owner, &env.current_contract_address(), &total);
    }

    pub fn get(env: Env, owner: Address, id: Id) -> Batch {
        env.storage().persistent().get(&(owner, id)).unwrap()
    }

    pub fn settle(env: Env, owner: Address, id: Id, index: u32) {
        let mut b = Self::get(env.clone(), owner.clone(), id.clone());
        assert!(env.ledger().timestamp() < b.deadline, "expired");
        let row = b.rows.get(index).unwrap();
        let bit = 1u32 << index;
        if b.paid & bit != 0 {
            soroban_sdk::panic_with_error!(&env, Failure::AlreadyPaid);
        }
        b.paid |= bit;
        b.remaining = b.remaining.checked_sub(row.amount).unwrap();
        save(&env, &owner, &id, &b);
        asset(&env).transfer(&env.current_contract_address(), &row.recipient, &row.amount);
        Paid {
            owner,
            id,
            index,
            recipient: row.recipient,
            amount: row.amount,
        }
        .publish(&env);
    }

    pub fn refund(env: Env, owner: Address, id: Id) {
        owner.require_auth();
        let mut b = Self::get(env.clone(), owner.clone(), id.clone());
        assert!(
            env.ledger().timestamp() >= b.deadline && b.remaining > 0,
            "not refundable"
        );
        b.refunded = b.remaining;
        b.remaining = 0;
        save(&env, &owner, &id, &b);
        asset(&env).transfer(&env.current_contract_address(), &owner, &b.refunded);
    }
}

#[cfg(test)]
mod test;
