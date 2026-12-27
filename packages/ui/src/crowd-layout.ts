// Where each buyer stands. The same crowd always comes out the same way in the same space.
import type { Buyer } from "@who-got-out/core";

export interface Spot {
  buyer: Buyer;
  x: number;
  y: number;
  r: number;
  /** Share of their money that came back, 0 to 1. */
  back: number;
}

/** How much of the space the circles cover. Much more, and they can't be pulled apart. */
const COVER = 0.56;
const SMALLEST = 2.2;
const GAP = 1.6;
const ROUNDS = 90;
const JITTER = 0.12;

/** 0 to 1, from an account's address. Breaks up the lines an even sequence would leave. */
function chance(account: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < account.length; i++) h = Math.imul(h ^ account.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

/** A circle's area follows what the buyer paid, within limits that keep every circle visible. */
function radii(paid: number[], width: number, height: number): number[] {
  // One huge buyer shouldn't squeeze out the rest, but a small crowd has room for big circles.
  const largest = Math.min(width, height) * Math.max(0.16, 0.9 / Math.sqrt(paid.length));
  const at = (scale: number) => paid.map((p) => Math.min(largest, Math.max(SMALLEST, scale * Math.sqrt(p))));
  let [low, high] = [0, (width + height) / Math.sqrt(Math.max(...paid, 1))];
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    const area = at(middle).reduce((sum, r) => sum + Math.PI * (r + GAP / 2) ** 2, 0);
    if (area > COVER * width * height) high = middle;
    else low = middle;
  }
  return at(low);
}

export function arrange(buyers: readonly Buyer[], width: number, height: number): Spot[] {
  // Biggest first, each at the next point of a sequence that fills a space evenly (Roberts' R2), so big
  // and small circles both end up spread over the whole of it.
  const sorted = [...buyers].sort((a, b) => Number(b.paid - a.paid) || (a.account < b.account ? -1 : 1));
  const sizes = radii(sorted.map((b) => Number(b.paid)), width, height);
  const spots = sorted.map((buyer, i): Spot => {
    const r = sizes[i]!;
    return {
      buyer,
      r,
      x: r + ((0.5 + i * 0.7548776662466927 + JITTER * chance(buyer.account, 1)) % 1) * (width - 2 * r),
      y: r + ((0.5 + i * 0.5698402909980532 + JITTER * chance(buyer.account, 2)) % 1) * (height - 2 * r),
      back: buyer.paid ? Math.min(1, Number(buyer.back) / Number(buyer.paid)) : 0,
    };
  });
  // Push overlapping neighbours apart until nobody stands on anybody.
  for (let round = 0; round < ROUNDS; round++) {
    let moved = false;
    spots.sort((a, b) => a.x - a.r - (b.x - b.r));
    for (let i = 0; i < spots.length; i++) {
      const a = spots[i]!;
      for (let j = i + 1; j < spots.length; j++) {
        const b = spots[j]!;
        if (b.x - b.r > a.x + a.r + GAP) break;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const apart = a.r + b.r + GAP;
        const distance = Math.hypot(dx, dy);
        if (distance >= apart) continue;
        moved = true;
        const [ux, uy] = distance > 0.01 ? [dx / distance, dy / distance] : [0, 1];
        // Small circles give way to big ones.
        const push = apart - distance;
        const share = b.r ** 2 / (a.r ** 2 + b.r ** 2);
        a.x -= ux * push * share;
        a.y -= uy * push * share;
        b.x += ux * push * (1 - share);
        b.y += uy * push * (1 - share);
      }
    }
    for (const s of spots) {
      s.x = Math.min(width - s.r - 1, Math.max(s.r + 1, s.x));
      s.y = Math.min(height - s.r - 1, Math.max(s.r + 1, s.y));
    }
    if (!moved) break;
  }
  return spots;
}

/** The circle at this point, or the closest one within a fingertip. */
export function spotAt(spots: readonly Spot[], x: number, y: number): Spot | undefined {
  let best: Spot | undefined;
  let bestGap = 16;
  for (const s of spots) {
    const gap = Math.hypot(s.x - x, s.y - y) - s.r;
    if (gap < bestGap) [best, bestGap] = [s, gap];
  }
  return best;
}
