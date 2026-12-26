import type { Asset } from "@who-got-out/core";

/** Asks the background worker what to write on a coin's badge. */
export interface BadgeRequest {
  type: "badge";
  asset: Asset;
}
/** `text` is null when the coin doesn't exist. */
export type BadgeAnswer = { text: string | null } | { error: string };

/** The popup asks the page what was found on it. */
export interface PageRequest {
  type: "page";
}
export interface PageAnswer {
  host: string;
  coins: Asset[];
  /** Accounts that aren't known to issue anything. */
  accounts: string[];
  /** Coins this website says are its own. */
  own: Asset[];
}

/** The panel tells the page how tall it is, or that it wants to close. */
export type PanelMessage = { whoGotOut: "height"; height: number } | { whoGotOut: "close" };

/** Hosts where people have switched the badges off. */
export const PAUSED = "pausedHosts";
export async function pausedHosts(): Promise<string[]> {
  return ((await chrome.storage.local.get(PAUSED))[PAUSED] as string[] | undefined) ?? [];
}
