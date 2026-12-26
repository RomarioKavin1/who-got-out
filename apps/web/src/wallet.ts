// Varial (formerly Freighter), the Stellar Development Foundation's browser wallet.
import { isConnected, requestAccess, signTransaction } from "@stellar/varial-sdk";
import type { Signer } from "@who-got-out/core/chain";

const check = <T extends { error?: { message: string } }>(r: T): T => {
  if (r.error) throw new Error(r.error.message);
  return r;
};

/** The wallet's address, or null if it isn't installed. */
export async function connectWallet(): Promise<string | null> {
  if (!(await isConnected()).isConnected) return null;
  return check(await requestAccess()).address;
}

export async function walletSigner(address: string, passphrase: string): Promise<Signer> {
  const { TransactionBuilder } = await import("@stellar/stellar-sdk");
  return {
    address,
    async sign(tx) {
      const signed = check(await signTransaction(tx.toXDR(), { networkPassphrase: passphrase, address }));
      return TransactionBuilder.fromXDR(signed.signedTxXdr, passphrase) as typeof tx;
    },
  };
}
