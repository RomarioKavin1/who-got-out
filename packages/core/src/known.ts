import type { Asset } from "./asset.ts";

/** A widely held coin, the kind whose name fakes borrow. See scripts/known.ts. */
export interface KnownCoin extends Asset {
  holders: number;
  /** Set only when the domain's own stellar.toml lists the coin. */
  domain?: string;
}

/** The widely held coin this one shares its name with, if this one isn't it. */
export function namesakeOf(asset: Asset, known: readonly KnownCoin[]): KnownCoin | undefined {
  const name = asset.code.toUpperCase();
  const k = known.find((x) => x.code.toUpperCase() === name);
  return k && k.issuer !== asset.issuer ? k : undefined;
}
