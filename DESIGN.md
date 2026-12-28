# Design

Everything visual starts in `packages/ui/src/theme.css`. The website and the extension share it.

- **The idea:** a crowd, and the few who got out of it. Everything is about people and where the money is, so that's what's drawn: people, and money that moves.
- **One thing to do on each screen.** A huge sentence, a picture that answers it, and one main button. Anything longer waits behind "More" or "The details". Warnings that could cost someone money are never hidden there.
- **Colour:** white, near-black ink and one violet. Greys are thinned ink. Violet is whoever got their money back, or whoever could have spoken. A full violet screen means money is being promised, and a full ink screen is something to try. There's no dark mode.
- **The crowd:** one person for each buyer, all the same size, starting with whoever paid most. Those who got their money back turn violet and walk out. Tap anyone to meet them, or use the button to go through them by keyboard.
- **The deal:** you, the contract and them. The money and the coins only move when a real transaction goes through.
- **Transactions are blocks**, joined in the order they landed. Each opens in an explorer.
- **What you'd get back is a bar**, to scale: 100 XLM in, and how much comes out.
- **Type:** Onest, bundled, in 400 and 600.
- **Layout:** drawn at 390 px first. Everything fits down to 320 px.
- **Controls:** square, with words and no icons. No gradients, shadows, glass, emoji or stock pictures.
- **Motion:** the crowd arrives and some walk out, tokens move, blocks land. With reduced motion everything shows its end state, and the front page doesn't type by itself.
