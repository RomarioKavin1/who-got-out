// The contract and this library must hash the same things the same way. The contract's test fixtures
// hold values its own tests check, so rebuild them here.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBuyerTree, toHex } from "../src/buyer-tree.ts";
import { REFUSALS } from "../src/chain/client.ts";
import { memberPath } from "../src/chain/proof.ts";
import { MIN_PAID } from "../src/statements.ts";

const fixtures = readFileSync(new URL("../../../contracts/voices/src/test/proofs.rs", import.meta.url), "utf8");
const all = (pattern: RegExp, text = fixtures) => [...text.matchAll(pattern)];
const value = (name: string) => new RegExp(`${name}: &str = "([^"]+)"`).exec(fixtures)![1]!;

it("builds the same buyer tree as the contract checks", () => {
  const buyers = all(/"(G[A-Z2-7]{55})",\s*(\d+),\s*(\d+),/g).map((m) => ({ account: m[1]!, paid: BigInt(m[2]!), back: BigInt(m[3]!) }));
  expect(buyers).toHaveLength(5);
  const tree = buildBuyerTree({ code: "DEMO", issuer: value("ISSUER") }, { from: 10, to: 20 }, buyers);
  expect([toHex(tree.root), toHex(tree.id)]).toEqual([value("BUYER_ROOT"), value("ENTRY")]);
});

it("builds the same member tree as the contract keeps", () => {
  const block = /MEMBERS: \[&str; 3\] = \[([^\]]+)\]/.exec(fixtures)![1]!;
  const members = all(/"([0-9a-f]{64})"/g, block).map((m) => BigInt(`0x${m[1]}`));
  const root = BigInt(`0x${/FIRST: Fixture = \["([0-9a-f]{64})"/.exec(fixtures)![1]}`);
  for (const i of members.keys()) expect(memberPath(members, i).root).toBe(root);
});

it("knows every refusal by the contracts' own number, and the same minimum", () => {
  const source = ["voices", "buyback"].map((c) => readFileSync(new URL(`../../../contracts/${c}/src/lib.rs`, import.meta.url), "utf8"));
  const errors = source.flatMap((s) => all(/^    (\w+) = (\d+),$/gm, /pub enum Error \{([^}]+)\}/.exec(s)![1]!).map((m) => [m[2]!, m[1]!]));
  expect(errors).toHaveLength(20);
  expect(Object.fromEntries(errors)).toEqual(Object.fromEntries(Object.entries(REFUSALS).map(([code, [name]]) => [code, name])));
  expect(MIN_PAID).toBe(BigInt(/MIN_PAID: i128 = ([\d_]+);/.exec(source[0]!)![1]!.replaceAll("_", "")));
});
