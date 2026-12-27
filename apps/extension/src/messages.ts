import type { Asset } from "@who-got-out/core";

/** Asks the background worker what to write on a coin's badge. */
export interface BadgeRequest {
  type: "badge";
  asset: Asset;
  /** The person clicked, so don't count it against the page's allowance. */
  asked: boolean;
}
/** `text` is null when the coin doesn't exist. */
export type BadgeAnswer = { text: string | null } | { error: string };

/** The panel and the popup ask the background worker to change what it keeps an eye on. */
export type WatchRequest = { type: "watch-start" | "watch-stop" | "watch-seen"; asset: Asset } | { type: "watch-check" };
export type WatchAnswer = { ok: true } | { error: string };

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
  /** This is the Who Got Out website itself. */
  ours?: boolean;
}

/**
 * The panel tells our script on the page how tall it is, or that it wants to close. It goes through
 * the extension, never `postMessage`: that would hand the page a way to swap what the panel shows.
 */
export type PanelMessage = { type: "panel-height"; height: number } | { type: "panel-close" };

/** Hosts where people have switched the badges off. */
export const PAUSED = "pausedHosts";
export async function pausedHosts(): Promise<string[]> {
  return ((await chrome.storage.local.get(PAUSED))[PAUSED] as string[] | undefined) ?? [];
}
