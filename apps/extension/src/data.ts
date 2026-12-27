import { type BuyerRow, buyerFile, type CoinData, type KnownCoin, readBuyers, type Snapshot } from "@who-got-out/core";
import coins from "../../../data/coins.json";
import known from "../../../data/known.json";
import deployment from "../../../deployments/testnet.json";

export const DATA: CoinData = {
  snapshots: coins as Snapshot[],
  known: known as KnownCoin[],
  // Files inside the extension, so nothing leaves the device.
  buyers: async (coin) => readBuyers((await (await fetch(`buyers/${buyerFile(coin)}`)).json()) as BuyerRow[]),
};
export const CONTRACT = deployment.voices.contract;
