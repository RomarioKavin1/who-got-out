import { type Asset, assetKey, fetchIssued, isAccount, scanText, scanUrl } from "@who-got-out/core";
import { messageOf } from "@who-got-out/ui";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { DATA } from "../data.ts";

/** Reads whatever people are likely to paste: CODE:ISSUER, an explorer link, an issuer, or a name we know. */
async function lookUp(text: string): Promise<Asset[]> {
  const found = scanUrl(text) ?? scanText(text)[0];
  if (found?.kind === "asset") return [found.asset];
  if (found?.kind === "account" || isAccount(text)) return fetchIssued(found?.kind === "account" ? found.account : text);
  const name = text.replace(/^\$/, "").toUpperCase();
  return [...DATA.snapshots, ...DATA.known].filter((a) => a.code.toUpperCase() === name).map(({ code, issuer }) => ({ code, issuer }));
}

export function Search() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [several, setSeveral] = useState<Asset[]>([]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setMessage("");
    setSeveral([]);
    if (!text.trim()) return setMessage("Type or paste a coin first.");
    try {
      const assets = await lookUp(text.trim());
      if (assets.length === 1) navigate(`/coin/${assets[0]!.code}-${assets[0]!.issuer}`);
      else if (assets.length) setSeveral(assets);
      else setMessage("No coin found. Paste the coin's full id (CODE:ISSUER), its issuer's address, or an explorer link. Names alone only work for coins we know, because many coins share one.");
    } catch (e) {
      setMessage(messageOf(e));
    }
  };
  return (
    <form className="stack wide" onSubmit={submit}>
      <div className="composer wide">
        <input aria-label="Look up a coin" value={text} onChange={(e) => setText(e.target.value)} placeholder="A name, an explorer link or CODE:ISSUER" autoComplete="off" spellCheck={false} />
        <button type="submit" className="button primary">
          Look up
        </button>
      </div>
      <div role="status" className="stack">
        {message && <p>{message}</p>}
        {several.length > 0 && <p>That account issued {several.length} coins:</p>}
      </div>
      {several.length > 0 && (
        <ul className="row">
          {several.map((a) => (
            <li key={assetKey(a)}>
              <Link to={`/coin/${a.code}-${a.issuer}`}>{a.code}</Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
