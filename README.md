# Who Got Out

**See what happened to everyone who bought a Stellar coin before you, and what verified buyers say about it.**

Anyone can issue a coin on Stellar and call it anything. We measured 49 recent ones where a single account took in nearly all the money: 5,732 accounts paid 16.25 million XLM, and 1.2% of it came back. That's all public, but nobody shows it at the moment someone is deciding to buy.

Who Got Out does, in two places:

- **A browser extension** that finds Stellar coins on any page you visit and puts the answer beside them: `GoogleBridge: 923 bought, 0.2% back`.
- **A website** where you can look up any coin, check our figures yourself, and speak if you were a buyer.

The buyers' side is the part that didn't exist. A Soroban contract lets someone **prove they really bought a coin and say what happened, without showing which buyer they are.** Paid shills can't join without paying, and a real buyer doesn't have to put their account's name to a complaint.

## How to run

You need [Node](https://nodejs.org) 22.12 or newer and an internet connection. No account, wallet or key.

```sh
npm install && npm start
```

Then open <http://localhost:5173>. Good places to start:

1. **[Try it on testnet](http://localhost:5173/try)** (about 2 minutes). Your browser issues a new coin, five buyers buy it, and you speak as one of them. Then try to cheat, four ways. Every step is a real testnet transaction with a link.
2. **[GoogleBridge](http://localhost:5173/coin/GoogleBridge-GAK4MRTIR4WNVOG7NFLF3XQ2VV2JBT2GU22C5IBU662IDHQPKB2C6OTI)**, a real mainnet coin. "Check it myself" recounts its trades in your browser and compares the result with the contract.

**The extension:** `npm start` also builds it. In Chrome, Brave or Edge, open `chrome://extensions`, turn on Developer mode, choose *Load unpacked* and pick `apps/extension/dist`. Then visit [a coin's page on StellarExpert](https://stellar.expert/explorer/public/asset/GoogleBridge-GAK4MRTIR4WNVOG7NFLF3XQ2VV2JBT2GU22C5IBU662IDHQPKB2C6OTI).

**In the terminal:** `npm run demo` runs the whole story on testnet in about 75 seconds and prints every transaction.

## How it works

```
Stellar mainnet trades ──► count each buyer's money ──► Merkle tree of buyers
     (Horizon)                 (packages/core)                 │ open: anyone
                                                               ▼
buyer's account ── join: signature + Merkle proof ──► Voices contract (testnet)
                                                               ▲
throwaway account ── post: Semaphore zero-knowledge proof ─────┘
```

1. **Count.** For every account that bought the coin with XLM, add up what it paid and what it got back by selling.
2. **Open.** The root of a Merkle tree of those buyers goes into the contract. The entry's id is a hash of its contents, so it has no owner, can't be changed, and anyone can rebuild the tree to check it.
3. **Join.** A buyer signs with the account they bought with. The contract checks their line in the tree and puts their anonymous identity in one of two groups: *got back under 10%*, or *10% or more*.
4. **Speak.** The buyer's browser makes a zero-knowledge proof that *someone in this group* says one of three things: "I couldn't sell", "I had no problem" or "It wasn't what it claimed to be". The contract verifies it using Stellar's BN254 host functions. A new account sends it, so nothing in the transaction points to the buyer. Each member can speak once per entry.

| Folder | What's in it |
|---|---|
| `contracts/voices` | The Soroban contract, in Rust: buyer tree, Poseidon member tree, Groth16 verifier |
| `packages/core` | Everything both apps share: counting, buyer tree, coin detection, wording, contract client, proofs |
| `packages/ui` | The coin report and voices components, and the theme |
| `apps/web`, `apps/extension` | The website and the extension |
| `scripts` | The demo, and the scripts that measured the coins and published their lists |
| `data` | The measured figures and widely held coins, as the scripts wrote them |

### The contract

On testnet: [`CAIOCAA4WSC34JZXP2OYJHIX33MW3B3TRYPUOUTNGGCTFHUL3ZOPYS5E`](https://stellar.expert/explorer/testnet/contract/CAIOCAA4WSC34JZXP2OYJHIX33MW3B3TRYPUOUTNGGCTFHUL3ZOPYS5E). It has no admin and can't be upgraded.

| Function | Who can call it | What it does |
|---|---|---|
| `open(code, issuer, from_ledger, to_ledger, buyer_root)` | Anyone | Publishes a buyer list and returns its id |
| `join(entry, buyer, paid, back, path, commitment)` | A listed buyer who paid at least 40 XLM, signing | Adds their anonymous identity to their group |
| `post(entry, under_ten, statement, root, nullifier, proof)` | Any account | Checks the proof and counts the statement |
| `summary(entry)` | Read only | The list, both groups' sizes, and what they said |
| `members(entry, under_ten, start, limit)` | Read only | A group's identities, for building proofs |
| `entry_id(…)` | Read only | The id `open` would return |

Some real transactions:

| | |
|---|---|
| Contract deployed | [`f81a5301…`](https://stellar.expert/explorer/testnet/tx/f81a530178b7b411ef96383366087d7f6ebb71a7259b63d89bc8bb63f6d708a5) |
| A buyer speaks anonymously | [`a5a0b85d…`](https://stellar.expert/explorer/testnet/tx/a5a0b85df6d86e727ebff0bb318753807038e6adfac22bb96b9529104cba7101) |
| Refused: joining without having bought | [`ae520d38…`](https://stellar.expert/explorer/testnet/tx/ae520d389df37a859a1174904c757f2c981b08bcb3a80e41306294b6b7138ec5) |
| Refused: lying about how much came back | [`56346174…`](https://stellar.expert/explorer/testnet/tx/5634617400d50481ea439ab0caf4e2ee16a630abfd29914b9b227796de5b5a28) |
| Refused: changing what a buyer said | [`e2624260…`](https://stellar.expert/explorer/testnet/tx/e2624260bac5644d7a4cdf9689da89edbc38d314cc27daba92813adbd5378c05) |
| Refused: speaking twice | [`64c2d309…`](https://stellar.expert/explorer/testnet/tx/64c2d30963840a1cebb0855ae340c0efc512bb7ccc107b7ae2090520075a8d1f) |

### The extension and your privacy

It reads pages on your device. The only things it looks up are coins' public ids, from Stellar's public data and the website a coin's issuer names. On pages about Stellar it also reads that same website's public `stellar.toml`. It never sends a page's text or address anywhere, and you can switch its badges off per website.

## Tests

```sh
npm test                 # shared library
npm run test:contract    # contract, with real Semaphore proofs (needs Rust)
npx playwright install chromium && npm run test:e2e   # website and extension in a real browser, on live networks
npm run entries          # rebuilds all 49 buyer lists from raw trades and checks them against the contract
```

## What isn't finished, and what it can't do

- **Voices are on testnet.** The contract hasn't been audited. The money figures come from mainnet.
- **No buyer of a real coin has spoken yet.** The voices you'll see are from test coins, and the site says so.
- **A seller can buy their own coin from many accounts and speak as "buyers".** The 40 XLM minimum makes that cost something, but doesn't prevent it.
- **Privacy depends on the crowd.** Joining is public. If only a few have joined, a voice can be guessed, and the site warns about that below 10 members.
- **Only trades for XLM on Stellar's own exchange count.** Coins sold for USDC, privately or on Soroban exchanges aren't included. Someone still holding a coin counts as not having got money back.
- **The 49 coins are ones that fit a rule**, listed in [How it works](http://localhost:5173/how#coins). They aren't all such coins, and an honest project could fit the rule too. Other coins are counted live if they have up to 3,000 trades.
- **The extension isn't in a store**, so you load it from the folder.

Who Got Out shows what happened. It doesn't say whether a coin is good, and none of this is financial advice.

## Built with

[Semaphore v4](https://semaphore.pse.dev) for identities, circuits and proving files (unchanged), [soroban-sdk](https://github.com/stellar/rs-soroban-sdk), [rs-soroban-poseidon](https://github.com/stellar/rs-soroban-poseidon), the [Stellar JS SDK](https://github.com/stellar/js-stellar-sdk), React and Vite. MIT licence.
