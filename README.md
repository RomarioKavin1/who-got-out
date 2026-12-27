# Who Got Out

**See what happened to everyone who bought a Stellar coin before you, and what verified buyers say about it.**

Anyone can issue a coin on Stellar and call it anything. We measured 48 recent ones where, early on, a single account took in at least 90% of the money. **5,680 different accounts paid 15.8 million XLM for them, and got 1.2% of it back.** It's all public. An explorer may put a warning label on a coin, but we found nothing that shows what its buyers got back at the moment someone is deciding to buy.

Who Got Out does, in two places:

- **A browser extension** that finds Stellar coins on any page you visit and puts the answer beside them: `GREENLIGHT: 337 buyers got 0.2% of their money back`.
- **A website** where you can look up any coin, check our figures yourself, and speak if you were a buyer.

The buyers' side is the new part. A Soroban contract lets someone **prove they really bought a coin and say what happened, without showing which buyer they are.** It's only possible because of the BN254 and Poseidon functions Stellar added in 2026 (Protocol 25): they let the contract itself check the zero-knowledge proof.

**What already exists:** Blockaid (inside LOBSTR and Varial) and StellarExpert put warning labels on coins, and other projects score them. We found none that shows what a coin's buyers paid and got back, or lets those buyers speak.

**Who could use it:** a wallet or explorer can show the same line where people add a coin, and read what buyers said with [one free call](contracts/voices/README.md).

## How to run

