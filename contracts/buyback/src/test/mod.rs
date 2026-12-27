extern crate std;

mod proofs;
#[path = "../../../voices/src/test/proofs.rs"]
#[allow(dead_code)]
mod voices_proofs;

use proofs::{Fixture, BACKER, CONTRACT, SOMEONE_ELSE};
use soroban_sdk::{
    testutils::{Address as _, IssuerFlags, Ledger, StellarAssetContract},
    token::{StellarAssetClient, TokenClient},
    xdr, Address, Bytes, BytesN, Env, Vec, U256,
};
use std::{rc::Rc, str::FromStr};

use crate::{Bought, Buyback, BuybackClient, Error, Proof, Step, DAY, MAX_STAGE};

const HOUR: u64 = 3_600;
const COINS: i128 = 100;
const PRICE: i128 = 50;

type Tried<T> = Result<Result<T, soroban_sdk::ConversionError>, Result<Error, soroban_sdk::InvokeError>>;
/// The contract's own reason for saying no.
fn refusal<T>(r: Tried<T>) -> Error {
    r.err().expect("the contract accepted this").expect("it failed for another reason")
}

fn hex<const N: usize>(env: &Env, h: &str) -> BytesN<N> {
    let mut o = [0u8; N];
    for (i, b) in o.iter_mut().enumerate() {
        *b = u8::from_str_radix(&h[2 * i..2 * i + 2], 16).unwrap();
    }
    BytesN::from_array(env, &o)
}

fn create_account(env: &Env, address: &str) {
    let account_id = xdr::AccountId::from_str(address).unwrap();
    let key = xdr::LedgerKey::Account(xdr::LedgerKeyAccount { account_id: account_id.clone() });
    let account = xdr::AccountEntry {
        account_id,
        balance: 0,
        seq_num: xdr::SequenceNumber(0),
        num_sub_entries: 0,
        inflation_dest: None,
        flags: 0,
        home_domain: Default::default(),
        thresholds: xdr::Thresholds([1; 4]),
        signers: Default::default(),
        ext: xdr::AccountEntryExt::V0,
    };
    let entry = xdr::LedgerEntry {
        last_modified_ledger_seq: 0,
        data: xdr::LedgerEntryData::Account(account),
        ext: xdr::LedgerEntryExt::V0,
    };
    env.host().add_ledger_entry(&Rc::new(key), &Rc::new(entry), None).unwrap();
}

/// A buyer with 100 coins and nothing else, and a backer with 1,000 XLM.
struct Test {
    env: Env,
    contract: BuybackClient<'static>,
    asset: StellarAssetContract,
    coin: TokenClient<'static>,
    xlm: TokenClient<'static>,
    buyer: Address,
    backer: Address,
}

impl Test {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(1_800_000_000);
        let xlm = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
        let asset = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let voices = env.register(voices::Voices, ());
        let at = Address::from_str(&env, CONTRACT);
        env.register_at(&at, Buyback, (&xlm, &voices));
        let (buyer, backer) = (Address::generate(&env), Address::generate(&env));
        StellarAssetClient::new(&env, &xlm).mint(&backer, &1_000);
        StellarAssetClient::new(&env, &asset.address()).mint(&buyer, &COINS);
        Test {
            contract: BuybackClient::new(&env, &at),
            coin: TokenClient::new(&env, &asset.address()),
            xlm: TokenClient::new(&env, &xlm),
            asset,
            buyer,
            backer,
            env,
        }
    }

    fn issuer(&self) -> Address {
        self.asset.issuer().address()
    }

    fn ask(&self) -> u32 {
        self.ask_as(1)
    }

    fn ask_as(&self, id: u32) -> u32 {
        // The code the SDK gives its test coins.
        let code = Bytes::from_slice(&self.env, b"aaa");
        self.contract.ask(&id, &self.buyer, &code, &self.issuer(), &COINS, &PRICE, &DAY, &HOUR, &DAY);
        id
    }

    fn promised() -> (Self, u32) {
        let t = Test::new();
        let id = t.ask();
        t.contract.promise(&id, &t.backer, &None);
        (t, id)
    }

    fn held() -> (Self, u32) {
        let (t, id) = Test::promised();
        t.contract.hand_over(&id);
        (t, id)
    }

    fn wait(&self, seconds: u64) {
        self.env.ledger().with_mut(|l| l.timestamp += seconds);
    }

    /// The issuer freezes the coin in one account or contract.
    fn freeze(&self, who: &Address) {
        self.asset.issuer().set_flag(IssuerFlags::RevocableFlag);
        StellarAssetClient::new(&self.env, &self.coin.address).set_authorized(who, &false);
    }

    fn unfreeze(&self, who: &Address) {
        StellarAssetClient::new(&self.env, &self.coin.address).set_authorized(who, &true);
    }

    /// Coins and XLM: buyer, backer, contract.
    fn balances(&self) -> [(i128, i128); 3] {
        [&self.buyer, &self.backer, &self.contract.address]
            .map(|a| (self.coin.balance(a), self.xlm.balance(a)))
    }

    fn step(&self, id: u32) -> Step {
        self.contract.get(&id).step
    }
}

