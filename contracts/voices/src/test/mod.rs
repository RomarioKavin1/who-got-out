extern crate std;

mod proofs;

use proofs::{Fixture, BUYERS, MEMBERS};
use soroban_poseidon::poseidon_hash;
use soroban_sdk::{
    crypto::bn254::Bn254Fr, testutils::Address as _, vec, Address, Bytes, BytesN, Env, Vec, U256,
};

use crate::{
    semaphore,
    tree::{MemberTree, DEPTH, MAX_MEMBERS},
    Error, Proof, Voices, VoicesClient,
};

fn hex<const N: usize>(env: &Env, h: &str) -> BytesN<N> {
    let mut o = [0u8; N];
    for (i, b) in o.iter_mut().enumerate() {
        *b = u8::from_str_radix(&h[2 * i..2 * i + 2], 16).unwrap();
    }
    BytesN::from_array(env, &o)
}

fn number(env: &Env, h: &str) -> U256 {
    U256::from_be_bytes(env, &hex::<32>(env, h).into())
}

struct Test {
    env: Env,
    voices: VoicesClient<'static>,
    entry: BytesN<32>,
}

impl Test {
    /// A coin with the five buyers in `BUYERS`, opened but with nobody joined.
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.cost_estimate().budget().reset_unlimited();
        let voices = VoicesClient::new(&env, &env.register(Voices, ()));
        let entry = voices.open(
            &Bytes::from_slice(&env, b"DEMO"),
            &Address::from_str(&env, proofs::ISSUER),
            &10,
            &20,
            &hex(&env, proofs::BUYER_ROOT),
        );
        Test { env, voices, entry }
    }

    /// The first three buyers joined with the identities the fixtures were proven for.
    fn with_members() -> Self {
        let t = Test::new();
        for (i, member) in MEMBERS.iter().enumerate() {
            assert_eq!(t.join(i, number(&t.env, member)), Ok(true));
        }
        t
    }

    fn join_as(&self, who: &Address, i: usize, paid: i128, back: i128, id: U256) -> Result<bool, Error> {
        let mut path = Vec::new(&self.env);
        for h in BUYERS[i].3 {
            path.push_back(hex(&self.env, h));
        }
        match self.voices.try_join(&self.entry, who, &paid, &back, &path, &id) {
            Ok(under_ten) => Ok(under_ten.unwrap()),
            Err(e) => Err(e.unwrap()),
        }
    }

    fn join(&self, i: usize, id: U256) -> Result<bool, Error> {
        let (who, paid, back, _) = BUYERS[i];
        self.join_as(&Address::from_str(&self.env, who), i, paid, back, id)
    }

    fn post(&self, under_ten: bool, statement: u32, f: &Fixture) -> Result<u32, Error> {
        let e = &self.env;
        let proof = Proof { a: hex(e, f[2]), b: hex(e, f[3]), c: hex(e, f[4]) };
        let (root, nullifier) = (number(e, f[0]), hex(e, f[1]));
        match self.voices.try_post(&self.entry, &under_ten, &statement, &root, &nullifier, &proof) {
            Ok(count) => Ok(count.unwrap()),
            Err(e) => Err(e.unwrap()),
        }
    }

    fn n(&self, n: u32) -> U256 {
        U256::from_u32(&self.env, n)
    }
}

/// n + the BN254 scalar field order: the same field element, written differently.
fn plus_order(env: &Env, n: &U256) -> U256 {
    n.add(&number(env, "30644e72e131a029b85045b68181585d2833e84879b9709143e1f593f0000001"))
}

mod open {
    use super::*;

    #[test]
    fn id_matches_the_one_computed_off_chain() {
        let t = Test::new();
        assert_eq!(t.entry, hex(&t.env, proofs::ENTRY));
    }

    #[test]
    fn same_data_gives_the_same_entry_and_keeps_its_voices() {
        let t = Test::with_members();
        let e = t.voices.summary(&t.entry).entry;
        assert_eq!(t.voices.open(&e.code, &e.issuer, &10, &20, &e.buyer_root), t.entry);
        assert_eq!(t.voices.summary(&t.entry).under_ten.members, 3);
    }

