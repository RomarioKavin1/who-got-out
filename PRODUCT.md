# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
People about to buy a coin on Stellar, often because someone in a chat told them to. And people who already bought one and want to say what happened.

## Product Purpose
Show what a coin's earlier buyers paid and got back, at the moment someone is deciding to buy, let them ask whoever recommended it to lock what they'd pay to buy it back, and let earlier buyers speak without being identified.

## Positioning
The person recommending a coin locks their own money behind it, or visibly doesn't. A buyer proves on-chain that they bought, then speaks from an unrelated account. The contract knows a real buyer is speaking and can't tell which one.

## Operating Context
A website, a browser extension that puts a badge beside coins on any page, and two contracts on Stellar's test network.

## Capabilities and Constraints
- Money figures are real mainnet trades. Voices and buybacks run on testnet with test money, and no buyer of a real coin has spoken yet.
- Facts, never verdicts: the words "safe" and "scam" don't appear.
- The extension reads pages on the device and sends only the coin ids and issuer addresses it finds, never the rest of the text or the page's address.
- No invented data. Test data is real testnet data, and labelled.

## Evidence on Hand
Measured coins in `data/coins.json`, their buyers in `data/buyers`, and one anonymous voice in a test crowd in `data/example.json`.

## Accessibility & Inclusion
Everything works with a keyboard and a screen reader, at phone width, and with reduced motion.