mod the_deal {
    use super::*;

    #[test]
    fn the_buyer_sells_at_the_promised_price() {
        let t = Test::new();
        let id = t.ask();
        let a = t.contract.get(&id);
        assert_eq!((id, a.step, a.backer, a.deadline), (1, Step::Asked, None, a.asked_at + DAY));
        // Works the coin's address out by itself, and gets the same one as the network.
        assert_eq!(a.coin, t.coin.address);

        t.contract.promise(&id, &t.backer, &None);
        assert_eq!(t.balances(), [(100, 0), (0, 950), (0, 50)]);
        t.contract.hand_over(&id);
        assert_eq!(t.balances(), [(0, 0), (0, 950), (100, 50)]);
        t.contract.sell(&id);
        assert_eq!(t.balances(), [(0, 50), (0, 950), (100, 0)]);
        t.contract.collect(&id);
        assert_eq!(t.balances(), [(0, 50), (100, 950), (0, 0)]);
        assert_eq!(t.step(id), Step::Sold);
    }

    #[test]
    fn the_buyer_can_keep_the_coins_instead() {
        let (t, id) = Test::held();
        t.contract.take_back(&id);
        t.contract.collect(&id);
        assert_eq!(t.balances(), [(100, 0), (0, 1_000), (0, 0)]);
        assert_eq!(refusal(t.contract.try_sell(&id)), Error::WrongStep);
        assert_eq!(refusal(t.contract.try_collect(&id)), Error::WrongStep);
    }

    #[test]
    fn everyone_gets_their_own_back_if_the_buyer_does_nothing() {
        let (t, id) = Test::held();
        t.wait(DAY + 1);
        t.contract.end(&id);
        t.contract.collect(&id);
        assert_eq!(t.balances(), [(100, 0), (0, 1_000), (0, 0)]);
    }

    #[test]
    fn asks_do_not_share_money() {
        let t = Test::new();
        let (first, second) = (t.ask_as(7), t.ask_as(4_000_000_000));
        t.contract.promise(&first, &t.backer, &None);
        t.contract.promise(&second, &t.backer, &None);
        t.contract.hand_over(&first);
        t.contract.sell(&first);
        assert_eq!(t.xlm.balance(&t.contract.address), PRICE);
        assert_eq!(refusal(t.contract.try_sell(&second)), Error::WrongStep);
    }

    /// Asking about a coin nobody has used in a contract yet sets its contract up.
    #[test]
    fn works_for_a_coin_without_a_contract() {
        let t = Test::new();
        for (id, code) in [(1, &b"X"[..]), (2, b"FOUR"), (3, b"FIVES"), (4, b"TWELVELETTER")] {
            let code = Bytes::from_slice(&t.env, code);
            t.contract.ask(&id, &t.buyer, &code, &t.issuer(), &1, &1, &1, &1, &1);
            assert_eq!(TokenClient::new(&t.env, &t.contract.get(&id).coin).decimals(), 7);
        }
    }
}

mod a_frozen_coin {
    use super::*;

