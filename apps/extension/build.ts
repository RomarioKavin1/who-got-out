// Builds the extension into dist/, ready for "Load unpacked". SITE_URL is where its links lead.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { build, type BuildOptions } from "esbuild";
import { badgeText, type KnownCoin, type Snapshot, snapshotReport } from "@who-got-out/core";
import coins from "../../data/coins.json" with { type: "json" };
import known from "../../data/known.json" with { type: "json" };

process.chdir(import.meta.dirname);
const site = (process.env.SITE_URL ?? "http://localhost:5173").replace(/\/$/, "");
const data = { snapshots: coins as Snapshot[], known: known as KnownCoin[] };

// The script on every page gets only the few words it shows, not the whole data set.
const measured = data.snapshots.map((s) => ({
  code: s.code,
  issuer: s.issuer,
  badge: badgeText(snapshotReport(s, data)),
  domain: s.domainConfirmed ? s.profile.homeDomain?.replace(/^www\./, "") : undefined,
}));

const shared: BuildOptions = {
  bundle: true,
  minify: true,
  outdir: "dist",
  target: "chrome123",
  define: {
    __SITE__: JSON.stringify(site),
    __MEASURED__: JSON.stringify(measured),
    global: "globalThis",
    "process.env.NODE_ENV": '"production"',
  },
  logLevel: "warning",
};

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
cpSync("static", "dist", { recursive: true });
cpSync("../../data/buyers", "dist/buyers", { recursive: true });
await Promise.all([
  build({ ...shared, entryPoints: ["src/content.ts"], format: "iife", loader: { ".css": "text" } }),
  build({ ...shared, entryPoints: ["src/background.ts", "src/panel.tsx", "src/popup.tsx"], format: "esm", splitting: true, jsx: "automatic" }),
  build({ ...shared, entryPoints: [{ in: "src/pages.css", out: "style" }], loader: { ".woff2": "file" }, assetNames: "[name]" }),
]);
console.log(`Built apps/extension/dist, linking to ${site}`);
