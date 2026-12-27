import { type Asset, assetKey, findSnapshot, type Match, scanText, scanUrl } from "@who-got-out/core";
import { DATA } from "./data.ts";

const names = new Map<string, Asset[]>();
// Coins we counted come first, then widely held ones.
for (const { code, issuer } of [...DATA.snapshots, ...DATA.known]) names.set(code, [...(names.get(code) ?? []), { code, issuer }]);

export interface Mention {
  asset: Asset;
  /** The text only gives a name, which anyone can use. */
  named: boolean;
}

/** The coin a message is about, found by the same code the extension runs: one we counted, or else the first mentioned. */
export function mentioned(text: string): Mention | undefined {
  const found: Match[] = scanText(text, names, true);
  for (const m of text.matchAll(/https?:\/\/\S+/g)) {
    const link = scanUrl(m[0]);
    if (link) found.push({ ...link, start: m.index, end: m.index + m[0].length });
  }
  const all = new Map<string, Mention & { start: number }>();
  for (const f of found) {
    if (f.kind === "account") continue;
    const asset = f.kind === "asset" ? f.asset : f.assets[0]!;
    // An address says which coin is meant. A name on its own doesn't.
    if (f.kind === "asset" || !all.has(assetKey(asset))) all.set(assetKey(asset), { asset, named: f.kind === "name", start: f.start });
  }
  const list = [...all.values()].sort((a, b) => a.start - b.start);
  return list.find((m) => findSnapshot(m.asset, DATA)) ?? list[0];
}
