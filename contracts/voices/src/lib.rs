#![no_std]
//! # Voices
//!
//! Lets people who really bought a Stellar asset say what happened to them, without showing which
//! buyer is speaking.
//!
//! 1. Anyone **opens** an entry: the root of a tree listing every buyer of one coin over a ledger
//!    range, rebuilt from public trades. The entry's id is a hash of that data, so nobody owns it,
//!    nobody can change it, and anyone can rebuild the tree to check it.
//! 2. A buyer **joins** with their account's signature. The contract checks their line in the tree and
//!    puts them in one of two groups, by how much of their money came back.
//! 3. A member **posts** one statement with a Semaphore proof. The contract learns the group and the
//!    statement, not the member.
//!
//! There is no admin and no upgrade path. Unaudited: use on testnet.

mod semaphore;
mod tree;
mod vk;

#[cfg(test)]
mod test;

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, Address, Bytes, BytesN, Env, IntoVal,
    Val, Vec, U256,
};

pub use semaphore::Proof;
use tree::MemberTree;

/// A buyer must have paid at least this much to speak: 40 XLM, in stroops.
pub const MIN_PAID: i128 = 40_0000000;

/// Statements: 1 "I couldn't sell", 2 "I had no problem", 3 "It wasn't what it claimed to be".
pub const STATEMENTS: u32 = 3;

// Whatever a call uses lives at least 15 more days, and up to 30 (5-second ledgers). After that the
// network archives it: it isn't lost, but someone has to pay to bring it back.
const TTL_EXTEND_TO: u32 = 518_400;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO / 2;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// No entry has this id.
    UnknownEntry = 1,
    /// `from_ledger` must be below `to_ledger`.
    BadRange = 2,
    /// The account, paid and got-back amounts are not a line in this entry's buyer tree.
    NotABuyer = 3,
    /// This account already joined this entry.
    AlreadyJoined = 4,
    /// The account paid less than `MIN_PAID`.
    BelowMinimum = 5,
    /// The group has 4,096 members.
    GroupFull = 6,
    /// The identity commitment is zero or not a BN254 field element.
    BadCommitment = 7,
    /// The statement is not 1, 2 or 3.
    BadStatement = 8,
    /// The proof was made against a group state this entry's group never had.
    UnknownRoot = 9,
    /// The proof does not match the group, statement and entry.
    BadProof = 10,
    /// This member already posted in this entry.
    AlreadyPosted = 11,
}

/// One coin's buyers over ledgers `from_ledger..to_ledger` (end not included).
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    pub code: Bytes,
    pub issuer: Address,
    pub from_ledger: u32,
    pub to_ledger: u32,
    pub buyer_root: BytesN<32>,
}

#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Group {
    pub members: u32,
    /// How many members made each statement, in statement order.
    pub voices: Vec<u32>,
}

/// Everything a wallet or page needs to show a coin's voices, in one read.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Summary {
    pub entry: Entry,
    /// Buyers who got back less than 10% of what they paid.
    pub under_ten: Group,
    /// Buyers who got back 10% or more.
    pub ten_or_more: Group,
}

// `bool` is true for the "got back under 10%" group throughout.
#[contracttype]
enum Key {
    Entry(BytesN<32>),
    Joined(BytesN<32>, Address),
    Tree(BytesN<32>, bool),
    Member(BytesN<32>, bool, u32),
    Root(BytesN<32>, bool, U256),
    Spent(BytesN<32>, BytesN<32>),
    Voices(BytesN<32>, bool, u32),
}

#[contractevent]
pub struct Opened {
    #[topic]
    pub issuer: Address,
    #[topic]
    pub entry: BytesN<32>,
    pub code: Bytes,
    pub from_ledger: u32,
    pub to_ledger: u32,
    pub buyer_root: BytesN<32>,
}

#[contractevent]
pub struct Joined {
    #[topic]
    pub entry: BytesN<32>,
    pub under_ten: bool,
    pub index: u32,
    pub commitment: U256,
}

#[contractevent]
pub struct Posted {
    #[topic]
    pub entry: BytesN<32>,
    pub under_ten: bool,
    pub statement: u32,
    pub nullifier: BytesN<32>,
}