    #[test]
    fn frozen_after_the_handover_it_still_pays() {
        let (t, id) = Test::held();
        t.freeze(&t.contract.address);
        t.contract.sell(&id);
        assert_eq!(t.xlm.balance(&t.buyer), PRICE);
        // The backer waits for the coins, but the buyer didn't have to.
        assert!(t.contract.try_collect(&id).is_err());
        t.unfreeze(&t.contract.address);
        t.contract.collect(&id);
        assert_eq!(t.coin.balance(&t.backer), COINS);
    }

    #[test]
    fn taken_back_by_the_issuer_after_the_handover_it_still_pays() {
        let t = Test::new();
        t.asset.issuer().set_flag(IssuerFlags::RevocableFlag);
        t.asset.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
        let admin = StellarAssetClient::new(&t.env, &t.coin.address);
        let id = t.ask();
        t.contract.promise(&id, &t.backer, &None);
        // Holding the coin for the first time after the flag was set makes it possible to claw back.
        t.contract.hand_over(&id);
        admin.clawback(&t.contract.address, &COINS);
        t.contract.sell(&id);
        assert_eq!(t.xlm.balance(&t.buyer), PRICE);
    }

    #[test]
    fn frozen_before_the_handover_it_still_pays() {
        let (t, id) = Test::promised();
        t.freeze(&t.buyer);
        t.contract.hand_over(&id);
        assert!(!t.contract.get(&id).delivered);
        t.contract.sell(&id);
        assert_eq!(t.balances(), [(100, 50), (0, 950), (0, 0)]);
        assert_eq!(refusal(t.contract.try_collect(&id)), Error::WrongStep);
    }

    /// Blocking this contract must not cancel the promise, or let the buyer keep coins that still work.
    #[test]
    fn blocking_the_contract_neither_stops_the_payment_nor_leaves_the_buyer_with_both() {
        let (t, id) = Test::promised();
        t.freeze(&t.contract.address);
        t.contract.hand_over(&id);
        t.contract.sell(&id);
        // The contract couldn't take the coins, so they're gone.
        assert_eq!(t.balances(), [(0, 50), (0, 950), (0, 0)]);
        assert_eq!(refusal(t.contract.try_collect(&id)), Error::WrongStep);
    }

    #[test]
    fn coins_a_blocked_contract_could_not_take_cannot_be_moved_away_first() {
        let (t, id) = Test::promised();
        t.freeze(&t.contract.address);
        t.contract.hand_over(&id);
        t.coin.transfer(&t.buyer, &Address::generate(&t.env), &1);
        assert_eq!(refusal(t.contract.try_sell(&id)), Error::NotEnoughCoins);
        assert_eq!(t.xlm.balance(&t.buyer), 0);
    }

    #[test]
    fn a_blocked_contract_takes_the_coins_once_it_can() {
        let (t, id) = Test::promised();
        t.freeze(&t.contract.address);
        t.contract.hand_over(&id);
        t.unfreeze(&t.contract.address);
        t.contract.sell(&id);
        t.contract.collect(&id);
        assert_eq!(t.balances(), [(0, 50), (100, 950), (0, 0)]);
    }

    /// The same coins can't settle two deals.
    #[test]
    fn a_blocked_contract_does_not_let_coins_be_sold_twice() {
        let t = Test::new();
        let (first, second) = (t.ask_as(1), t.ask_as(2));
        t.contract.promise(&first, &t.backer, &None);
        t.contract.promise(&second, &t.backer, &None);
        t.freeze(&t.contract.address);
        t.contract.hand_over(&first);
        assert_eq!(refusal(t.contract.try_hand_over(&second)), Error::NotEnoughCoins);
        t.contract.sell(&first);
        assert_eq!(refusal(t.contract.try_hand_over(&second)), Error::NotEnoughCoins);
        assert_eq!(t.xlm.balance(&t.buyer), PRICE);
    }

    #[test]
    fn a_freeze_that_ends_does_not_let_the_buyer_keep_both() {
        let (t, id) = Test::promised();
        t.freeze(&t.buyer);
        t.contract.hand_over(&id);
        t.unfreeze(&t.buyer);
        t.contract.sell(&id);
        assert_eq!(t.balances(), [(0, 50), (0, 950), (100, 0)]);
    }

