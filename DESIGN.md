# Design

Everything visual starts in `packages/ui/src/theme.css`. The website and the extension share it.

- **The idea:** the product is a conversation. Someone tells you to buy, the extension answers, you ask them to stand behind it, and a real buyer speaks up. The layout uses the same three shapes everywhere:
  - **Tinted bubble:** what someone else says.
  - **Violet bubble:** what you say.
  - **Outlined card:** what the extension or a contract knows.
- **Colour:** white, near-black ink, and one violet. Greys are thinned ink. Violet means yours: your words, and money that came back to a buyer. Buttons are ink, so they never compete with it. There's no dark mode.
- **The crowd:** one dot for each buyer, starting with whoever paid most. Violet fills a dot by the share that came back. When someone speaks anonymously, everyone who could have said it turns black.
- **A promise is a bar:** its full width is what you'd spend, and the violet part is what they'd pay. You can drag it while asking. It's dashed until they lock the money.
- **What you'd get back:** the same bar, first in every coin report, filled by what selling straight back would return today.
- **Type:** Onest, bundled, in 400 and 600.
- **Layout:** drawn at 390 px first, then words beside the thing they're about from 60rem. Everything fits down to 320 px.
- **Controls:** buttons are pills with words and no icons. No gradients, shadows, glass, emoji or stock pictures.
- **Motion:** a crowd's money drains from left to right once, and three dots wait for an answer. With reduced motion both are still.
