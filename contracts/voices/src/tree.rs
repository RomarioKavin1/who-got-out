//! The two Merkle trees this contract deals with.
//!
//! * The **buyer tree** (SHA-256) is built off-chain from public trades. The contract only checks paths.
//! * The **member tree** (Poseidon, as in Semaphore) is kept on-chain, one per outcome group.

use soroban_poseidon::poseidon_hash;
use soroban_sdk::{
    contracttype, crypto::bn254::Bn254Fr, vec, xdr::ToXdr, Address, Bytes, BytesN, Env, Vec, U256,
};

/// Every member sits at this depth, the most the circuit allows, whatever the group's size.
pub const DEPTH: u32 = 12;
pub const MAX_MEMBERS: u32 = 1 << DEPTH;

// First byte of every SHA-256 preimage. Distinct tags stop one kind of hash passing as another.
const TAG_LEAF: u8 = 0;
const TAG_NODE: u8 = 1;
const TAG_SUBJECT: u8 = 2;
const TAG_ENTRY: u8 = 3;

fn sha256(env: &Env, b: &Bytes) -> BytesN<32> {
    env.crypto().sha256(b).to_bytes()
}

/// What a buyer tree is about: one coin over ledgers `from..to` (`to` not included).
pub fn subject(env: &Env, code: &Bytes, issuer: &Address, from: u32, to: u32) -> BytesN<32> {
    let mut b = Bytes::from_array(env, &[TAG_SUBJECT]);
    b.append(&code.clone().to_xdr(env));
    b.append(&issuer.clone().to_xdr(env));
    b.extend_from_array(&from.to_be_bytes());
    b.extend_from_array(&to.to_be_bytes());
    sha256(env, &b)
}

/// An entry's id commits to its data, so a wrong tree can never take a right tree's id.
pub fn entry_id(env: &Env, subject: &BytesN<32>, buyer_root: &BytesN<32>) -> BytesN<32> {
    let mut b = Bytes::from_array(env, &[TAG_ENTRY]);
    b.append(&subject.clone().into());
    b.append(&buyer_root.clone().into());
    sha256(env, &b)
}

/// One buyer's line: account, XLM paid and XLM got back, both in stroops.
pub fn buyer_leaf(env: &Env, subject: &BytesN<32>, buyer: &Address, paid: i128, back: i128) -> BytesN<32> {
    let mut b = Bytes::from_array(env, &[TAG_LEAF]);
    b.append(&subject.clone().into());
    b.append(&buyer.clone().to_xdr(env));
    b.extend_from_array(&paid.to_be_bytes());
    b.extend_from_array(&back.to_be_bytes());
    sha256(env, &b)
}

/// Parent of two nodes. Children are sorted, so a path needs no left/right flags.
pub fn buyer_node(env: &Env, a: &BytesN<32>, b: &BytesN<32>) -> BytesN<32> {
    let (l, r) = if a < b { (a, b) } else { (b, a) };
    let mut x = Bytes::from_array(env, &[TAG_NODE]);
    x.append(&l.clone().into());
    x.append(&r.clone().into());
    sha256(env, &x)
}

pub fn is_in_tree(env: &Env, leaf: BytesN<32>, path: &Vec<BytesN<32>>, root: &BytesN<32>) -> bool {
    path.iter().fold(leaf, |node, sibling| buyer_node(env, &node, &sibling)) == *root
}

/// The members of one group, always hashed up to the full `DEPTH` with zeros in the empty places.
///
/// Semaphore's own tree (LeanIMT) skips empty places, so its paths can be shorter than the circuit
/// allows. Here that would be a hole: identities aren't checked when joining, so a buyer could join
/// with the root of a private tree and use the spare levels to speak as everyone in it. With every
/// member at the circuit's full depth, there are no spare levels.
///
/// `side` keeps the last left-hand node of each level, so adding a member costs one hash per level
/// instead of rebuilding the group.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct MemberTree {
    pub size: u32,
    pub side: Vec<U256>,
    /// The root of an empty tree of each height below `DEPTH`.
    pub empty: Vec<U256>,
}

impl MemberTree {
    pub fn new(env: &Env) -> Self {
        let mut empty = Vec::new(env);
        let mut node = U256::from_u32(env, 0);
        for _ in 0..DEPTH {
            empty.push_back(node.clone());
            node = member_node(env, node.clone(), node);
        }
        MemberTree { size: 0, side: empty.clone(), empty }
    }

    /// Adds a member and returns the new root. The caller checks `MAX_MEMBERS`.
    pub fn insert(&mut self, env: &Env, member: U256) -> U256 {
        let index = self.size;
        let mut node = member;
        for level in 0..DEPTH {
            node = if (index >> level) & 1 == 1 {
                member_node(env, self.side.get_unchecked(level), node)
            } else {
                self.side.set(level, node.clone());
                member_node(env, node, self.empty.get_unchecked(level))
            };
        }
        self.size = index + 1;
        node
    }
}

fn member_node(env: &Env, left: U256, right: U256) -> U256 {
    poseidon_hash::<3, Bn254Fr>(env, &vec![env, left, right])
}
