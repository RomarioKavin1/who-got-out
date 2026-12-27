# Running and checking Who Got Out

- **Start:** `npm install && npm start`, then open <http://localhost:5173>. No keys, wallet or environment variables. If the port is taken: `npm run preview -w @who-got-out/web -- --port 5197`.
- **The whole story in the terminal:** `npm run demo` (two to three minutes). It makes its own testnet accounts and prints every transaction. It exits with 0 only if every cheat was refused for the right reason.
- **Tests:** `npm test`, `npm run typecheck`, `npm run test:contract` (needs Rust), `npm run test:e2e` (needs `npx playwright install chromium`).
- **Check the money figures:** `npm run entries` rebuilds all 48 buyer lists from public mainnet trades and compares them with the contract.
- **Contract addresses:** `deployments/testnet.json`. Rebuilding the contracts needs Stellar CLI 30.
- What's real, what's on testnet and what isn't finished: [README.md](README.md).
