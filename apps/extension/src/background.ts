// Looks coins up for the badges, and checks the coins someone keeps an eye on. Everything it sends out is a coin's public id, to Stellar's public
// data servers and the website the coin claims.
import { type Asset, assetKey, badgeText, quickReport } from "@who-got-out/core";
import { DATA } from "./data.ts";
import type { BadgeAnswer, BadgeRequest } from "./messages.ts";
import { keepWatch } from "./watch.ts";

keepWatch();

const FRESH_FOR = 10 * 60_000;
const AT_ONCE = 2;
/** Lookups one website can cause per hour without a click, so none can use up the visitor's share of Horizon. */
const PER_SITE = 60;
const used = new Map<string, { since: number; count: number }>();

function overAllowance(site: string): boolean {
  const now = Date.now();
  let u = used.get(site);
  if (!u || now - u.since > 3_600_000) used.set(site, (u = { since: now, count: 0 }));
  return ++u.count > PER_SITE;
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

async function look(asset: Asset): Promise<string | null> {
  const key = `badge:${assetKey(asset)}`;
  const cached = (await chrome.storage.session.get(key))[key] as { text: string | null; at: number } | undefined;
  if (cached && Date.now() - cached.at < FRESH_FOR) return cached.text;
  const report = await inTurn(() => quickReport(asset, DATA));
  const text = report && badgeText(report);
  await chrome.storage.session.set({ [key]: { text, at: Date.now() } });
  return text;
}

chrome.runtime.onMessage.addListener((message: BadgeRequest, sender, answer: (a: BadgeAnswer) => void) => {
  if (message.type !== "badge") return;
  if (!message.asked && overAllowance(sender.origin ?? "")) return void answer({ error: "Too many lookups" });
  const key = assetKey(message.asset);
  let work = pending.get(key);
  if (!work) {
    work = look(message.asset).finally(() => pending.delete(key));
    pending.set(key, work);
  }
  work.then(
    (text) => answer({ text }),
    (e: Error) => answer({ error: e.message }),
  );
  return true; // the answer comes later
});
