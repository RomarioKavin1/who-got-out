// npm run known: writes data/known.json, the widely held coins that fakes borrow names from.
// Candidates come from StellarExpert's public top 50; every fact is then read from Horizon and from
// the issuer's own website.
import { writeFileSync } from "node:fs";
import { type Asset, confirmDomain, fetchProfile, getJson, type KnownCoin } from "../packages/core/src/index.ts";

const LIST = "https://api.stellar.expert/explorer/public/asset-list/top50";
const list = await getJson<{ assets: Partial<Asset>[] }>(LIST);
const out: KnownCoin[] = [];
for (const a of list!.assets) {
  if (!a.code || !a.issuer) continue; // contract-only tokens have no classic asset
  const asset = { code: a.code, issuer: a.issuer };
  const profile = await fetchProfile(asset);
  if (!profile) continue;
  const confirmed = profile.homeDomain ? await confirmDomain(asset, profile.homeDomain) : null;
  out.push({ ...asset, holders: profile.holders, domain: confirmed ? profile.homeDomain : undefined });
}
// Two issuers can share a name here too: keep the most held.
const byName = new Map<string, KnownCoin>();
for (const k of out.sort((x, y) => y.holders - x.holders)) if (!byName.has(k.code.toUpperCase())) byName.set(k.code.toUpperCase(), k);
writeFileSync(new URL("../data/known.json", import.meta.url), `${JSON.stringify([...byName.values()], null, 1)}\n`);
console.log([...byName.values()].map((k) => `${k.code} ${k.holders} ${k.domain ?? "-"}`).join("\n"));