You need [Node](https://nodejs.org) 22.12 or newer and an internet connection. No account, wallet or key.

```sh
npm install && npm start
```

Then open <http://localhost:5173>. Good places to start:

1. **[The front page](http://localhost:5173)**. A message tells you to buy a coin, and the extension's own scanner answers it. Paste any message of your own. Then pick a real buyer to be and see what you'd have got back, and try to work out which buyer is speaking.
2. **[Be a buyer](http://localhost:5173/try)** (about 2 minutes). Your browser issues a new coin, eight buyers buy it, and you speak as one of them. Then try to cheat, four ways. Every step is a real testnet transaction with a link.
3. **[GREENLIGHT](http://localhost:5173/coin/GREENLIGHT-GBYADV6UIZCFKRIY2WBNRYQXVPB77WDXW7N6L7ADKVYSPMA357VTGXLM)**, a real mainnet coin. "Check it myself" recounts its trades in your browser and compares the result with the contract.

**The extension:** download it from the front page, or use the folder `npm start` builds. In Chrome, Brave or Edge, open `chrome://extensions`, turn on Developer mode, choose *Load unpacked* and pick `apps/extension/dist`. Then visit [a coin's page on StellarExpert](https://stellar.expert/explorer/public/asset/GREENLIGHT-GBYADV6UIZCFKRIY2WBNRYQXVPB77WDXW7N6L7ADKVYSPMA357VTGXLM).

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
| `packages/ui` | The crowd, the coin report and voices components, and the theme |
| `apps/web`, `apps/extension` | The website and the extension |
| `scripts` | The demo, and the scripts that measured the coins and published their lists |
| `data` | The measured figures and widely held coins, as the scripts wrote them. `buyers` holds each coin's buyers, and `example.json` the test crowd on the front page. `watched.json` lists the candidates, which came from a one-off look at recent trades |

### The contract

On testnet: [`CAU4WEBZV2I2V2J32PFI4PX2WGKB2ZF53XHM7YKXZ75ZBB3LRVGHG5RU`](https://stellar.expert/explorer/testnet/contract/CAU4WEBZV2I2V2J32PFI4PX2WGKB2ZF53XHM7YKXZ75ZBB3LRVGHG5RU). It has no admin and can't be upgraded. To use it in your own wallet or site, see [`contracts/voices`](contracts/voices/README.md).

One thing differs from standard Semaphore on purpose. Semaphore's group tree skips empty places, which leaves spare levels in the circuit. Since nobody checks an identity when it joins, a buyer could join with the root of a private tree and speak once for everyone in it. This contract fills every group's tree to the circuit's full 12 levels, so one join is one voice. The attack is in the tests: `one_buyer_cannot_hide_several_voices_in_one_identity`.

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
| Contract deployed | [`1ed405e2…`](https://stellar.expert/explorer/testnet/tx/1ed405e2f414d1badb6ba74e6b7557b01251ca539e5512e479184b084f16c8f9) |
| A buyer speaks anonymously | [`bf3ace8e…`](https://stellar.expert/explorer/testnet/tx/bf3ace8e833f2724ec78377a9b25b2769c80f9a3a4d0446520d46a89a91c7fc2) |
| Refused: joining without having bought | [`7f92b83e…`](https://stellar.expert/explorer/testnet/tx/7f92b83e9f53362edd8fb468124f93f532f27e5052aa69c92d2e662a58441625) |
| Refused: lying about how much came back | [`cbdf5aee…`](https://stellar.expert/explorer/testnet/tx/cbdf5aee7035f15348b688a21daf9a8e354c67dcc9765cf74063d1d0bee10f55) |
| Refused: changing what a buyer said | [`30298072…`](https://stellar.expert/explorer/testnet/tx/302980721d32993329f6ab51a84c86c5481da4cad754bf3c008005b6cecc79a0) |
| Refused: speaking twice | [`7f25e8d0…`](https://stellar.expert/explorer/testnet/tx/7f25e8d0d7e9bea0725b8210e60ea6b0a9a43c16d00a7dd4fea690cbd6fcbf04) |

### The extension and your privacy

It reads pages on your device. For a badge it looks up only the coin's public id, from Stellar's public data. If you open the details, it also asks the website the coin's issuer names whether it lists the coin. On pages about Stellar it also reads that same website's public `stellar.toml`. It never sends a page's text or address anywhere, and you can switch its badges off per website.

## Tests

```sh
npm test                 # shared library
npm run test:contract    # contract, with real Semaphore proofs (needs Rust)
npx playwright install chromium && npm run test:e2e   # website and extension in a real browser, on live networks
npm run entries          # rebuilds all 48 buyer lists from raw trades and checks them against the contract
```

## What isn't finished, and what it can't do

- **Voices are on testnet.** The contract hasn't been audited. The money figures come from mainnet.
- **No buyer of a real coin has spoken yet.** The voices you'll see are from test coins, and the site says so.
- **A seller can buy their own coin from many accounts and speak as "buyers".** The money comes straight back to them, so the 40 XLM minimum doesn't stop it. It does stop anyone else from speaking for free.
- **The total paid can include a seller's own purchases.** From public trades alone, we can't tell which accounts are theirs.
- **A buyer list covers a fixed period.** Later buyers need a new list, and a real buyer has to sign on the test network.
- **Privacy depends on the crowd.** Joining is public. If only a few have joined, a voice can be guessed, and the site warns about that below 10 members. The proof hides a buyer on the public ledger, not from the servers their browser talks to.
- **Horizon keeps about a year of trades.** Older ones aren't counted, and a buyer list can't be rebuilt from Horizon once its trades are older than that.
- **Only trades for XLM on Stellar's own exchange count.** Coins sold for USDC, privately or on Soroban exchanges aren't included. Someone still holding a coin counts as not having got money back.
- **The 48 coins are ones that fit a rule**, listed in [How it works](http://localhost:5173/how#coins). They aren't all such coins, and an honest project could fit the rule too. Other coins are counted live if they have up to 3,000 trades.
- **The extension isn't in a store**, so you load it from the folder.

Who Got Out shows what happened. It doesn't say whether a coin is good, and none of this is financial advice.

## Built with

[Semaphore v4](https://semaphore.pse.dev) for identities, circuits and proving files (unchanged), [soroban-sdk](https://github.com/stellar/rs-soroban-sdk), [rs-soroban-poseidon](https://github.com/stellar/rs-soroban-poseidon), the [Stellar JS SDK](https://github.com/stellar/js-stellar-sdk), React and Vite. MIT licence.
