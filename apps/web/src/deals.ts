// Questions asked or answered from this browser. They hold keys to throwaway test accounts, so a
// deal can be finished after the page is closed.
import type { BackerKey, PracticeDeal, SavedDeal } from "@who-got-out/core/chain";
import { BUYBACK, CONTRACT, PROVING_FILES } from "./data.ts";
import { loadChain } from "./chain.ts";

export interface LogLine {
  text: string;
  hash?: string;
}

interface Stored {
  /** Set if the question was asked here. */
  deal?: SavedDeal;
  /** Set if it was only answered here. */
  backer?: BackerKey;
  log: LogLine[];
}

const key = (id: number) => `who-got-out:deal:${id}`;

export function readDeal(id: number): Stored {
  try {
    return (JSON.parse(localStorage.getItem(key(id)) ?? "null") as Stored | null) ?? { log: [] };
  } catch {
    return { log: [] }; // saved data is blocked in this browser, or damaged
  }
}

export function saveDeal(id: number, stored: Stored): void {
  try {
    localStorage.setItem(key(id), JSON.stringify(stored));
  } catch {
    // Everything still works until the page closes.
  }
}

/** Deals on this page. One of them may still be getting its earlier buyers ready. */
export const open = new Map<number, { deal: PracticeDeal; log: LogLine[]; preparing: boolean }>();

export async function clients() {
  const { BuybackClient, VoicesClient } = await loadChain();
  return { voices: new VoicesClient(CONTRACT), buyback: new BuybackClient(BUYBACK), files: PROVING_FILES };
}

/** Asks, and returns as soon as there's a link to send. */
export async function ask(q: { code: string; spend: string; price: string }, onLine: (l: LogLine) => void): Promise<number> {
  const { PracticeDeal } = await loadChain();
  const log: LogLine[] = [];
  const { deal, joined } = await PracticeDeal.ask(await clients(), q, (l) => {
    log.push(l);
    onLine(l);
  });
  const { id } = deal.saved;
  const entry = { deal, log, preparing: true };
  open.set(id, entry);
  const save = () => saveDeal(id, { deal: deal.saved, log });
  deal.onChange = save;
  save();
  settle(entry, joined);
  return id;
}

/** If the earlier buyers can't join, the question still works: nobody can prove they bought the coin, and the page offers another try. */
const settle = (entry: { preparing: boolean }, joined: Promise<void>) =>
  void joined.catch(() => {}).then(() => {
    entry.preparing = false;
  });

/**
 * Carries on after the earlier buyers were interrupted, by the page closing or a failed request.
 * Returns the deal to show, which is the one already at work if there is one.
 */
export function resume(deal: PracticeDeal): PracticeDeal {
  const { id } = deal.saved;
  const before = open.get(id);
  const current = before?.deal ?? deal;
  if (before?.preparing || !current.saved.joining) return current;
  const entry = { deal: current, log: before?.log ?? readDeal(id).log, preparing: true };
  open.set(id, entry);
  settle(entry, current.finishJoining((l) => entry.log.push(l)));
  return current;
}
