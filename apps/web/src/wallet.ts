// Varial (formerly Freighter), the Stellar Development Foundation's browser wallet.
import type { Signer } from "@who-got-out/core/chain";

const check = <T extends { error?: { message: string } }>(r: T): T => {
  if (r.error) throw new Error(r.error.message);
  return r;
};

/** Only fetched when someone uses it. */
const wallet = () => import("@stellar/varial-sdk");

/** The wallet's address, or null if it isn't installed. */
export async function connectWallet(): Promise<string | null> {
  const { isConnected, requestAccess } = await wallet();
  if (!(await isConnected()).isConnected) return null;
  return check(await requestAccess()).address;
}

export async function walletSigner(address: string, passphrase: string): Promise<Signer> {
  const [{ TransactionBuilder }, { signTransaction }] = await Promise.all([import("@stellar/stellar-sdk"), wallet()]);
  return {
    address,
    async sign(tx) {
      const signed = check(await signTransaction(tx.toXDR(), { networkPassphrase: passphrase, address }));
      return TransactionBuilder.fromXDR(signed.signedTxXdr, passphrase) as typeof tx;
    },
  };
}
