# Who Got Out

**Someone tells you to buy a Stellar coin. See what happened to everyone who bought it before you, then ask them: "Would you buy it back from me at half price?"**

Anyone can issue a coin on Stellar and call it anything. We measured 48 recent ones where, early on, a single account took in at least 90% of the money. **5,680 different accounts paid 15.8 million XLM for them, and got 1.2% of it back so far.** Most of those buyers haven't sold, which counts as nothing back. If you had bought one of these coins on 27 December 2026 and sold it straight back, the middle one would have returned about 25 XLM of every 100. We picked coins where few early buyers had resold, so this isn't what happens to every coin.

**Live: <https://who-got-out.vercel.app>**. The buyback and the anonymous voices run there on testnet, with no wallet, key or sign-up.

![The front page of Who Got Out](docs/front-page.png)

**1. See who got out.** Paste the message, or let the browser extension read the page. It finds the coin and puts the answer beside it: `XMAS: 7 of 441 buyers got their money back so far`. Open it to see every buyer as a person, with the few who got their money back walking out, and what you'd have left if you bought right now and sold straight back.

**2. Ask them to buy it back.** Whoever told you to buy locks their own XLM in a Soroban contract, on your terms, or they don't. If they do, you can sell them the coin at that price until the time is up. The issuer can't stop the payment by freezing the coin you handed over.

**What makes that believable is a proof.** The person answering can show that they bought the coin too, and earlier buyers can say what happened to them, without revealing which buyer they are. The contract checks a zero-knowledge proof using the BN254 and Poseidon functions Stellar added in 2026 (Protocol 25). Without those, some server would have to vouch for each buyer, and it would know who said what. The Buyback contract asks the Voices contract to check the proof, and any other contract can make the same call.

**What already exists:** Blockaid (inside LOBSTR and Varial) and StellarExpert put warning labels on coins, and tools on other chains, such as Solana, show profit per wallet. On Stellar, we found nothing that shows what a coin's buyers paid and got back, lets those buyers speak, or holds the person recommending a coin to a price.

**Who could use it:** a wallet or explorer can show the same line where people add a coin, and read what buyers said with [one free call](contracts/voices/README.md).

## How to run

To look without installing anything, open <https://who-got-out.vercel.app>. To run it yourself:

