# Voices

A contract that lets verified buyers of a Stellar coin speak without showing which buyer is speaking. It has no owner, so any wallet, launchpad or explorer can use the deployed one. It hasn't been audited, so use it on testnet.

## Read what buyers said

One free call returns everything a page needs. No key or account:

```sh
stellar contract invoke --network testnet --source-account <any account> \
  --id CCMWXP634C2EA7RUVVYUMC4P72FCJG7RBZCXZK4XNTIU4N3FGUZLMZ3Z \
  -- summary --entry <entry id>
```

Or with this repo's client:

```ts
import { VoicesClient } from "@who-got-out/core/chain/client";
import { fromHex } from "@who-got-out/core";

const s = await new VoicesClient(contractId).summary(fromHex(entryId));
s?.underTen;   // buyers who got back under 10%: { members, voices: [couldn't sell, no problem, not as claimed] }
s?.tenOrMore;  // the rest
```

The entry ids of the coins we measured are in [`data/coins.json`](../../data/coins.json).

## Publish a buyer list for another coin

`buildBuyerTree(asset, range, buyers)` in [`buyer-tree.ts`](../../packages/core/src/buyer-tree.ts) builds the tree, and `open` publishes its root. [`scripts/entries.ts`](../../scripts/entries.ts) is a complete example. The contract can't check trades itself, so before you trust an entry, rebuild its list and compare the id.

## Let a buyer join and speak

The simplest way is this repo's client. [`practice.ts`](../../packages/core/src/chain/practice.ts) shows the whole flow. In your own code:

**Join.** The buyer signs `join` with the account they bought with. `path` is their path in the buyer tree, and `commitment` is a new [Semaphore v4](https://docs.semaphore.pse.dev) identity's. Keep the identity in the buyer's browser: it's their voice.

**Post.** Read the group with `members` (up to about 100 at a time) and prove membership with Semaphore's depth-12 circuit:

| | |
|---|---|
| Group tree | Poseidon, always 12 levels, zeros in the empty places. **Semaphore's own `Group` leaves those out, so its root gets `UnknownRoot`.** Use [`memberPath`](../../packages/core/src/chain/proof.ts) |
| Message | `under_ten × 256 + statement` |
| Scope | The entry id, as a number |
| Proof | `a` and `c` are `x ‖ y`; `b` is `x1 ‖ x0 ‖ y1 ‖ y0`. 32 bytes each, big-endian |

Send it from an account that has nothing to do with the buyer.

## Ask from your own contract

`check` answers "did a verified buyer of this coin make this proof?" and records nothing. Choose your own `scope` and `message`. The proof then counts only for that message, and the nullifier is the same whenever one buyer uses one scope, so you can count people. Don't use the entry id as the scope: that's what voices use, and a matching nullifier would show what the buyer said.

[`contracts/buyback`](../buyback/src/lib.rs) is a complete example, and `provePromise` in [`proof.ts`](../../packages/core/src/chain/proof.ts) is the browser's side.

## What to know before relying on it

- **A voice proves a purchase, not honesty.** A seller can buy their own coin from many accounts, join with them and speak. With 4,096 accounts they could also fill a group and lock others out of that entry.
- **A buyer can give their voice away** by joining with someone else's identity. It's still one voice.
- **An entry covers fixed ledgers.** Later buyers need a new entry, which starts with empty groups.
- **Storage is archived when unused.** What a call writes or needs lives 15 to 30 more days. A member's own record isn't extended by other people's posts. Archived records aren't lost and can't be recreated or reused, but someone has to pay to restore them.
- **A proof with points that aren't on the curve** makes the call fail outright rather than return `BadProof`.

Cost when we measured it in the test environment, against the network's limit of 400 million instructions: `post` 31 million, `join` 18 million (36 million for the first in a group).

## Tree format

All SHA-256, with a tag byte first so one kind of hash can't pass as another. `‖` joins bytes; numbers are big-endian.

| | |
|---|---|
| Subject | `2 ‖ xdr(code) ‖ xdr(issuer) ‖ from_ledger u32 ‖ to_ledger u32` |
| Leaf | `0 ‖ subject ‖ xdr(buyer) ‖ paid i128 ‖ back i128` (stroops) |
| Node | `1 ‖ smaller child ‖ larger child` |
| Entry id | `3 ‖ subject ‖ root` |

## Errors

| | | |
|---|---|---|
| 1 | `UnknownEntry` | No entry has this id |
| 2 | `BadRange` | `from_ledger` isn't below `to_ledger` |
| 3 | `NotABuyer` | The account and amounts aren't a line in the tree |
| 4 | `AlreadyJoined` | This account joined before |
| 5 | `BelowMinimum` | It paid less than 40 XLM |
| 6 | `GroupFull` | The group has 4,096 members |
| 7 | `BadCommitment` | The identity isn't a valid field element |
| 8 | `BadStatement` | Not 1, 2 or 3 |
| 9 | `UnknownRoot` | The group never had this root |
| 10 | `BadProof` | The proof doesn't fit the group, statement and entry |
| 11 | `AlreadyPosted` | This member has spoken |

Events: `opened`, `joined` and `posted`, each with the entry id as a topic.
