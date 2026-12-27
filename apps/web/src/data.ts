import type { CoinData, KnownCoin, Snapshot } from "@who-got-out/core";
import coins from "../../../data/coins.json";
import known from "../../../data/known.json";
import totals from "../../../data/totals.json";
import deployment from "../../../deployments/testnet.json";

export const DATA: CoinData = { snapshots: coins as Snapshot[], known: known as KnownCoin[] };
/** Different accounts across all the measured coins. Many bought several. */
export const ACCOUNTS = totals.accounts;
export const CONTRACT = deployment.contract;
export const PROVING_FILES = { wasm: "/proving/semaphore-12.wasm", zkey: "/proving/semaphore-12.zkey" };
export const testnetTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const testnetContract = `https://stellar.expert/explorer/testnet/contract/${CONTRACT}`;
export const mainnetAccount = (account: string) => `https://stellar.expert/explorer/public/account/${account}`;
