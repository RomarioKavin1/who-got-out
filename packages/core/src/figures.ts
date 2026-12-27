// What happened to the money of everyone who bought a coin.

/** One trade of a coin for XLM. An account is missing when a liquidity pool was on that side. */
export interface Trade {
  ledger: number;
  time: string;
  seller?: string;
  buyer?: string;
  /** Coin units and XLM, both in stroops (10⁻⁷). */
  coin: bigint;
  xlm: bigint;
}

/** One buyer: XLM paid for the coin, and XLM got back by selling what they had bought. */
export interface Buyer {
  account: string;
  paid: bigint;
  back: bigint;
}

export interface Figures {
  buyers: Buyer[];
  paid: bigint;
  back: bigint;
  /** Buyers who got back less than 10% of what they paid. */
  underTen: number;
  /** Buyers who got their money back. */
  out: number;
  /** The account that took in the most XLM by selling the coin, and all XLM paid to any seller. */
  topSeller?: { account: string; received: bigint };
  received: bigint;
  trades: number;
}

export const isUnderTen = (b: Pick<Buyer, "paid" | "back">) => b.back * 10n < b.paid;
/** Got their money back, give or take 1% lost to rounding and the exchange's spread. */
export const gotOut = (b: Pick<Buyer, "paid" | "back">) => b.back * 100n >= b.paid * 99n;

/**
 * Totals per account. Accounts that never bought are sellers, not buyers.
 *
 * An account that sold more of the coin than it bought got the rest some other way (it issued the
 * coin, or was sent it). Only the share it had bought counts as money back, so an issuer that buys a
 * little of its own coin doesn't look like a buyer who got rich.
 */
export function tally(trades: Iterable<Trade>): Figures {
  const accounts = new Map<string, { paid: bigint; bought: bigint; received: bigint; sold: bigint }>();
  const of = (id: string) => {
    let a = accounts.get(id);
    if (!a) accounts.set(id, (a = { paid: 0n, bought: 0n, received: 0n, sold: 0n }));
    return a;
  };
  let count = 0;
  let received = 0n;
  for (const t of trades) {
    count++;
    received += t.xlm;
    if (t.buyer) {
      const a = of(t.buyer);
      a.paid += t.xlm;
      a.bought += t.coin;
    }
    if (t.seller) {
      const a = of(t.seller);
      a.received += t.xlm;
      a.sold += t.coin;
    }
  }

  const f: Figures = { buyers: [], paid: 0n, back: 0n, underTen: 0, out: 0, received, trades: count };
  for (const [account, a] of accounts) {
    if (a.received > (f.topSeller?.received ?? 0n)) f.topSeller = { account, received: a.received };
    if (a.paid === 0n) continue;
    const back = a.sold > a.bought ? (a.received * a.bought) / a.sold : a.received;
    const b = { account, paid: a.paid, back };
    f.buyers.push(b);
    f.paid += b.paid;
    f.back += b.back;
    if (isUnderTen(b)) f.underTen++;
    if (gotOut(b)) f.out++;
  }
  // Order must not depend on how trades arrived: the buyer tree is built from this list.
  f.buyers.sort((x, y) => (x.account < y.account ? -1 : 1));
  return f;
}