You need [Node](https://nodejs.org) 22.12 or newer and an internet connection. (Below 22.22, npm warns about one package. It still builds and runs.) No account, wallet or key.

```sh
npm install && npm start
```

Then open <http://localhost:5173>. If that port is taken, run `npm run preview -w @who-got-out/web -- --port 5197` instead, and use 5197 in the links below too.

**In two minutes:** open [Buyback](http://localhost:5173/ask) and press *Ask on-chain*. Wait up to a minute for *Lock 50 XLM, and prove they bought it too*, and press it. Then buy, hand over, *Freeze the coins* and sell. You're paid 50 test XLM although the coin is frozen, and every transaction appears as a block you can open in an explorer.

Where else to look:

1. **[The front page](http://localhost:5173)**. Type a coin or paste a message, and watch who gets out. Tap anyone to see what they paid, got back and still hold. *Check it on-chain* recounts the trades in your browser and compares the result with the contract. Then scroll down and play the whole buyback in place.
2. **[Would you buy it back?](http://localhost:5173/ask)** (about 2 minutes). Play both sides, or send the link to someone else's browser. Lock the money with a proof, buy the coin, hand it over, freeze it as the seller, and get paid anyway. Try to take the locked money out early.
3. **[Be a buyer](http://localhost:5173/try)** (about 2 minutes). Your browser issues a new coin, eight buyers buy it, and you speak as one of them. Before you start, try to work out which buyer said “I couldn't sell”. Then try to cheat, four ways. Every step is a real testnet transaction with a link.
4. **[GREENLIGHT](http://localhost:5173/coin/GREENLIGHT-GBYADV6UIZCFKRIY2WBNRYQXVPB77WDXW7N6L7ADKVYSPMA357VTGXLM)**, a real mainnet coin: its buyers, what 100 XLM would leave you with today, and a place for its buyers to speak. *Copy a reply* gives you something to paste back.

**The extension:** download it from the front page, or use the folder `npm start` builds. In Chrome, Brave or Edge, open `chrome://extensions`, turn on Developer mode, choose *Load unpacked* and pick `apps/extension/dist`. Then visit [a coin's page on StellarExpert](https://stellar.expert/explorer/public/asset/GREENLIGHT-GBYADV6UIZCFKRIY2WBNRYQXVPB77WDXW7N6L7ADKVYSPMA357VTGXLM).

*Keep an eye on it*, in a coin's details, has the extension check the coin every hour. Its icon shows a number if what you'd get back halves, or the issuer switches on freezing. *Check now* in the popup checks straight away. Most of the time nothing will have changed.

**In the terminal:** `npm run demo` runs the whole story on testnet in two to three minutes and prints every transaction.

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

### "Would you buy it back?"

```
you ── ask: coin, how many, price, time limits ──► Buyback contract (testnet)
them ── promise: locks the XLM + optional proof ──►   │  ── check ──► Voices contract
you ── hand_over: the coins ──────────────────────►   │
you ── sell: you get the XLM, whatever happened to the coin
```

- **Your terms, not theirs.** They can only accept what you asked. Each time limit starts when the step before it ends, so answering at the last minute can't leave you without time to buy.
- **A freeze doesn't stop the payment.** Paying you moves only XLM. The coins go to the other person in a separate call. If the issuer freezes the coins before you hand them over, the contract sees that you hold them and can't move them, and that's enough, once. If they're unfrozen before you sell, you have to hand them over. If the issuer blocks the contract instead, or deletes its own account, you're still paid, and the coins are destroyed so that you can't keep both.
- **The proof is for one promise only.** Its message is a hash of the contract, the question and the account. Its scope is the buyer list, so every promise one member makes from that list carries the same code. Anyone can publish a list, so the website rebuilds it from public trades before it says someone bought, and only accepts one that covers every trade up to the question. Otherwise a list could stop just before its buyer sold at a profit. One buyer can still publish several full lists and use each once, so separate promises aren't proof of separate people. That scope is deliberately different from the one voices use. Otherwise a promise would show what that buyer had said anonymously.

| Folder | What's in it |
|---|---|
| `contracts/voices` | The Soroban contract, in Rust: buyer tree, Poseidon member tree, Groth16 verifier |
| `contracts/buyback` | The contract that holds the money, and calls Voices to check a proof |
| `packages/core` | Everything both apps share: counting, buyer tree, coin detection, wording, contract client, proofs |
| `packages/ui` | The crowd, the coin report and voices components, and the theme |
| `apps/web`, `apps/extension` | The website and the extension |
| `scripts` | The demo, and the scripts that measured the coins and published their lists |
| `data` | The measured figures and widely held coins, as the scripts wrote them. `buyers` holds each coin's buyers, and `example.json` the test crowd that one voice came from. `watched.json` lists the candidates, which came from a one-off look at recent trades |

### The contracts

On testnet. Neither has an owner, and neither can be changed.

| | |
|---|---|
| Voices | [`CCMWXP634C2EA7RUVVYUMC4P72FCJG7RBZCXZK4XNTIU4N3FGUZLMZ3Z`](https://stellar.expert/explorer/testnet/contract/CCMWXP634C2EA7RUVVYUMC4P72FCJG7RBZCXZK4XNTIU4N3FGUZLMZ3Z). To use it in your own wallet or site, see [`contracts/voices`](contracts/voices/README.md) |
| Buyback | [`CANIDFZ3YSZUVZX72FUCTXLIG2SLL62FNK6R6DBLGTKF4ZGPL4MYLZA2`](https://stellar.expert/explorer/testnet/contract/CANIDFZ3YSZUVZX72FUCTXLIG2SLL62FNK6R6DBLGTKF4ZGPL4MYLZA2). Its calls and rules are in [`contracts/buyback`](contracts/buyback/README.md) |

One thing differs from standard Semaphore on purpose. Semaphore's group tree skips empty places, which leaves spare levels in the circuit. Since nobody checks an identity when it joins, a buyer could join with the root of a private tree and speak once for everyone in it. This contract fills every group's tree to the circuit's full 12 levels, so one join is one voice. The attack is in the tests: `one_buyer_cannot_hide_several_voices_in_one_identity`.

What Voices can do:

| Function | Who can call it | What it does |
|---|---|---|
| `open(code, issuer, from_ledger, to_ledger, buyer_root)` | Anyone | Publishes a buyer list and returns its id |
| `join(entry, buyer, paid, back, path, commitment)` | A listed buyer who paid at least 40 XLM, signing | Adds their anonymous identity to their group |
| `post(entry, under_ten, statement, root, nullifier, proof)` | Any account | Checks the proof and counts the statement |
| `check(entry, under_ten, scope, message, root, nullifier, proof)` | Read only | For other contracts: did a verified buyer make this proof? |
| `summary(entry)` | Read only | The list, both groups' sizes, and what they said |
| `members(entry, under_ten, start, limit)` | Read only | A group's identities, for building proofs |
| `entry_id(…)` | Read only | The id `open` would return |

Some real transactions:

| | |
|---|---|
| Voices deployed | [`58b1ba0e…`](https://stellar.expert/explorer/testnet/tx/58b1ba0ee230d2d69442f4f3d02b06f4e283d165bdd08ce68a4647547669ef51) |
| Buyback deployed | [`a6497888…`](https://stellar.expert/explorer/testnet/tx/a6497888f86f04e004baa1662c1808f4c28a8cddcdffec3b6fde8641b64fb96a) |
| Someone locks 50 XLM and proves they bought the coin too | [`ac86c021…`](https://stellar.expert/explorer/testnet/tx/ac86c021e7bc9adf1f934a6b1abd9a660a0b2b166f7282d7dc3f547d298d22d2) |
| The buyer hands over 100 coins | [`d21ae760…`](https://stellar.expert/explorer/testnet/tx/d21ae760d3bed220a0dc0089f34957be60b08ec4f476b65651f679994aa7ec2c) |
| The issuer freezes them | [`8a981723…`](https://stellar.expert/explorer/testnet/tx/8a98172390c21e00fd4a8d4d1c4d39b1e1facaa561b0569a59d20c8c9e7d1aee) |
| The buyer sells anyway, and gets 50 XLM | [`3112f7f0…`](https://stellar.expert/explorer/testnet/tx/3112f7f010048a9519fea83366680fa62ca38c0708c5cfdd092dd561c8d8c51f) |
| Another issuer blocks the contract before the handover. The buyer is paid, and the coins are destroyed | [`64497567…`](https://stellar.expert/explorer/testnet/tx/644975675395b94031068c21a597331845780d238ab74ab4aae1e13dc7728c41) |
| Another deletes its account instead. The buyer is still paid | [`d8ff80f5…`](https://stellar.expert/explorer/testnet/tx/d8ff80f5b950b559657a6615d261394105da61ef5cc8397dc78bfe79a085bfc3) |
| A buyer speaks anonymously | [`a8ce8b60…`](https://stellar.expert/explorer/testnet/tx/a8ce8b6024bcf5189b460280c6399e1592d8ce096db65771c1bea260d6306212) |
| Refused: joining without having bought | [`6260262a…`](https://stellar.expert/explorer/testnet/tx/6260262ac33b4c89a722a7adbcaf699cba00912e493e9ac24b877b1a37b38e0e) |
| Refused: lying about how much came back | [`38cb7c4f…`](https://stellar.expert/explorer/testnet/tx/38cb7c4f6646e32510925b8159b11032b3734e7c5f0ccb301f06ce13acc8ac86) |
| Refused: changing what a buyer said | [`ba237dfa…`](https://stellar.expert/explorer/testnet/tx/ba237dfa9d33cccea3606f7806313bced6a43ff5e666a68d6fc3d3318137a38a) |
| Refused: speaking twice | [`ded1b1cf…`](https://stellar.expert/explorer/testnet/tx/ded1b1cf739e4e3a5b1bae405aa8d8e6b2d33135ba82aa9899b47b075adb9f4b) |

### The extension and your privacy

It reads pages on your device, and sends only the coin ids and issuer addresses it finds. For a badge it looks those up in Stellar's public data. If you open the details, it also asks Stellar's exchange for today's price, reads the voices from the test network, and asks the website the coin's issuer names whether it lists the coin. The issuer chooses that website, and it can see that someone asked. On pages about Stellar it also reads that same website's public `stellar.toml`. For coins you ask it to keep an eye on, it reads their public prices and issuer settings every hour. If you tap a buyer or paste your own account address to see what it could get out, that address goes to Stellar's public data server. It never sends the rest of a page's text or its web address, and you can switch its badges off per website.

## Tests

```sh
npm test                 # shared library
npm run test:contract    # both contracts, with real Semaphore proofs (needs Rust)
npx playwright install chromium && npm run test:e2e   # website and extension in a real browser, on live networks
npm run entries          # rebuilds all 48 buyer lists from raw trades and checks them against the contract
```

## What isn't finished, and what it can't do

- **Voices and buybacks are on testnet, with test money.** The contracts haven't been audited. The money figures come from mainnet. With real money, a promise to buy something back can be a regulated financial product, so this would need legal advice first.
- **A question about a real coin uses a test copy of it**, because the real coin isn't on testnet. The website plays the accounts itself. It doesn't connect a wallet for this part.
- **The person answering could be the seller.** They'd keep the difference between what you paid and what they locked. The page says so, and leads with what you could still lose. We don't check whether their account is linked to the seller.
- **Many people will ignore the question.** That shows as "no answer", not as a verdict.
- **The person answering takes a real risk.** If the issuer freezes the coins or blocks the contract, they still pay, and may never get the coins. A buyer working with the issuer could keep them.
- **Some issuers can take coins back.** On those coins (2 of the 48), an issuer can still cancel a promise by taking your coins before the contract has them.
- **No buyer of a real coin has spoken yet.** The voices you'll see are from test coins, and the site says so.
- **A seller can buy their own coin from many accounts and speak as "buyers".** The money comes straight back to them, so the 40 XLM minimum doesn't stop it. It does stop anyone else from speaking for free.
- **Many buyers bought several of these coins.** 1,846 of the 5,680 accounts bought five or more, so some may be bots, or belong to sellers. Don't read accounts as people.
- **The total paid can include a seller's own purchases.** From public trades alone, we can't tell which accounts are theirs.
- **Some of those who got their money back may be sellers.** Across the 48 coins that happened 521 times, and in 55 of them the account had sold more of the coin than it bought. We count only the share it bought.
- **A voice's proof doesn't name the contract or network it was made for**, so it could be replayed on another copy of the contract that has the same list and members. A buyback proof does name its contract. The contracts can't change, so fixing this means deploying a new one.
- **A buyer list covers a fixed period.** Later buyers need a new list, and a real buyer has to sign on the test network.
- **Privacy depends on the crowd.** Joining is public. If only a few have joined, a voice can be guessed. On 32 of the 48 coins, fewer than 10 buyers could ever join the group that got 10% or more back. The site says so before you join. The proof hides a buyer on the public ledger, not from the servers their browser talks to.
- **What you'd get back can be too low for coins sold through several pools in a row.** We count selling back into one pool, or through Stellar's order book.
- **If the person answering deletes their account**, the coins can't be sent back to a buyer who didn't sell in time until that account exists again.
- **A website can tell that the extension is there**, hide its badges or draw fake ones. The popup, from the browser's toolbar, is out of a website's reach.
- **The count ignores order and route.** Money from selling a coin before buying it can count towards the later purchase, and a payment that passes through a coin on its way to another counts as buying it.
- **What someone could get out assumes they sell alone, all at once.** If others sold first, they'd get less, so don't add buyers up. Coins in a pool or already sent elsewhere aren't counted.
- **An issuer can set off or dodge the hourly check** by pulling its offers and putting them back. The check runs only while the browser is open.
- **Horizon keeps about a year of trades.** Older ones aren't counted, and a buyer list can't be rebuilt from Horizon once its trades are older than that.
- **Only trades for XLM on Stellar's own exchange count.** Coins sold for USDC, privately or on Soroban exchanges aren't included. Someone still holding a coin counts as not having got money back.
- **The 48 coins are ones that fit a rule**, listed in [How it works](http://localhost:5173/how#coins). They aren't all such coins, and an honest project could fit the rule too. Other coins are counted live if they have up to 3,000 trades.
- **The extension isn't in a store**, so you load it from the folder.

Who Got Out shows what happened. It doesn't say whether a coin is good, and none of this is financial advice.

## Built with

[Semaphore v4](https://semaphore.pse.dev) for identities, circuits and proving files (unchanged), [soroban-sdk](https://github.com/stellar/rs-soroban-sdk), [rs-soroban-poseidon](https://github.com/stellar/rs-soroban-poseidon), the [Stellar JS SDK](https://github.com/stellar/js-stellar-sdk), React and Vite. MIT licence.