    #[test]
    fn different_data_gives_a_different_entry() {
        let t = Test::new();
        let e = t.voices.summary(&t.entry).entry;
        let wrong_root = BytesN::from_array(&t.env, &[7; 32]);
        let lower_case = Bytes::from_slice(&t.env, b"demo");
        let somebody = Address::generate(&t.env);
        for id in [
            t.voices.open(&e.code, &e.issuer, &10, &20, &wrong_root),
            t.voices.open(&e.code, &e.issuer, &10, &21, &e.buyer_root),
            t.voices.open(&e.code, &e.issuer, &9, &20, &e.buyer_root),
            t.voices.open(&lower_case, &e.issuer, &10, &20, &e.buyer_root),
            t.voices.open(&e.code, &somebody, &10, &20, &e.buyer_root),
        ] {
            assert_ne!(id, t.entry);
        }
    }

    #[test]
    fn needs_a_forward_range() {
        let t = Test::new();
        let e = t.voices.summary(&t.entry).entry;
        for to in [10, 9] {
            let r = t.voices.try_open(&e.code, &e.issuer, &10, &to, &e.buyer_root);
            assert_eq!(r, Err(Ok(Error::BadRange)));
        }
    }
}

mod join {
    use super::*;

    #[test]
    fn money_figures_decide_the_group() {
        let t = Test::new();
        assert_eq!(t.join(0, t.n(5)), Ok(true)); // paid exactly the minimum, got nothing back
        assert_eq!(t.join(1, t.n(6)), Ok(true)); // one stroop under 10%
        assert_eq!(t.join(3, t.n(7)), Ok(false)); // exactly 10%
        assert_eq!(t.voices.members(&t.entry, &true, &0, &100), vec![&t.env, t.n(5), t.n(6)]);
        assert_eq!(t.voices.members(&t.entry, &true, &1, &1), vec![&t.env, t.n(6)]);
        assert_eq!(t.voices.members(&t.entry, &false, &0, &u32::MAX), vec![&t.env, t.n(7)]);
        assert_eq!(t.voices.members(&t.entry, &false, &9, &1), vec![&t.env]);
    }

    #[test]
    fn refuses_anyone_whose_line_is_not_in_the_tree() {
        let t = Test::new();
        let (who, paid, back, _) = BUYERS[0];
        let buyer = Address::from_str(&t.env, who);
        let stranger = Address::generate(&t.env);
        assert_eq!(t.join_as(&stranger, 0, paid, back, t.n(5)), Err(Error::NotABuyer));
        assert_eq!(t.join_as(&buyer, 0, paid, back + paid, t.n(5)), Err(Error::NotABuyer));
        assert_eq!(t.join_as(&buyer, 0, paid * 2, back, t.n(5)), Err(Error::NotABuyer));
        assert_eq!(t.join_as(&buyer, 1, paid, back, t.n(5)), Err(Error::NotABuyer));
        // another line's path
    }

    #[test]
    fn refuses_small_buyers_and_second_tries() {
        let t = Test::new();
        assert_eq!(t.join(4, t.n(5)), Err(Error::BelowMinimum));
        assert_eq!(t.join(0, t.n(5)), Ok(true));
        assert_eq!(t.join(0, t.n(6)), Err(Error::AlreadyJoined));
    }

    #[test]
    fn an_invalid_identity_cannot_lock_the_group() {
        let t = Test::new();
        let zero = t.n(0);
        for bad in [zero.clone(), plus_order(&t.env, &zero), plus_order(&t.env, &t.n(1))] {
            assert_eq!(t.join(0, bad), Err(Error::BadCommitment));
        }
        assert_eq!(t.join(0, t.n(5)), Ok(true));
        assert_eq!(t.join(1, t.n(6)), Ok(true));
    }

    #[test]
    fn unknown_entries_are_refused() {
        let mut t = Test::new();
        t.entry = BytesN::from_array(&t.env, &[1; 32]);
        assert_eq!(t.join(0, t.n(5)), Err(Error::UnknownEntry));
        assert_eq!(t.voices.try_summary(&t.entry), Err(Ok(Error::UnknownEntry)));
    }