fn put<V: IntoVal<Env, Val>>(env: &Env, key: &Key, value: &V) {
    let s = env.storage().persistent();
    s.set(key, value);
    s.extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn has(env: &Env, key: &Key) -> bool {
    env.storage().persistent().has(key)
}

/// Keeps something alive that a call only read.
fn keep(env: &Env, key: &Key) {
    env.storage().persistent().extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn load_entry(env: &Env, id: &BytesN<32>) -> Result<Entry, Error> {
    env.storage().persistent().get(&Key::Entry(id.clone())).ok_or(Error::UnknownEntry)
}

fn load_tree(env: &Env, id: &BytesN<32>, under_ten: bool) -> MemberTree {
    let key = Key::Tree(id.clone(), under_ten);
    env.storage().persistent().get(&key).unwrap_or_else(|| MemberTree::new(env))
}

#[contract]
pub struct Voices;

#[contractimpl]
impl Voices {
    /// Publishes a buyer tree and returns its id. Anyone may call this. Opening the same data again
    /// returns the same id and changes nothing.
    pub fn open(
        env: Env,
        code: Bytes,
        issuer: Address,
        from_ledger: u32,
        to_ledger: u32,
        buyer_root: BytesN<32>,
    ) -> Result<BytesN<32>, Error> {
        if from_ledger >= to_ledger {
            return Err(Error::BadRange);
        }
        let subject = tree::subject(&env, &code, &issuer, from_ledger, to_ledger);
        let id = tree::entry_id(&env, &subject, &buyer_root);
        let key = Key::Entry(id.clone());
        if !has(&env, &key) {
            let entry = Entry { code, issuer, from_ledger, to_ledger, buyer_root };
            put(&env, &key, &entry);
            let Entry { code, issuer, buyer_root, .. } = entry;
            Opened { issuer, entry: id.clone(), code, from_ledger, to_ledger, buyer_root }.publish(&env);
        }
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Ok(id)
    }

    /// Adds a buyer's anonymous identity to the group their money figures put them in.
    /// `paid` and `back` are stroops, exactly as in the buyer tree. Returns true for "under 10%".
    ///
    /// Joining is public: it shows that this account joined. Posting is what hides the account.
    pub fn join(
        env: Env,
        entry: BytesN<32>,
        buyer: Address,
        paid: i128,
        back: i128,
        path: Vec<BytesN<32>>,
        commitment: U256,
    ) -> Result<bool, Error> {
        buyer.require_auth();
        // An invalid commitment would make every later insert fail and lock the group for good.
        let c = semaphore::to_bytes(&commitment);
        if c == BytesN::from_array(&env, &[0; 32]) || !semaphore::is_field_element(&c) {
            return Err(Error::BadCommitment);
        }
        let e = load_entry(&env, &entry)?;
        let subject = tree::subject(&env, &e.code, &e.issuer, e.from_ledger, e.to_ledger);
        let leaf = tree::buyer_leaf(&env, &subject, &buyer, paid, back);
        if !tree::is_in_tree(&env, leaf, &path, &e.buyer_root) {
            return Err(Error::NotABuyer);
        }
        if paid < MIN_PAID {
            return Err(Error::BelowMinimum);
        }
        let joined = Key::Joined(entry.clone(), buyer);
        if has(&env, &joined) {
            return Err(Error::AlreadyJoined);
        }

        // Dividing `paid` instead of multiplying `back` can't overflow; amounts are whole stroops,
        // so round up to keep exactly 10% out of the "under 10%" group.
        let under_ten = back < paid / 10 + i128::from(paid % 10 != 0);
        let mut members = load_tree(&env, &entry, under_ten);
        if members.size >= tree::MAX_MEMBERS {
            return Err(Error::GroupFull);
        }
        let index = members.size;
        let root = members.insert(&env, commitment.clone());

        keep(&env, &Key::Entry(entry.clone()));
        put(&env, &joined, &true);
        put(&env, &Key::Member(entry.clone(), under_ten, index), &commitment);
        put(&env, &Key::Tree(entry.clone(), under_ten), &members);
        // Members are never removed, so every past root still holds verified buyers only. Keeping
        // them means someone joining can't break a proof that is on its way.
        put(&env, &Key::Root(entry.clone(), under_ten, root), &true);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Joined { entry, under_ten, index, commitment }.publish(&env);
        Ok(under_ten)
    }

    /// Records one member's statement. Needs no signature and names no account: any account can
    /// submit it and pay the fee. Returns how many members of the group have now said the same.
    pub fn post(
        env: Env,
        entry: BytesN<32>,
        under_ten: bool,
        statement: u32,
        root: U256,
        nullifier: BytesN<32>,
        proof: Proof,
    ) -> Result<u32, Error> {
        if !(1..=STATEMENTS).contains(&statement) {
            return Err(Error::BadStatement);
        }
        let known_root = Key::Root(entry.clone(), under_ten, root.clone());
        if !has(&env, &known_root) {
            return Err(Error::UnknownRoot);
        }
        let spent = Key::Spent(entry.clone(), nullifier.clone());
        if has(&env, &spent) {
            return Err(Error::AlreadyPosted);
        }
        // The group is part of the message, so a proof can never count for the other group.
        let message = semaphore::small_message(&env, under_ten as u8, statement as u8);
        if !semaphore::verify(&env, &semaphore::to_bytes(&root), &nullifier, &message, &entry, &proof) {
            return Err(Error::BadProof);
        }
        keep(&env, &Key::Entry(entry.clone()));
        keep(&env, &known_root);
        put(&env, &spent, &true);
        let key = Key::Voices(entry.clone(), under_ten, statement);
        let count = env.storage().persistent().get(&key).unwrap_or(0u32) + 1;
        put(&env, &key, &count);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Posted { entry, under_ten, statement, nullifier }.publish(&env);
        Ok(count)
    }

    /// True if one member of this group made this proof for exactly this scope and message. It records
    /// nothing, so any contract can ask "is this from a verified buyer?" about its own business. Use a
    /// scope of your own: with the entry's id as the scope, the nullifier would match the member's voice.
    pub fn check(
        env: Env,
        entry: BytesN<32>,
        under_ten: bool,
        scope: BytesN<32>,
        message: BytesN<32>,
        root: U256,
        nullifier: BytesN<32>,
        proof: Proof,
    ) -> bool {
        has(&env, &Key::Root(entry, under_ten, root.clone()))
            && semaphore::verify(&env, &semaphore::to_bytes(&root), &nullifier, &message, &scope, &proof)
    }

    /// The entry, both groups' sizes and what they said.
    pub fn summary(env: Env, entry: BytesN<32>) -> Result<Summary, Error> {
        let group = |under_ten: bool| {
            let mut voices = Vec::new(&env);
            for s in 1..=STATEMENTS {
                let key = Key::Voices(entry.clone(), under_ten, s);
                voices.push_back(env.storage().persistent().get(&key).unwrap_or(0u32));
            }
            Group { members: load_tree(&env, &entry, under_ten).size, voices }
        };
        Ok(Summary { entry: load_entry(&env, &entry)?, under_ten: group(true), ten_or_more: group(false) })
    }

    /// A group's identity commitments in joining order, so a prover can build its Merkle path.
    /// Read at most about 100 at a time: each one is a separate storage read.
    pub fn members(env: Env, entry: BytesN<32>, under_ten: bool, start: u32, limit: u32) -> Vec<U256> {
        let size = load_tree(&env, &entry, under_ten).size;
        let mut out = Vec::new(&env);
        for i in start..size.min(start.saturating_add(limit)) {
            out.push_back(env.storage().persistent().get(&Key::Member(entry.clone(), under_ten, i)).unwrap());
        }
        out
    }

    /// The id `open` would give this data.
    pub fn entry_id(
        env: Env,
        code: Bytes,
        issuer: Address,
        from_ledger: u32,
        to_ledger: u32,
        buyer_root: BytesN<32>,
    ) -> BytesN<32> {
        let subject = tree::subject(&env, &code, &issuer, from_ledger, to_ledger);
        tree::entry_id(&env, &subject, &buyer_root)
    }
}
