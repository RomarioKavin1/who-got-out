//! "Would you buy it back from me?"
//!
//! Someone tells you to buy a coin. You ask them to promise a price for it, on terms you set. If they
//! accept, the contract locks their XLM. You buy the coin, hand it over, and until the time is up you
//! can sell it to them for that price. Nobody has to agree at that point, and freezing the coin
//! doesn't stop the payment.
//!
//! Step by step: `ask` → `promise` → `hand_over` → `sell`, or `take_back`, or `end` once it's too late.
//! There is no owner, no fee and no way to change a deployed contract.
#![no_std]

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype,
    token::{StellarAssetClient, TokenClient},
    xdr::ToXdr,
    Address, Bytes, BytesN, Env, Vec, U256,
};

const DAY: u64 = 86_400;
/// The longest each stage can take: to answer, then to buy and hand over, then to sell.
pub const MAX_STAGE: u64 = 30 * DAY;
/// An ask outlives all three stages, so it can't be archived halfway (5-second ledgers).
const TTL_EXTEND_TO: u32 = 120 * 17_280;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - 17_280;

/// Numbered from 101, so a code can't be mistaken for one of the Voices contract's.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// No ask has this number.
    UnknownAsk = 101,
    /// An amount or a length of time is zero or too long, or this isn't a coin.
    BadTerms = 102,
    /// The ask isn't at the step this call needs.
    WrongStep = 103,
    /// The time for this step is over.
    TooLate = 104,
    /// The buyer still has time, so the money stays locked.
    TooEarly = 105,
    /// The buyer doesn't have all the coins.
    NotEnoughCoins = 106,
    /// The proof isn't from a verified buyer of this coin, for this ask and this account.
    NotProven = 107,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Step {
    /// Waiting for an answer.
    Asked = 0,
    /// The money is locked. The buyer hasn't handed the coins over.
    Promised = 1,
    /// The buyer can take the money.
    Held = 2,
    /// The buyer took the money. The coins are the backer's.
    Sold = 3,
    /// The backer got their money back. The coins are the buyer's.
    Ended = 4,
}

/// Shows that the backer bought the coin too, without showing which buyer they are.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Proven {
    /// The buyer list they're on, in the Voices contract.
    pub entry: BytesN<32>,
    /// True if they got back less than 10% of what they paid.
    pub under_ten: bool,
    /// The same for every promise one buyer makes about one list, so one person can't pose as many.
    pub nullifier: BytesN<32>,
    /// Promises this same buyer made before this one.
    pub earlier: u32,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Ask {
    pub buyer: Address,
    pub code: Bytes,
    pub issuer: Address,
    /// The coin's own contract, worked out from its code and issuer.
    pub coin: Address,
    /// How many coins the buyer wants to be able to sell, and the XLM they'd get for all of them.
    pub coins: i128,
    pub price: i128,
    pub asked_at: u64,
    /// How long the buyer has to hand the coins over once someone promises, and to sell after that.
    pub buy_time: u64,
    pub sell_time: u64,
    pub step: Step,
    /// When the current step runs out.
    pub deadline: u64,
    pub backer: Option<Address>,
    /// Empty, or one. (The SDK can't store an optional struct inside a struct.)
    pub proven: Vec<Proven>,
    /// Whether the contract has the coins. A frozen coin can't move, so it may stay with the buyer.
    pub delivered: bool,
}

/// A Semaphore proof in the Voices contract's encoding.
#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub a: BytesN<64>,
    pub b: BytesN<128>,
    pub c: BytesN<64>,
}

/// What a backer sends to show they bought the coin: which buyer list, and the proof.
#[contracttype]
#[derive(Clone)]
pub struct Bought {
    pub from_ledger: u32,
    pub to_ledger: u32,
    pub buyer_root: BytesN<32>,
    pub under_ten: bool,
    pub root: U256,
    pub nullifier: BytesN<32>,
    pub proof: Proof,
}

/// The two calls this contract makes to Voices.
#[contractclient(name = "VoicesClient")]
pub trait Voices {
    fn entry_id(
        env: Env,
        code: Bytes,
        issuer: Address,
        from_ledger: u32,
        to_ledger: u32,
        buyer_root: BytesN<32>,
    ) -> BytesN<32>;
    #[allow(clippy::too_many_arguments)]
    fn check(
        env: Env,
        entry: BytesN<32>,
        under_ten: bool,
        scope: BytesN<32>,
        message: BytesN<32>,
        root: U256,
        nullifier: BytesN<32>,
        proof: Proof,
    ) -> bool;
}

#[contracttype]
enum Key {
    Xlm,
    Voices,
    Count,
    Ask(u32),
    /// How many promises one anonymous buyer made.
    Promises(BytesN<32>),
}

#[contractevent]
pub struct Asked {
    #[topic]
    pub id: u32,
    #[topic]
    pub issuer: Address,
    pub buyer: Address,
    pub code: Bytes,
    pub coins: i128,
    pub price: i128,
}

