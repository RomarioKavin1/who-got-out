import type { Asset } from "@who-got-out/core/scan";

// Filled in by build.ts.
declare const __SITE__: string;
declare const __MEASURED__: Measured[];

/** What the page script needs to know about a coin we've measured. */
export interface Measured extends Asset {
  badge: string;
  /** The website that lists this coin as its own. */
  domain?: string;
}

export const SITE = __SITE__;
export const MEASURED = __MEASURED__;
