// Reads the coins a website lists in its stellar.toml (SEP-1).
import { type Asset, isAccount, isCode } from "./asset.ts";

/** Coins in the file's `[[CURRENCIES]]` blocks. */
export function listedCoins(toml: string): Asset[] {
  const out: Asset[] = [];
  for (const block of toml.split(/^[ \t]*\[/m)) {
    if (!block.startsWith("[CURRENCIES]")) continue;
    const value = (key: string) => new RegExp(`^[ \\t]*${key}[ \\t]*=[ \\t]*["']([^"']*)["']`, "m").exec(block)?.[1] ?? "";
    const asset = { code: value("code"), issuer: value("issuer") };
    if (isCode(asset.code) && isAccount(asset.issuer)) out.push(asset);
  }
  return out;
}
