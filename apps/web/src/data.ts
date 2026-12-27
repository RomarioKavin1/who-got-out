import { type BuyerRow, buyerFile, type CoinData, type KnownCoin, readBuyers, type Snapshot, type Statement } from "@who-got-out/core";
import coins from "../../../data/coins.json";
import example from "../../../data/example.json";
import known from "../../../data/known.json";
import totals from "../../../data/totals.json";
import deployment from "../../../deployments/testnet.json";

// Each coin's buyers are a file of their own, loaded when someone looks at that coin.
const files = import.meta.glob<BuyerRow[]>("../../../data/buyers/*.json", { import: "default" });
export const DATA: CoinData = {
  snapshots: coins as Snapshot[],
  known: known as KnownCoin[],
  buyers: async (coin) => readBuyers(await files[`../../../data/buyers/${buyerFile(coin)}`]!()),
};
/** The coin the front page is about: real, and what you'd get back for it is typical of the ones we counted. */
export const FIRST_COIN = DATA.snapshots.find((s) => s.code === "XMAS") ?? DATA.snapshots[0]!;
/** A test coin with 40 buyers, one of whom spoke. Made by scripts/example.ts. */
export const EXAMPLE = {
  code: example.code,
  buyers: readBuyers(example.buyers as BuyerRow[]),
  voice: example.voice as { statement: Statement; underTen: boolean; hash: string; from: string },
};
/** Different accounts across all the measured coins. Many bought several. */
export const ACCOUNTS = totals.accounts;
export const REPEAT_ACCOUNTS = totals.boughtFiveOrMore;
export const CONTRACT = deployment.voices.contract;
export const BUYBACK = deployment.buyback.contract;
export const PROVING_FILES = { wasm: "/proving/semaphore-12.wasm", zkey: "/proving/semaphore-12.zkey" };
export const testnetTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const testnetContract = (contract = CONTRACT) => `https://stellar.expert/explorer/testnet/contract/${contract}`;
export const mainnetAccount = (account: string) => `https://stellar.expert/explorer/public/account/${account}`;
