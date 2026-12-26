# Voices

A contract that lets verified buyers of a Stellar coin speak without showing which buyer is speaking. It has no owner, so any wallet, launchpad or explorer can use the deployed one. It hasn't been audited, so use it on testnet.

## Read what buyers said

One free call returns everything a page needs. No key or account:

```sh
stellar contract invoke --network testnet --source-account <any account> \
  --id CAU4WEBZV2I2V2J32PFI4PX2WGKB2ZF53XHM7YKXZ75ZBB3LRVGHG5RU \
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