    #[test]
    #[should_panic(expected = "Error(Auth, InvalidAction)")]
    fn needs_the_buyers_signature() {
        let t = Test::new();
        t.env.set_auths(&[]);
        let (who, paid, back, _) = BUYERS[0];
        let buyer = Address::from_str(&t.env, who);
        t.voices.join(&t.entry, &buyer, &paid, &back, &Vec::new(&t.env), &t.n(5));
    }
}

mod post {
    use super::*;

    #[test]
    fn each_member_speaks_once() {
        let t = Test::with_members();
        assert_eq!(t.post(true, 1, &proofs::FIRST), Ok(1));
        assert_eq!(t.post(true, 1, &proofs::FIRST), Err(Error::AlreadyPosted));
        assert_eq!(t.post(true, 2, &proofs::FIRST_AGAIN), Err(Error::AlreadyPosted));
        assert_eq!(t.post(true, 3, &proofs::SECOND), Ok(1));
        let s = t.voices.summary(&t.entry);
        assert_eq!((s.under_ten.members, s.under_ten.voices), (3, vec![&t.env, 1, 0, 1]));
        assert_eq!((s.ten_or_more.members, s.ten_or_more.voices), (0, vec![&t.env, 0, 0, 0]));
    }

    #[test]
    fn needs_no_signature() {
        let t = Test::with_members();
        t.env.set_auths(&[]);
        assert_eq!(t.post(true, 1, &proofs::FIRST), Ok(1));
    }

    #[test]
    fn a_proof_made_before_someone_joined_still_counts() {
        let t = Test::with_members();
        t.env.as_contract(&t.voices.address, || {
            let key = crate::Key::Tree(t.entry.clone(), true);
            let mut members: MemberTree = t.env.storage().persistent().get(&key).unwrap();
            members.insert(&t.env, U256::from_u32(&t.env, 5));
            t.env.storage().persistent().set(&key, &members);
        });
        assert_eq!(t.post(true, 1, &proofs::FIRST), Ok(1));
    }

    #[test]
    fn altered_or_borrowed_proofs_are_refused() {
        let t = Test::with_members();
        assert_eq!(t.post(true, 2, &proofs::FIRST), Err(Error::BadProof)); // changed statement
        assert_eq!(t.post(true, 1, &proofs::OTHER_ENTRY), Err(Error::BadProof));
        assert_eq!(t.post(true, 1, &proofs::OUTSIDER), Err(Error::UnknownRoot)); // made-up group
        assert_eq!(t.post(false, 1, &proofs::FIRST), Err(Error::UnknownRoot)); // other group
        for bad in [0, 4, 257] {
            assert_eq!(t.post(true, bad, &proofs::FIRST), Err(Error::BadStatement));
        }
        let mut swapped = proofs::FIRST;
        swapped[1] = proofs::SECOND[1]; // someone else's nullifier
        assert_eq!(t.post(true, 1, &swapped), Err(Error::BadProof));
        assert_eq!(t.post(true, 1, &proofs::FIRST), Ok(1)); // a refusal doesn't use up the voice
    }

    /// The host would treat n and n + order alike, giving one member two nullifiers.
    #[test]
    fn a_used_nullifier_cannot_be_disguised() {
        let t = Test::with_members();
        assert_eq!(t.post(true, 1, &proofs::FIRST), Ok(1));
        let e = &t.env;
        let f = proofs::FIRST;
        let disguised = semaphore::to_bytes(&plus_order(e, &number(e, f[1])));
        let proof = Proof { a: hex(e, f[2]), b: hex(e, f[3]), c: hex(e, f[4]) };
        let r = t.voices.try_post(&t.entry, &true, &1, &number(e, f[0]), &disguised, &proof);
        assert_eq!(r, Err(Ok(Error::BadProof)));
    }