    #[test]
    fn a_freeze_is_no_excuse_for_coins_the_buyer_does_not_have() {
        let (t, id) = Test::promised();
        t.coin.transfer(&t.buyer, &Address::generate(&t.env), &1);
        t.freeze(&t.buyer);
        assert_eq!(refusal(t.contract.try_hand_over(&id)), Error::NotEnoughCoins);

        // Nor for selling them once they're free again.
        let (t, id) = Test::promised();
        t.freeze(&t.buyer);
        t.contract.hand_over(&id);
        t.unfreeze(&t.buyer);
        t.coin.transfer(&t.buyer, &Address::generate(&t.env), &1);
        assert_eq!(refusal(t.contract.try_sell(&id)), Error::NotEnoughCoins);
    }

    #[test]
    fn frozen_coins_can_only_be_sold_once() {
        let t = Test::new();
        let (first, second) = (t.ask_as(1), t.ask_as(2));
        t.contract.promise(&first, &t.backer, &None);
        t.contract.promise(&second, &t.backer, &None);
        t.freeze(&t.buyer);
        t.contract.hand_over(&first);
        assert_eq!(refusal(t.contract.try_hand_over(&second)), Error::NotEnoughCoins);
        t.contract.sell(&first);
        assert_eq!(refusal(t.contract.try_hand_over(&second)), Error::NotEnoughCoins);
        t.unfreeze(&t.buyer);
        assert_eq!(refusal(t.contract.try_hand_over(&second)), Error::NotEnoughCoins);
        assert_eq!(t.xlm.balance(&t.buyer), PRICE);
    }

    #[test]
    fn coins_from_a_deal_that_is_off_can_be_used_again() {
        let t = Test::new();
        let (first, second) = (t.ask_as(1), t.ask_as(2));
        t.contract.promise(&first, &t.backer, &None);
        t.contract.promise(&second, &t.backer, &None);
        t.freeze(&t.buyer);
        t.contract.hand_over(&first);
        t.contract.take_back(&first);
        t.contract.hand_over(&second);
        t.contract.sell(&second);
        assert_eq!(t.xlm.balance(&t.buyer), PRICE);
    }

    /// Where the issuer approves every holder, the buyer could be paid and keep coins that work.
    #[test]
    fn coins_this_contract_may_not_hold_are_refused_before_money_is_locked() {
        let t = Test::new();
        let id = t.ask();
        t.freeze(&t.contract.address);
        assert_eq!(refusal(t.contract.try_promise(&id, &t.backer, &None)), Error::CannotHoldCoin);

        let t = Test::new();
        t.asset.issuer().set_flag(IssuerFlags::RequiredFlag);
        let code = Bytes::from_slice(&t.env, b"aaa");
        let asked = t.contract.try_ask(&1, &t.buyer, &code, &t.issuer(), &1, &1, &1, &1, &1);
        assert_eq!(refusal(asked), Error::CannotHoldCoin);
    }

    #[test]
    fn taken_by_the_issuer_while_frozen_with_the_buyer_it_still_pays() {
        let t = Test::new();
        t.asset.issuer().set_flag(IssuerFlags::RevocableFlag);
        t.asset.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
        // The flag only counts for accounts that first held the coin after it was set.
        let buyer = Address::generate(&t.env);
        let admin = StellarAssetClient::new(&t.env, &t.coin.address);
        admin.mint(&buyer, &COINS);
        let code = Bytes::from_slice(&t.env, b"aaa");
        t.contract.ask(&1, &buyer, &code, &t.issuer(), &COINS, &PRICE, &DAY, &HOUR, &DAY);
        t.contract.promise(&1, &t.backer, &None);
        t.freeze(&buyer);
        t.contract.hand_over(&1);
        admin.clawback(&buyer, &COINS);
        t.contract.sell(&1);
        assert_eq!(t.xlm.balance(&buyer), PRICE);
    }

