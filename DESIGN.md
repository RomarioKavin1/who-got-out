# Design

Everything visual starts in `packages/ui/src/theme.css`. The website and the extension share it.

- **The idea:** a coin's buyers are a crowd. One circle per account, its area following what they paid, the blue inside what they got back. When someone speaks, everyone who could have said it turns solid, and the speaker disappears among them.
- **The front page is a story you take part in, not a report:** a message, the extension's answer, a buyer you choose to be, a voice you can't place. Figures come after a choice, never before it.
- **A promise is drawn the same way:** a big circle for what you'd spend and one inside it for what they'd pay, areas to scale. The inner one is dashed when asked for, drawn when locked, and blue only once the money is yours.
- **Colour:** one ground (pink, after the "pink sheets" unlisted stocks were quoted on), one ink, one accent. Blue only ever means money that came back, so links, focus and buttons are ink. There's no dark mode.
- **Type:** Familjen Grotesk 700 for headlines and buttons. Atkinson Hyperlegible Next 400 for text, because it keeps 1, I, l, 0 and O apart in Stellar addresses. Both are bundled.
- **Layout:** drawn at 390 px first, then twelve columns from 56rem. Type, spacing and margins scale with `clamp()`.
- **Buttons** are underlined words. No icons, cards, gradients, shadows or rounded boxes.
- **Motion:** the badge arrives after you've had time to read the message, and a crowd's money drains from left to right once. On the front page it waits until you've picked a buyer. With reduced motion both are instant.
