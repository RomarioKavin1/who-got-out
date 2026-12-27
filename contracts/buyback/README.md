# Buyback

"Would you buy it back from me?" The contract behind that question. It holds the XLM of whoever says yes until the buyer has used the promise or the time is up. It has no owner and no fee, and it hasn't been audited, so use it on testnet.

| Call | Who | When | What happens |
|---|---|---|---|
| `ask(id, buyer, code, issuer, coins, price, answer_time, buy_time, sell_time)` | The buyer | Any time | Records the question. `id` is a random number the buyer picks. Each time is in seconds, up to 30 days |
| `promise(id, backer, bought)` | Whoever says yes | Before `answer_time` runs out | Locks `price` XLM. `bought` is an optional proof that they bought the coin too |
| `hand_over(id)` | The buyer | Within `buy_time` of the promise | Takes the coins, unless the issuer stops that. Then holding them is enough for now |
| `sell(id)` | The buyer | Within `sell_time` of handing over | Pays the buyer. The coins become the backer's. Coins the contract couldn't take before must be given up now |
| `take_back(id)` | The buyer | After handing over | Calls it off and returns the XLM to the backer |
| `end(id)` | Anyone | Once the buyer's time is up | Returns the XLM to the backer |
| `collect(id)` | Anyone | After `sell`, `take_back` or `end` | Sends the coins to whoever they now belong to |
| `get(id)` | Read only | | Everything about one question |

The contract works out the coin's own contract address from its code and issuer, so a question can't point to a lookalike.

## The proof

`bought` holds the coin's buyer list (its ledger range and root), the group, and a Semaphore proof. The contract asks [Voices](../voices/README.md) to check it. Both hashes are SHA-256 over the XDR of a vector:

| | |
|---|---|
| Scope | `[this contract, entry id]` |
| Message | `[this contract, id, backer]` |

**Check the list yourself.** The proof shows that someone is on the list, and anyone can publish a list. Before you trust `proven`, rebuild the list from the coin's public trades and compare its id, as `isRealBuyerList` in [`deal.ts`](../../packages/core/src/chain/deal.ts) does.

## Limits

- An issuer can block this contract, or delete its own account, after a promise is made. That doesn't cancel the promise. The buyer is still paid, and because the contract can't take the coins, `sell` destroys them, so the buyer can't keep both. The backer gets nothing for their money.
- Coins frozen in the buyer's account can't be moved, so after a sale they stay there. If they're unfrozen later, the backer can't claim them. So a buyer and an issuer working together can take the payment and keep the coins: freeze, `hand_over`, unfreeze, move them, freeze again, `sell`.
- Where the issuer can claw coins back, it can cancel a promise until the contract has the coins. It blocks the contract so that they stay with the buyer, takes them, and the buyer has nothing left to sell.
- If the issuer claws back coins the contract holds, the buyers are still paid, but there may not be enough coins for every backer.

## Errors

Numbered from 101, so they can't be confused with the Voices contract's.

| | | |
|---|---|---|
| 101 | `UnknownAsk` | No question has this number |
| 102 | `BadTerms` | An amount or time is zero or too long, or this isn't a coin |
| 103 | `WrongStep` | The question isn't at the step this call needs |
| 104 | `TooLate` | The time for this step is over |
| 105 | `TooEarly` | The buyer still has time |
| 106 | `NotEnoughCoins` | The buyer doesn't have all the coins |
| 107 | `NotProven` | The proof isn't from a verified buyer, for this question and account |
| 108 | `NumberTaken` | Another question has this number |
| 109 | `CannotHoldCoin` | The issuer approves holders or has blocked this contract, or its account is gone |

Events: `asked`, then `moved` at every later step, each with the question's number as a topic.