    #[test]
    fn frozen_coins_do_not_hold_up_the_backers_refund() {
        let (t, id) = Test::held();
        t.freeze(&t.contract.address);
        t.contract.take_back(&id);
        assert_eq!(t.xlm.balance(&t.backer), 1_000);
        t.unfreeze(&t.contract.address);
        t.contract.collect(&id);
        assert_eq!(t.coin.balance(&t.buyer), COINS);
    }

    #[test]
    fn a_buyer_who_kept_frozen_coins_can_still_change_their_mind() {
        let (t, id) = Test::promised();
        t.freeze(&t.buyer);
        t.contract.hand_over(&id);
        t.contract.take_back(&id);
        assert_eq!(t.balances(), [(100, 0), (0, 1_000), (0, 0)]);
    }
}

mod refusals {
    use super::*;

    #[test]
    fn no_step_can_be_skipped_or_repeated() {
        let t = Test::new();
        let id = t.ask();
        let c = &t.contract;
        let expect = |allowed: &str| {
            let refused = |r| refusal(r) == Error::WrongStep;
            assert!(allowed == "hand_over" || refused(c.try_hand_over(&id)));
            assert!(allowed == "sell" || refused(c.try_sell(&id)));
            assert!(allowed == "sell" || refused(c.try_take_back(&id)));
            assert!(allowed == "collect" || refused(c.try_collect(&id)));
        };
        expect("");
        assert_eq!(refusal(c.try_end(&id)), Error::WrongStep);
        c.promise(&id, &t.backer, &None);
        expect("hand_over");
        assert_eq!(refusal(c.try_promise(&id, &t.backer, &None)), Error::WrongStep);
        c.hand_over(&id);
        expect("sell");
        c.sell(&id);
        expect("collect");
        c.collect(&id);
        expect("");
        t.wait(MAX_STAGE);
        assert_eq!(refusal(c.try_end(&id)), Error::WrongStep);
        assert_eq!(t.balances(), [(0, 50), (100, 950), (0, 0)]);
    }

    #[test]
    fn a_question_cannot_be_replaced() {
        let (t, id) = Test::promised();
        let (code, thief) = (Bytes::from_slice(&t.env, b"aaa"), Address::generate(&t.env));
        let again = t.contract.try_ask(&id, &thief, &code, &t.issuer(), &1, &1, &1, &1, &1);
        assert_eq!(refusal(again), Error::NumberTaken);
        assert_eq!(t.contract.get(&id).buyer, t.buyer);
    }

    #[test]
    fn the_backer_cannot_leave_while_the_buyer_has_time() {
        let (t, id) = Test::promised();
        t.wait(HOUR);
        assert_eq!(refusal(t.contract.try_end(&id)), Error::TooEarly);
        t.contract.hand_over(&id); // the last second counts
        t.wait(DAY);
        assert_eq!(refusal(t.contract.try_end(&id)), Error::TooEarly);
        t.contract.sell(&id);
    }

    #[test]
    fn every_step_has_an_end() {
        let t = Test::new();
        let id = t.ask();
        t.wait(DAY + 1);
        assert_eq!(refusal(t.contract.try_promise(&id, &t.backer, &None)), Error::TooLate);
        assert_eq!(t.step(id), Step::Asked);

        let (t, id) = Test::promised();
        t.wait(HOUR + 1);
        assert_eq!(refusal(t.contract.try_hand_over(&id)), Error::TooLate);
        t.contract.end(&id);
        assert_eq!(t.balances(), [(100, 0), (0, 1_000), (0, 0)]);
        assert_eq!(refusal(t.contract.try_collect(&id)), Error::WrongStep);

        let (t, id) = Test::held();
        t.wait(DAY + 1);
        assert_eq!(refusal(t.contract.try_sell(&id)), Error::TooLate);
        t.contract.take_back(&id); // changing their mind late hurts nobody
    }

    /// An answer at the last moment still leaves the buyer all their time.
    #[test]
    fn a_late_answer_does_not_squeeze_the_buyer() {
        let t = Test::new();
        let id = t.ask();
        t.wait(DAY);
        t.contract.promise(&id, &t.backer, &None);
        assert_eq!(t.contract.get(&id).deadline, t.env.ledger().timestamp() + HOUR);
    }