    /// Identities aren't checked when joining, so buyer 0 can join with the parent of two identities.
    /// If a proof could start below a member, that one buyer could speak as both.
    #[test]
    fn one_buyer_cannot_hide_several_voices_in_one_identity() {
        let t = Test::new();
        assert_eq!(t.join(0, number(&t.env, proofs::HIDDEN_PAIR[0])), Ok(true));
        assert_eq!(t.post(true, 1, &proofs::HIDDEN), Err(Error::UnknownRoot));
        let mut claims_real_root = proofs::HIDDEN;
        claims_real_root[0] = proofs::HIDDEN_PAIR[1];
        assert_eq!(t.post(true, 1, &claims_real_root), Err(Error::BadProof));
    }

    #[test]
    fn a_voice_cannot_be_moved_to_the_other_group() {
        let t = Test::with_members();
        assert_eq!(t.join(3, number(&t.env, proofs::FIRST[0])), Ok(false));
        assert_eq!(t.post(false, 1, &proofs::FIRST), Err(Error::UnknownRoot));
        // Even if the other group did have this root, the proof names its own group.
        t.env.as_contract(&t.voices.address, || {
            let root = crate::Key::Root(t.entry.clone(), false, number(&t.env, proofs::FIRST[0]));
            t.env.storage().persistent().set(&root, &true);
        });
        assert_eq!(t.post(false, 1, &proofs::FIRST), Err(Error::BadProof));
        assert_eq!(t.post(true, 1, &proofs::FIRST), Ok(1));
    }
}

#[test]
fn any_contract_can_ask_whether_a_member_made_a_proof() {
    let t = Test::with_members();
    let e = &t.env;
    let f = &proofs::FIRST;
    let check = |under_ten: bool, message: &BytesN<32>, scope: &BytesN<32>, root: &str| {
        let proof = Proof { a: hex(e, f[2]), b: hex(e, f[3]), c: hex(e, f[4]) };
        t.voices.check(&t.entry, &under_ten, scope, message, &number(e, root), &hex(e, f[1]), &proof)
    };
    let said = semaphore::small_message(e, 1, 1);
    assert!(check(true, &said, &t.entry, f[0]));
    assert!(check(true, &said, &t.entry, f[0])); // records nothing
    assert!(!check(true, &semaphore::small_message(e, 1, 2), &t.entry, f[0]));
    assert!(!check(true, &said, &hex(e, f[1]), f[0]));
    assert!(!check(false, &said, &t.entry, f[0]));
    assert!(!check(true, &said, &t.entry, proofs::OUTSIDER[0]));
}

#[test]
fn a_full_group_takes_nobody_else_and_the_last_join_fits_the_network_limits() {
    let t = Test::new();
    t.env.as_contract(&t.voices.address, || {
        let mut members = MemberTree::new(&t.env);
        members.size = MAX_MEMBERS - 1; // the dearest join: every level has a left-hand neighbour
        t.env.storage().persistent().set(&crate::Key::Tree(t.entry.clone(), true), &members);
    });
    let mut budget = t.env.cost_estimate().budget();
    budget.reset_unlimited();
    assert_eq!(t.join(0, t.n(5)), Ok(true));
    assert!(budget.cpu_instruction_cost() < 100_000_000); // the network allows 400 million
    assert_eq!(t.join(1, t.n(6)), Err(Error::GroupFull));
}

/// The incremental tree must give the same root as hashing the whole group again.
#[test]
fn member_tree_matches_a_full_rebuild() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    let hash = |l: &U256, r: &U256| poseidon_hash::<3, Bn254Fr>(&env, &vec![&env, l.clone(), r.clone()]);
    let mut tree = MemberTree::new(&env);
    let mut members = std::vec::Vec::new();
    for i in 1..=70u32 {
        let member = U256::from_u32(&env, i * 7919);
        members.push(member.clone());
        let root = tree.insert(&env, member);
        let mut level = members.clone();
        let mut empty = U256::from_u32(&env, 0);
        for _ in 0..DEPTH {
            level = level.chunks(2).map(|p| hash(&p[0], p.get(1).unwrap_or(&empty))).collect();
            empty = hash(&empty, &empty);
        }
        assert_eq!((level.len(), &root), (1, &level[0]), "size {i}");
    }
}
