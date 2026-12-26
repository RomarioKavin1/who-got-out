// A buyer's anonymous identity, kept in this browser between joining and speaking. Losing it means
// losing the voice, and anyone who has it can speak in the buyer's place, so it never leaves here.
export interface StoredIdentity {
  /** Exported Semaphore private key. */
  secret: string;
  underTen: boolean;
  spoken?: boolean;
}

const key = (entry: string) => `who-got-out:identity:${entry}`;

export function readIdentity(entry: string): StoredIdentity | null {
  const raw = localStorage.getItem(key(entry));
  return raw ? (JSON.parse(raw) as StoredIdentity) : null;
}

export const saveIdentity = (entry: string, id: StoredIdentity) => localStorage.setItem(key(entry), JSON.stringify(id));