    #[test]
    fn impossible_terms_are_refused() {
        let t = Test::new();
        let code = Bytes::from_slice(&t.env, b"aaa");
        let ask = |coins: i128, price: i128, times: [u64; 3], code: &Bytes, issuer: &Address| {
            let [a, b, s] = times;
            refusal(t.contract.try_ask(&1, &t.buyer, code, issuer, &coins, &price, &a, &b, &s))
        };
        let (ok, long) = ([1, 1, 1], MAX_STAGE + 1);
        for error in [
            ask(0, 1, ok, &code, &t.issuer()),
            ask(1, 0, ok, &code, &t.issuer()),
            ask(1, -1, ok, &code, &t.issuer()),
            ask(1, 1, [0, 1, 1], &code, &t.issuer()),
            ask(1, 1, [1, 0, 1], &code, &t.issuer()),
            ask(1, 1, [1, 1, long], &code, &t.issuer()),
            ask(1, 1, ok, &Bytes::new(&t.env), &t.issuer()),
            ask(1, 1, ok, &Bytes::from_slice(&t.env, b"THIRTEENCHARS"), &t.issuer()),
            // A contract can't issue a Stellar asset, so its address can't pose as an issuer.
            ask(1, 1, ok, &code, &t.contract.address),
        ] {
            assert_eq!(error, Error::BadTerms);
        }
        assert_eq!(refusal(t.contract.try_get(&9)), Error::UnknownAsk);
    }

    #[test]
    fn only_the_right_person_can_take_each_step() {
        let (t, id) = Test::held();
        let signers =
            |t: &Test| -> std::vec::Vec<Address> { t.env.auths().into_iter().map(|(who, _)| who).collect() };
        t.contract.sell(&id);
        assert_eq!(signers(&t), [t.buyer.clone()]);
        let (t, id) = Test::promised();
        t.contract.hand_over(&id);
        assert_eq!(signers(&t), [t.buyer.clone()]);
        t.contract.take_back(&id);
        assert_eq!(signers(&t), [t.buyer.clone()]);
        let id = t.ask_as(2);
        assert_eq!(signers(&t), [t.buyer.clone()]);
        t.contract.promise(&id, &t.backer, &None);
        assert_eq!(signers(&t), [t.backer.clone()]);
        // Nobody signs for these two, so either side can finish without the other.
        t.wait(HOUR + 1);
        t.contract.end(&id);
        assert!(signers(&t).is_empty());
    }
}

mod a_backer_who_bought_it_too {
    use super::*;

    /// The buyer list and members from the Voices tests, with asks 1 and 2 about their coin.
    struct Buyers {
        t: Test,
        backer: Address,
        someone_else: Address,
    }

    fn setup() -> Buyers {
        let t = Test::new();
        let e = &t.env;
        e.cost_estimate().budget().reset_unlimited();
        let voices = e.as_contract(&t.contract.address, || {
            e.storage().instance().get::<_, Address>(&crate::Key::Voices).unwrap()
        });
        let voices = voices::VoicesClient::new(e, &voices);
        let (code, issuer) = (Bytes::from_slice(e, b"DEMO"), Address::from_str(e, voices_proofs::ISSUER));
        assert_eq!(
            refusal(t.contract.try_ask(&1, &t.buyer, &code, &issuer, &1, &1, &1, &1, &1)),
            Error::CannotHoldCoin // nobody has this issuer's account yet
        );
        create_account(e, voices_proofs::ISSUER);
        let entry = voices.open(&code, &issuer, &10, &20, &hex(e, voices_proofs::BUYER_ROOT));
        for (member, (account, paid, back, path)) in voices_proofs::MEMBERS.iter().zip(voices_proofs::BUYERS)
        {
            let path = path.iter().fold(Vec::new(e), |mut v, h| {
                v.push_back(hex(e, h));
                v
            });
            let id = U256::from_be_bytes(e, &hex::<32>(e, member).into());
            voices.join(&entry, &Address::from_str(e, account), &paid, &back, &path, &id);
        }
        for id in [1, 2] {
            t.contract.ask(&id, &t.buyer, &code, &issuer, &COINS, &PRICE, &DAY, &HOUR, &DAY);
        }
        let [backer, someone_else] = [BACKER, SOMEONE_ELSE].map(|a| Address::from_str(e, a));
        Buyers { t, backer, someone_else }
    }

