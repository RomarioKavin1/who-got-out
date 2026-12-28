// A buyer of a listed coin joins with their wallet and speaks. We don't own the accounts that bought
// the real coins, so this test makes its own coin on testnet and puts it in a listed coin's place.
// The wallet is a stand-in that speaks Varial's protocol. The transactions and the contract are real.
import { expect, test } from "@playwright/test";
import { TransactionBuilder } from "@stellar/stellar-sdk";
import coins from "../data/coins.json" with { type: "json" };
import deployment from "../deployments/testnet.json" with { type: "json" };
import { keypairSigner, PracticeCoin, VoicesClient } from "../packages/core/src/chain/index.ts";
import { toHex } from "../packages/core/src/index.ts";

test("a buyer joins with a wallet, moves to another browser, and speaks", async ({ page, browser, baseURL }) => {
  const client = new VoicesClient(deployment.voices.contract);
  const coin = await PracticeCoin.create(client, () => {});
  const buyer = coin.buyers[1]!;
  await client.send(client.open(coin.asset, coin.range, coin.tree.root), keypairSigner(buyer.key));

  const listed = coins[0]!;
  const swap = async (p: typeof page) => {
    await p.route("**/assets/index-*.js", async (r) => {
      const js = await (await r.fetch()).text();
      const swapped = js
        .replaceAll(`"${listed.code}"`, `"${coin.asset.code}"`)
        .replaceAll(listed.issuer, coin.asset.issuer)
        .replaceAll(listed.entry, toHex(coin.tree.id))
        .replace(new RegExp(`(${coin.asset.issuer}"?,"?range"?:)\\{[^}]*\\}`), `$1{"from":${coin.range.from},"to":${coin.range.to}}`);
      expect(swapped).toContain(`"to":${coin.range.to}}`);
      await r.fulfill({ body: swapped, contentType: "text/javascript" });
    });
    await p.route("https://horizon.stellar.org/trades?**", async (r) =>
      r.fulfill({ response: await r.fetch({ url: r.request().url().replace("horizon.", "horizon-testnet.") }) }),
    );
  };
  const url = `/coin/${coin.asset.code}-${coin.asset.issuer}`;

  const giveWallet = async (p: typeof page) => {
    await p.exposeFunction("walletSigns", (xdr: string, passphrase: string) => {
      const tx = TransactionBuilder.fromXDR(xdr, passphrase);
      tx.sign(buyer.key);
      return tx.toXDR();
    });
    await p.addInitScript((address) => {
      addEventListener("message", async ({ data }) => {
        if (data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
        const answers: Record<string, () => unknown> = {
          REQUEST_CONNECTION_STATUS: () => ({ isConnected: true }),
          REQUEST_ACCESS: () => ({ publicKey: address }),
          SUBMIT_TRANSACTION: async () => ({
            signedTransaction: await (window as unknown as { walletSigns: (x: string, p: string) => Promise<string> }).walletSigns(data.transactionXdr, data.networkPassphrase),
            signerAddress: address,
          }),
        };
        postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: data.messageId, ...((await answers[data.type]?.()) as object) }, "*");
      });
    }, buyer.account);
  };
  await giveWallet(page);
  await swap(page);
  await page.goto(url);
  await page.getByRole("button", { name: "Connect my wallet" }).click();
  await expect(page.getByText("You paid 300 XLM and got 0 XLM back", { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Join with my wallet" }).click();
  await expect(page.getByText("You're the only one in your group so far", { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("everyone will know it was you", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Speak", exact: true })).toBeDisabled();
  await page.getByText("Keep a copy of your speaking key").click();
  const key = await page.locator(".coin-speak details code").innerText();

  const other = await (await browser.newContext({ baseURL })).newPage(); // no wallet, nothing saved
  await swap(other);
  await other.goto(url);
  await other.getByText("I joined in another browser").click();
  await other.getByLabel("Your speaking key").fill("not a key");
  await other.getByRole("button", { name: "Use it" }).click();
  await expect(other.getByRole("alert")).toContainText("isn't a key from this website");
  await other.getByLabel("Your speaking key").fill(key);
  await other.getByRole("button", { name: "Use it" }).click();
  await other.getByLabel(/^Speak anyway/).check();
  await other.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(other.getByText("You've spoken.", { exact: false })).toBeVisible({ timeout: 90_000 });
  await expect(other.getByRole("row", { name: /I couldn't sell/ })).toContainText("1");

  // The first browser doesn't know yet. Trying again must end well, not in an error.
  await page.getByLabel(/^Speak anyway/).check();
  await page.getByRole("button", { name: "Speak", exact: true }).click();
  await expect(page.getByText("You've spoken.", { exact: false })).toBeVisible({ timeout: 60_000 });

  // A browser that only has the wallet can't join twice, and can still take the key.
  const third = await (await browser.newContext({ baseURL })).newPage();
  await giveWallet(third);
  await swap(third);
  await third.goto(url);
  await third.getByRole("button", { name: "Connect my wallet" }).click();
  await third.getByRole("button", { name: "Join with my wallet" }).click({ timeout: 30_000 });
  await expect(third.getByRole("alert")).toContainText("already joined from another browser", { timeout: 60_000 });
  await third.reload();
  await expect(third.getByText("I joined in another browser")).toBeVisible();

  const summary = await client.summary(coin.tree.id);
  expect(summary?.underTen).toEqual({ members: 1, voices: [1, 0, 0] });
});
