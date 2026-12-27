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
    /// Another ask already has this number.
    NumberTaken = 108,
    /// This contract can't hold the coin: its issuer decides who may, or no longer exists.
    CannotHoldCoin = 109,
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
    /// The same for every promise one member of one list makes, so they can't pose as several people.
    /// Anyone can publish a list, so rebuild it from public trades before trusting this.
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
    /// Whether the contract has the coins. False if the issuer stopped it from taking them.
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
    Ask(u32),
    /// How many promises one anonymous buyer made.
    Promises(BytesN<32>),
    /// Coins (second address) a buyer (first) still has although they've been handed over or sold.
    Owed(Address, Address),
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

fn owed(env: &Env, ask: &Ask) -> i128 {
    env.storage().persistent().get(&Key::Owed(ask.buyer.clone(), ask.coin.clone())).unwrap_or(0)
}

fn set_owed(env: &Env, ask: &Ask, amount: i128) {
    let key = Key::Owed(ask.buyer.clone(), ask.coin.clone());
    env.storage().persistent().set(&key, &amount);
    env.storage().persistent().extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// False if the issuer has to approve holders or has blocked this contract, and also if the issuer's
/// account is gone: then no contract can hold the coin.
fn can_hold(env: &Env, coin: &Address) -> bool {
    let answer = StellarAssetClient::new(env, coin).try_authorized(&env.current_contract_address());
    matches!(answer, Ok(Ok(true)))
}

/// False if the issuer froze the coins in the buyer's account, so nobody can use them.
fn buyer_can_use(env: &Env, ask: &Ask) -> bool {
    StellarAssetClient::new(env, &ask.coin).authorized(&ask.buyer)
}

/// The deal is off: the backer gets their XLM, and the coins are the buyer's.
fn refund(env: &Env, id: u32, mut ask: Ask) {
    if ask.step == Step::Held && !ask.delivered {
        set_owed(env, &ask, owed(env, &ask) - ask.coins);
    }
    advance(env, id, &mut ask, Step::Ended, 0);
    xlm(env).transfer(&env.current_contract_address(), &ask.backer.unwrap(), &ask.price);
}

fn take_coins(env: &Env, ask: &mut Ask) {
    TokenClient::new(env, &ask.coin).transfer(&ask.buyer, &env.current_contract_address(), &ask.coins);
    ask.delivered = true;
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
    /// without time.
    ///
    /// `id` is a number the buyer picks at random. Counting up instead would make people who ask in
    /// the same few seconds compete for the same number, and all but one of their transactions fail.
    #[allow(clippy::too_many_arguments)]
    pub fn ask(
        env: Env,
        id: u32,
        buyer: Address,
        code: Bytes,
        issuer: Address,
        coins: i128,
        price: i128,
        answer_time: u64,
        buy_time: u64,
        sell_time: u64,
    ) -> Result<(), Error> {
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
        if env.storage().persistent().has(&Key::Ask(id)) {
            return Err(Error::NumberTaken);
        }
        let coin = coin_contract(&env, &code, &issuer)?;
        if !can_hold(&env, &coin) {
            return Err(Error::CannotHoldCoin);
        }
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
        Ok(())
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
        // Checked again here, so whoever locks money knows the coins could reach them today.
        if !can_hold(&env, &ask.coin) {
            return Err(Error::CannotHoldCoin);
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

    /// The buyer hands the coins over. From now on they can sell. If the issuer stops the coins from
    /// getting here, it's enough that the buyer has them, and hasn't already used them for another ask.
    /// Otherwise a seller could cancel anyone's promise by blocking this contract. `sell` settles it.
    pub fn hand_over(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        ask.buyer.require_auth();
        if ask.step != Step::Promised {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() > ask.deadline {
            return Err(Error::TooLate);
        }
        let owed = owed(&env, &ask);
        if TokenClient::new(&env, &ask.coin).balance(&ask.buyer) < owed + ask.coins {
            return Err(Error::NotEnoughCoins);
        }
        if buyer_can_use(&env, &ask) && can_hold(&env, &ask.coin) {
            take_coins(&env, &mut ask);
        } else {
            set_owed(&env, &ask, owed + ask.coins);
        }
        let sell_time = ask.sell_time;
        advance(&env, id, &mut ask, Step::Held, sell_time);
        Ok(())
    }

    /// The buyer takes the locked XLM, and the coins become the backer's. Coins the contract already
    /// has aren't touched here, so nothing the issuer does to them can stop this.
    ///
    /// Coins the contract doesn't have yet must be given up now, so the buyer can't keep both. If the
    /// contract still can't take them, they're destroyed. Only coins frozen in the buyer's account stay
    /// where they are. If they're unfrozen later, the backer can't claim them: that's the backer's risk.
    pub fn sell(env: Env, id: u32) -> Result<(), Error> {
        let mut ask = load(&env, id)?;
        ask.buyer.require_auth();
        if ask.step != Step::Held {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() > ask.deadline {
            return Err(Error::TooLate);
        }
        // No balance check while they're frozen. If any are missing, the issuer took them, or unfroze
        // them for a while so the buyer could move them. We can't tell which, and the buyer is the one
        // this contract protects.
        if !ask.delivered && buyer_can_use(&env, &ask) {
            let owed = owed(&env, &ask);
            let coin = TokenClient::new(&env, &ask.coin);
            if coin.balance(&ask.buyer) < owed {
                return Err(Error::NotEnoughCoins);
            }
            if can_hold(&env, &ask.coin) {
                take_coins(&env, &mut ask);
            } else {
                coin.burn(&ask.buyer, &ask.coins);
            }
            set_owed(&env, &ask, owed - ask.coins);
        }
        advance(&env, id, &mut ask, Step::Sold, 0);
        xlm(&env).transfer(&env.current_contract_address(), &ask.buyer, &ask.price);
        Ok(())
    }

    /// The buyer changes their mind and keeps the coins. The backer gets their money back. `collect`
    /// then returns the coins, separately, so frozen coins can't hold up the backer's money.
    pub fn take_back(env: Env, id: u32) -> Result<(), Error> {
        let ask = load(&env, id)?;
        ask.buyer.require_auth();
        if ask.step != Step::Held {
            return Err(Error::WrongStep);
        }
        refund(&env, id, ask);
        Ok(())
    }

    /// Once the buyer's time is up, sends the money back to the backer. Anyone may call this.
    pub fn end(env: Env, id: u32) -> Result<(), Error> {
        let ask = load(&env, id)?;
        if ask.step != Step::Promised && ask.step != Step::Held {
            return Err(Error::WrongStep);
        }
        if env.ledger().timestamp() <= ask.deadline {
            return Err(Error::TooEarly);
        }
        refund(&env, id, ask);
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