/// Published at every step after the first.
#[contractevent]
pub struct Moved {
    #[topic]
    pub id: u32,
    pub step: Step,
}

fn load(env: &Env, id: u32) -> Result<Ask, Error> {
    env.storage().persistent().get(&Key::Ask(id)).ok_or(Error::UnknownAsk)
}

fn save(env: &Env, id: u32, ask: &Ask) {
    let key = Key::Ask(id);
    env.storage().persistent().set(&key, ask);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Saves first, then the caller moves money: a call that comes back in finds the step already taken.
fn advance(env: &Env, id: u32, ask: &mut Ask, step: Step, time: u64) {
    ask.step = step;
    ask.deadline = env.ledger().timestamp() + time;
    save(env, id, ask);
    Moved { id, step }.publish(env);
}

fn xlm(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &env.storage().instance().get::<_, Address>(&Key::Xlm).unwrap())
}

/// The coin's own contract, set up now if nobody has done that yet. Working the address out here means
/// an ask can't name a lookalike contract.
fn coin_contract(env: &Env, code: &Bytes, issuer: &Address) -> Result<Address, Error> {
    let issuer = issuer.to_xdr(env);
    // An account's XDR ends in its AccountID: 4 bytes of key type and the 32-byte key.
    if issuer.len() != 44 || code.is_empty() || code.len() > 12 {
        return Err(Error::BadTerms);
    }
    let (kind, width) = if code.len() <= 4 { (1u32, 4) } else { (2u32, 12) };
    let mut asset = Bytes::from_array(env, &kind.to_be_bytes());
    asset.append(code);
    for _ in code.len()..width {
        asset.push_back(0);
    }
    asset.append(&issuer.slice(8..));
    let deployer = env.deployer().with_stellar_asset(asset);
    let address = deployer.deployed_address();
    if !address.exists() {
        deployer.deploy();
    }
    Ok(address)
}

/// Takes the coins from the buyer. Returns false if the issuer has frozen them: then they can't move,
/// the buyer still has them, and the promise stands.
fn deliver(env: &Env, ask: &Ask) -> Result<bool, Error> {
    let (coin, here) = (TokenClient::new(env, &ask.coin), env.current_contract_address());
    if coin.balance(&ask.buyer) < ask.coins {
        return Err(Error::NotEnoughCoins);
    }
    let issued = StellarAssetClient::new(env, &ask.coin);
    let free = issued.authorized(&ask.buyer) && issued.authorized(&here);
    if free {
        coin.transfer(&ask.buyer, &here, &ask.coins);
    }
    Ok(free)
}

#[contract]
pub struct Buyback;

#[contractimpl]
impl Buyback {
    pub fn __constructor(env: Env, xlm: Address, voices: Address) {
        env.storage().instance().set(&Key::Xlm, &xlm);
        env.storage().instance().set(&Key::Voices, &voices);
    }

    /// The buyer asks: would you pay `price` (stroops) for `coins` of this coin? Times are in seconds,
    /// and each starts when the step before it ends, so nobody can answer late to leave the buyer
    /// without time. Returns the ask's number, to send to whoever recommended the coin.
    #[allow(clippy::too_many_arguments)]
    pub fn ask(
        env: Env,
        buyer: Address,
        code: Bytes,
        issuer: Address,
        coins: i128,
        price: i128,
        answer_time: u64,
        buy_time: u64,
        sell_time: u64,
    ) -> Result<u32, Error> {
        buyer.require_auth();
        let good_time = |t: u64| (1..=MAX_STAGE).contains(&t);
        if coins <= 0
            || price <= 0
            || !good_time(answer_time)
            || !good_time(buy_time)
            || !good_time(sell_time)
        {
            return Err(Error::BadTerms);
        }
        let coin = coin_contract(&env, &code, &issuer)?;
        let id: u32 = env.storage().instance().get(&Key::Count).unwrap_or(0) + 1;
        env.storage().instance().set(&Key::Count, &id);
        let now = env.ledger().timestamp();
        let ask = Ask {
            buyer,
            code,
            issuer,
            coin,
            coins,
            price,
            asked_at: now,
            buy_time,
            sell_time,
            step: Step::Asked,
            deadline: now + answer_time,
            backer: None,
            proven: Vec::new(&env),
            delivered: false,
        };
        save(&env, id, &ask);
        let Ask { buyer, code, issuer, .. } = ask;
        Asked { id, issuer, buyer, code, coins, price }.publish(&env);
        Ok(id)
    }

