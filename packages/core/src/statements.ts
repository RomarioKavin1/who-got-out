/** What a verified buyer can say. The numbers are fixed in the contract. */
export const STATEMENTS = {
  1: "I couldn't sell",
  2: "I had no problem",
  3: "It wasn't what it claimed to be",
} as const;

export type Statement = keyof typeof STATEMENTS;
export const STATEMENT_IDS = [1, 2, 3] as const satisfies readonly Statement[];

/** A buyer must have paid at least this much to speak, in stroops. Same as MIN_PAID in the contract. */
export const MIN_PAID = 40n * 10_000_000n;