    fn bought(env: &Env, f: &Fixture) -> Bought {
        Bought {
            from_ledger: 10,
            to_ledger: 20,
            buyer_root: hex(env, voices_proofs::BUYER_ROOT),
            under_ten: true,
            root: U256::from_be_bytes(env, &hex::<32>(env, f[0]).into()),
            nullifier: hex(env, f[1]),
            proof: Proof { a: hex(env, f[2]), b: hex(env, f[3]), c: hex(env, f[4]) },
        }
    }

    impl Buyers {
        /// Checked without moving money: these are real account addresses, which the test network
        /// inside the SDK has no balances for.
        fn proven(&self, id: u32, who: &Address, b: Bought) -> Result<crate::Proven, Error> {
            let e = &self.t.env;
            e.as_contract(&self.t.contract.address, || {
                Buyback::proven(e, id, &crate::load(e, id).unwrap(), who, b)
            })
        }
    }

    #[test]
    fn a_verified_buyer_is_recognised_and_counted_as_one_person() {
        let b = setup();
        let e = &b.t.env;
        let first = b.proven(1, &b.backer, bought(e, &proofs::FOR_ASK_1)).unwrap();
        assert_eq!((first.entry, first.under_ten, first.earlier), (hex(e, voices_proofs::ENTRY), true, 0));
        let second = b.proven(2, &b.backer, bought(e, &proofs::FOR_ASK_2)).unwrap();
        assert_eq!((second.nullifier, second.earlier), (first.nullifier.clone(), 1));
        let other = b.proven(2, &b.someone_else, bought(e, &proofs::BY_ANOTHER_BUYER)).unwrap();
        assert_ne!(other.nullifier, first.nullifier);
        assert_eq!(other.earlier, 0);
    }

    /// If a promise and a voice shared a nullifier, anyone could see what the backer had said.
    #[test]
    fn a_promise_does_not_give_away_the_backers_voice() {
        assert_eq!(proofs::FOR_ASK_1[0], voices_proofs::FIRST[0]);
        assert_ne!(proofs::FOR_ASK_1[1], voices_proofs::FIRST[1]);
    }

    #[test]
    fn a_proof_counts_for_nothing_else() {
        let b = setup();
        let e = &b.t.env;
        let good = || bought(e, &proofs::FOR_ASK_1);
        let refused = |r: Result<crate::Proven, Error>| assert_eq!(r, Err(Error::NotProven));
        refused(b.proven(2, &b.backer, good())); // another ask
        refused(b.proven(1, &b.someone_else, good())); // another account
        refused(b.proven(1, &b.backer, Bought { under_ten: false, ..good() })); // the other group
        refused(b.proven(1, &b.backer, Bought { to_ledger: 21, ..good() })); // another buyer list
        refused(b.proven(1, &b.backer, bought(e, &proofs::ABOUT_ANOTHER_LIST)));
        let borrowed = bought(e, &proofs::BY_ANOTHER_BUYER).nullifier;
        refused(b.proven(1, &b.backer, Bought { nullifier: borrowed, ..good() }));
        // A voice from the same buyer isn't a promise.
        refused(b.proven(1, &b.backer, bought(e, &voices_proofs::FIRST)));
        assert!(b.proven(1, &b.backer, good()).is_ok());
    }

    #[test]
    fn a_bad_proof_stops_the_whole_promise() {
        let b = setup();
        let bad = Some(bought(&b.t.env, &proofs::FOR_ASK_2));
        assert_eq!(refusal(b.t.contract.try_promise(&1, &b.t.backer, &bad)), Error::NotProven);
        assert_eq!(b.t.step(1), Step::Asked);
        assert_eq!(b.t.xlm.balance(&b.t.backer), 1_000);
    }
}
