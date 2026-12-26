import type { CoinData, KnownCoin, Snapshot } from "@who-got-out/core";
import coins from "../../../data/coins.json";
import known from "../../../data/known.json";
import deployment from "../../../deployments/testnet.json";

export const DATA: CoinData = { snapshots: coins as Snapshot[], known: known as KnownCoin[] };
export const CONTRACT = deployment.contract;
