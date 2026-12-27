// Looks coins up for the badges, and checks the coins someone keeps an eye on. All it sends out is a
// coin's public id, to Stellar's public data server.
import { type Asset, assetKey, badgeText, parseAsset, quickReport } from "@who-got-out/core";
import { DATA } from "./data.ts";
import type { BadgeAnswer, BadgeRequest } from "./messages.ts";
import { keepWatch } from "./watch.ts";

keepWatch();

const FRESH_FOR = 10 * 60_000;
const AT_ONCE = 2;
/**
 * Lookups per hour that nobody clicked for, over all websites together. Horizon limits each visitor, and
 * a site could otherwise use that up by naming coin after coin, or by sending them through many addresses.
 */
const UNASKED_PER_HOUR = 60;
const USED = "unasked";
let counting: Promise<unknown> = Promise.resolve();

/** Kept in storage, because this worker is stopped whenever it's idle. Counts one at a time. */
function withinAllowance(): Promise<boolean> {
  const next = counting.then(async () => {
    const now = Date.now();
    const u = (await chrome.storage.session.get(USED))[USED] as { since: number; count: number } | undefined;
    const { since, count } = u && now - u.since < 3_600_000 ? u : { since: now, count: 0 };
    if (count >= UNASKED_PER_HOUR) return false;
    await chrome.storage.session.set({ [USED]: { since, count: count + 1 } });
    return true;
  });
  counting = next.catch(() => {});
  return next;
}

const pending = new Map<string, Promise<string | null>>();
let running = 0;
const waiting: (() => void)[] = [];

/** Horizon limits how much each visitor may ask, so take turns. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function look(asset: Asset, asked: boolean): Promise<string | null> {
  const key = `badge:${assetKey(asset)}`;
  const cached = (await chrome.storage.session.get(key))[key] as { text: string | null; at: number } | undefined;
  if (cached && Date.now() - cached.at < FRESH_FOR) return cached.text;
  if (!asked && !(await withinAllowance())) throw new Error("Too many lookups");
  const report = await inTurn(() => quickReport(asset, DATA));
  const text = report && badgeText(report);
  await chrome.storage.session.set({ [key]: { text, at: Date.now() } });
  return text;
}

chrome.runtime.onMessage.addListener((message: BadgeRequest, _sender, answer: (a: BadgeAnswer) => void) => {
  if (message.type !== "badge") return;
  const asset = parseAsset(assetKey(message.asset));
  if (!asset) return void answer({ error: "Not a coin" });
  const key = `${message.asked}:${assetKey(asset)}`;
  let work = pending.get(key);
  if (!work) {
    work = look(asset, message.asked).finally(() => pending.delete(key));
    pending.set(key, work);
  }
  work.then(
    (text) => answer({ text }),
    (e: Error) => answer({ error: e.message }),
  );
  return true; // the answer comes later
});
