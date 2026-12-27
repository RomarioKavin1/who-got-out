// Coins someone asked to keep an eye on. The background worker checks them every hour and is the only
// one that writes the list, so the panel and the popup can't overwrite each other.
import { type Asset, assetKey, parseAsset, type Reading, readCoin, whatChanged } from "@who-got-out/core";
import type { WatchAnswer, WatchRequest } from "./messages.ts";

export interface Watched {
  asset: Asset;
  /** When they started, or last said they'd seen a change. */
  then: Reading;
  now: Reading;
}

export const WATCHED = "watched";
const ALARM = "watch";
const EVERY_MINUTES = 60;
/** Each check is five requests, and Horizon limits how many a visitor gets. */
const MOST = 20;

export const watchedCoins = async () => ((await chrome.storage.local.get(WATCHED))[WATCHED] as Watched[] | undefined) ?? [];
export const changesOf = (w: Watched) => whatChanged(w.asset.code, w.then, w.now);

let last: Promise<unknown> = Promise.resolve();
/** Changes the list, one change at a time. */
function update(change: (list: Watched[]) => Watched[]): Promise<void> {
  const next = last.then(async () => {
    const list = change(await watchedCoins());
    await chrome.storage.local.set({ [WATCHED]: list });
    await showCount(list);
    if (!list.length) await chrome.alarms.clear(ALARM);
    else if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { periodInMinutes: EVERY_MINUTES });
  });
  last = next.catch(() => {});
  return next;
}

async function showCount(list: Watched[]): Promise<void> {
  const changed = list.filter((w) => changesOf(w).length).length;
  await chrome.action.setBadgeText({ text: changed ? `${changed}` : "" });
}

async function start(asset: Asset): Promise<void> {
  const now = await readCoin(asset);
  await update((list) => {
    if (list.some((w) => assetKey(w.asset) === assetKey(asset))) return list;
    if (list.length >= MOST) throw new Error(`You can keep an eye on ${MOST} coins at once. Stop one first.`);
    return [...list, { asset, then: now, now }];
  });
}

/** One after another. A coin that can't be read keeps its last reading, and the first problem is reported. */
async function check(): Promise<void> {
  let problem: unknown;
  for (const { asset } of await watchedCoins()) {
    try {
      const now = await readCoin(asset);
      await update((list) => list.map((w) => (assetKey(w.asset) === assetKey(asset) ? { ...w, now } : w)));
    } catch (e) {
      problem ??= e;
    }
  }
  if (problem) throw problem;
}

export function keepWatch(): void {
  // Browsers can drop alarms and the icon's number, so put them back whenever this worker starts.
  // Listening for these two is what makes it start with the browser.
  const restore = () => void update((list) => list);
  chrome.runtime.onStartup.addListener(restore);
  chrome.runtime.onInstalled.addListener(restore);
  restore();
  // Offline is normal here. The popup shows how old each reading is.
  chrome.alarms.onAlarm.addListener((a) => (a.name === ALARM ? check().catch(() => {}) : undefined));

  chrome.runtime.onMessage.addListener((m: WatchRequest, sender, answer: (a: WatchAnswer) => void) => {
    // Only the panel and the popup ask for this, never our script on a website.
    if (/^https?:/.test(sender.url ?? "") || ("asset" in m && !parseAsset(assetKey(m.asset)))) return;
    const same = (w: Watched) => m.type !== "watch-check" && assetKey(w.asset) === assetKey(m.asset);
    let work: Promise<void>;
    if (m.type === "watch-start") work = start(m.asset);
    else if (m.type === "watch-stop") work = update((list) => list.filter((w) => !same(w)));
    else if (m.type === "watch-seen") work = update((list) => list.map((w) => (same(w) ? { ...w, then: w.now } : w)));
    else if (m.type === "watch-check") work = check();
    else return;
    work.then(
      () => answer({ ok: true }),
      (e: Error) => answer({ error: e.message }),
    );
    return true; // the answer comes later
  });
}