    /// Someone accepts the buyer's terms, exactly as asked, and their XLM is locked. With `bought`,
    /// they also prove they bought this coin themselves.
    pub fn promise(env: Env, id: u32, backer: Address, bought: Option<Bought>) -> Result<(), Error> {
        backer.require_auth();
        let mut ask = load(&env, id)?;
        if ask.step != Step::Asked {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() > ask.deadline {
            return Err(Error::TooLate);
        }
        if let Some(b) = bought {
            let proven = Self::proven(&env, id, &ask, &backer, b)?;
            ask.proven.push_back(proven);
        }
        ask.backer = Some(backer.clone());
        let buy_time = ask.buy_time;
        advance(&env, id, &mut ask, Step::Promised, buy_time);
        xlm(&env).transfer(&backer, &env.current_contract_address(), &ask.price);
        Ok(())
    }

    /// The buyer hands the coins over. From now on they can sell. If the issuer has frozen the coins,
    /// it's enough that the buyer has them.
    pub fn hand_over(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        ask.buyer.require_auth();
        if ask.step != Step::Promised {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() > ask.deadline {
            return Err(Error::TooLate);
        }
        ask.delivered = deliver(&env, &ask)?;
        let sell_time = ask.sell_time;
        advance(&env, id, &mut ask, Step::Held, sell_time);
        Ok(())
    }

    /// The buyer takes the locked XLM, and the coins become the backer's. Coins the contract already
    /// has aren't touched here, so nothing the issuer does to them can stop this.
    pub fn sell(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        ask.buyer.require_auth();
        if ask.step != Step::Held {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() > ask.deadline {
            return Err(Error::TooLate);
        }
        if !ask.delivered {
            // They were frozen before. If they aren't any more, the buyer can't keep them.
            ask.delivered = deliver(&env, &ask)?;
        }
        advance(&env, id, &mut ask, Step::Sold, 0);
        xlm(&env).transfer(&env.current_contract_address(), &ask.buyer, &ask.price);
        Ok(())
    }

    /// The buyer changes their mind and keeps the coins. The backer gets their money back.
    pub fn take_back(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        ask.buyer.require_auth();
        if ask.step != Step::Held {
            return Err(Error::WrongStep);
        }
        let delivered = core::mem::replace(&mut ask.delivered, false);
        advance(&env, id, &mut ask, Step::Ended, 0);
        let here = env.current_contract_address();
        xlm(&env).transfer(&here, &ask.backer.unwrap(), &ask.price);
        if delivered {
            TokenClient::new(&env, &ask.coin).transfer(&here, &ask.buyer, &ask.coins);
        }
        Ok(())
    }

    /// Once the buyer's time is up, sends the money back to the backer. Anyone may call this.
    pub fn end(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        if ask.step != Step::Promised && ask.step != Step::Held {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() <= ask.deadline {
            return Err(Error::TooEarly);
        }
        advance(&env, id, &mut ask, Step::Ended, 0);
        xlm(&env).transfer(&env.current_contract_address(), &ask.backer.unwrap(), &ask.price);
        Ok(())
    }

    /// Sends the coins to whoever they now belong to: the backer after a sale, otherwise the buyer.
    /// Separate from the money, so a frozen coin can't hold it up. Anyone may call this.
    pub fn collect(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        let owner = match ask.step {
            Step::Sold => ask.backer.clone().unwrap(),
            Step::Ended => ask.buyer.clone(),
            _ => return Err(Error::WrongStep),
        };
        if !ask.delivered {
            return Err(Error::WrongStep);
        }
        ask.delivered = false;
        save(&env, id, &ask);
        TokenClient::new(&env, &ask.coin).transfer(&env.current_contract_address(), &owner, &ask.coins);
        Ok(())
    }

    pub fn get(env: Env, id: u32) -> Result<Ask, Error> {
        load(&env, id)
    }
}

impl Buyback {
    /// The proof's message names this contract, the ask and the backer, so it can't be copied to
    /// another promise. Its scope is the buyer list but not the entry id itself, which is the scope
    /// of anonymous voices: sharing it would show what this buyer had said.
    fn proven(env: &Env, id: u32, ask: &Ask, backer: &Address, b: Bought) -> Result<Proven, Error> {
        let voices =
            VoicesClient::new(env, &env.storage().instance().get::<_, Address>(&Key::Voices).unwrap());
        let entry = voices.entry_id(&ask.code, &ask.issuer, &b.from_ledger, &b.to_ledger, &b.buyer_root);
        let here = env.current_contract_address();
        let hash = |b: Bytes| env.crypto().sha256(&b).to_bytes();
        let scope = hash((here.clone(), entry.clone()).to_xdr(env));
        let message = hash((here, id, backer.clone()).to_xdr(env));
        if !voices.check(&entry, &b.under_ten, &scope, &message, &b.root, &b.nullifier, &b.proof) {
            return Err(Error::NotProven);
        }
        let key = Key::Promises(b.nullifier.clone());
        let earlier: u32 = env.storage().persistent().get(&key).unwrap_or(0);
        env.storage().persistent().set(&key, &(earlier + 1));
        env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
        Ok(Proven { entry, under_ten: b.under_ten, nullifier: b.nullifier, earlier })
    }
}
