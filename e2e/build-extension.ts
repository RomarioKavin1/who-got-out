import { execSync } from "node:child_process";

/** Runs once before all tests, so parallel workers share one finished build. */
export default function buildExtension() {
  execSync("npm run build -w @who-got-out/extension", { stdio: "inherit" });
}
