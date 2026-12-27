// Where each buyer's dot goes. Whoever paid most comes first, reading left to right.
import type { Buyer } from "@who-got-out/core";

export interface Spot {
  buyer: Buyer;
  x: number;
  y: number;
  r: number;
  /** Share of their money that came back, 0 to 1. */
  back: number;
}

/** Bigger than this and a crowd stops looking like one. A handful of people isn't a crowd anyway. */
const largest = (people: number) => (people < 12 ? 130 : 48);
/** How much of its square a dot fills, as a radius. */
const FILL = 0.39;

/** Dots as big as the space allows, and the height they need. */
export function arrange(buyers: readonly Buyer[], width: number, most: number): { spots: Spot[]; height: number } {
  let columns = Math.max(1, Math.ceil(width / largest(buyers.length)));
  while (Math.ceil(buyers.length / columns) * (width / columns) > most) columns++;
  const cell = width / columns;
  const sorted = [...buyers].sort((a, b) => (a.paid === b.paid ? (a.account < b.account ? -1 : 1) : a.paid < b.paid ? 1 : -1));
  const spots = sorted.map((buyer, i) => ({
    buyer,
    x: ((i % columns) + 0.5) * cell,
    y: (Math.floor(i / columns) + 0.5) * cell,
    r: cell * FILL,
    back: buyer.paid ? Math.min(1, Number(buyer.back) / Number(buyer.paid)) : 0,
  }));
  return { spots, height: Math.ceil(buyers.length / columns) * cell };
}

/** The dot closest to this point. */
export function spotAt(spots: readonly Spot[], x: number, y: number): Spot | undefined {
  const distance = (s: Spot) => Math.hypot(s.x - x, s.y - y);
  return spots.reduce<Spot | undefined>((best, s) => (!best || distance(s) < distance(best) ? s : best), undefined);
}
