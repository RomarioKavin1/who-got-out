# Who Got Out

See what happened to everyone who bought a Stellar coin before you, and what verified buyers say about it without showing which buyer is speaking. Website, browser extension and a Soroban contract.

- **Event:** Stellar Hacks: Full Orbit (DoraHacks), open track. Deadline Wed 30 Dec 2026, 01:30 IST.
- **Judged by cloning and running:** working product 30, innovation 25, market fit 25, code quality 20. Needs a public repo, a "How to run" section with one command, contract IDs or tx hashes, and an honest note of what isn't finished. Never commit secrets.
- **Stack:** Rust (soroban-sdk 30), TypeScript, Vite, npm workspaces.
- **Layout:** `contracts/voices` (contract), `packages/core` (shared logic), `apps/web`, `apps/extension`, `scripts`.

## Rules
- Facts, not verdicts. Never say "safe" or "scam".
- No mock data, no placeholders. Demo data is real testnet data and labelled.
- All colours, type and spacing live in one shared theme file. Looks stay apart from logic, because the design is replaced at the end.
- The extension scans on the device and never sends a page's text or URL anywhere.
- Commits have no co-author lines.

Notes live in the Obsidian vault: `Hackathons/2026-12 December/Stellar Hacks Full Orbit 2026/`.
