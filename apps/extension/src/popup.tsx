import { type Asset, assetKey, fetchIssued, shortAddress } from "@who-got-out/core";
import { CoinDetails, messageOf } from "@who-got-out/ui";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MEASURED, SITE } from "./config.ts";
import { CONTRACT, DATA } from "./data.ts";
import { Watching, WatchButton } from "./Watching.tsx";
import { type PageAnswer, type PageRequest, PAUSED, pausedHosts } from "./messages.ts";

type PageState = { state: "asking" } | { state: "unreadable" } | { state: "ready"; page: PageAnswer };

const badgeOf = (a: Asset) => MEASURED.find((m) => assetKey(m) === assetKey(a))?.badge;

function Popup() {
  const [page, setPage] = useState<PageState>({ state: "asking" });
  const [open, setOpen] = useState<Asset | null>(null);
  useEffect(() => {
    void (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      try {
        setPage({ state: "ready", page: await chrome.tabs.sendMessage<PageRequest, PageAnswer>(tab!.id!, { type: "page" }) });
      } catch {
        setPage({ state: "unreadable" }); // browser pages, the web store, or opened before installing
      }
    })();
  }, []);

  if (open) {
    return (
      <div className="frame">
        <div className="panel-bar">
          <button type="button" className="button" onClick={() => setOpen(null)}>
            Back
          </button>
        </div>
        <CoinDetails asset={open} data={DATA} contract={CONTRACT} site={SITE}>
          <WatchButton asset={open} />
        </CoinDetails>
      </div>
    );
  }
  return (
    <div className="frame stack stack-l">
      {page.state === "unreadable" && (
        <div className="stack">
          <h1>Nothing to read here</h1>
          <p>Browsers don't let extensions read this page. If it's a normal website, reload it and try again.</p>
        </div>
      )}
      {page.state === "ready" && <Found page={page.page} open={setOpen} />}
      <Watching open={setOpen} />
      <p>
        <a href={SITE} target="_blank" rel="noreferrer">
          Look up any coin
        </a>
      </p>
    </div>
  );
}

function Found({ page, open }: { page: PageAnswer; open: (a: Asset) => void }) {
  const own = new Set(page.own.map(assetKey));
  const others = page.coins.filter((a) => !own.has(assetKey(a)));
  const paused = usePaused(page.host);
  if (page.ours) return <h1>You're on the Who Got Out website</h1>;
  return (
    <div className="stack stack-l">
      <h1>
        {paused.value
          ? "Paused on this website"
          : page.coins.length || page.own.length
            ? "Stellar coins on this page"
            : "No Stellar coins on this page"}
      </h1>
      {page.own.length > 0 && <Coins title={`Listed by ${page.host} as its own`} coins={page.own} open={open} />}
      {others.length > 0 && <Coins title={page.own.length ? "Also on this page" : undefined} coins={others} open={open} />}
      {page.accounts.length > 0 && <Accounts accounts={page.accounts} open={open} />}
      <label className="row">
        <input type="checkbox" checked={!paused.value} onChange={(e) => paused.set(!e.target.checked)} />
        Show badges on {page.host}
      </label>
    </div>
  );
}

function Coins({ title, coins, open }: { title?: string; coins: Asset[]; open: (a: Asset) => void }) {
  return (
    <section className="stack wide">
      {title && <h2>{title}</h2>}
      <ul className="stack wide">
        {coins.map((a) => (
          <li key={assetKey(a)} className="wide">
            <button type="button" className="button coin" onClick={() => open(a)}>
              <strong>{a.code}</strong>
              <span className="small">{badgeOf(a) ?? `Issued by ${shortAddress(a.issuer)}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Bare addresses. Looked up only when asked, because most belong to ordinary people. */
function Accounts({ accounts, open }: { accounts: string[]; open: (a: Asset) => void }) {
  const [issued, setIssued] = useState<Record<string, Asset[] | string>>({});
  const look = async (account: string) => {
    setIssued((i) => ({ ...i, [account]: "Looking…" }));
    const result = await fetchIssued(account).catch(messageOf);
    setIssued((i) => ({ ...i, [account]: result }));
  };
  return (
    <section className="stack wide">
      <h2>{accounts.length === 1 ? "A Stellar address" : `${accounts.length} Stellar addresses`}</h2>
      <ul className="stack wide">
        {accounts.slice(0, 20).map((a) => {
          const result = issued[a];
          return (
            <li key={a} className="stack wide">
              <div className="row">
                <code>{shortAddress(a)}</code>
                {result === undefined && (
                  <button type="button" className="button" onClick={() => look(a)}>
                    Has it issued coins?
                  </button>
                )}
              </div>
              {typeof result === "string" && <p role="status">{result}</p>}
              {Array.isArray(result) && (result.length ? <Coins coins={result} open={open} /> : <p role="status">It hasn't issued any coins.</p>)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function usePaused(host: string) {
  const [value, setValue] = useState(false);
  useEffect(() => void pausedHosts().then((h) => setValue(h.includes(host))), [host]);
  const set = async (paused: boolean) => {
    setValue(paused);
    const rest = (await pausedHosts()).filter((h) => h !== host);
    await chrome.storage.local.set({ [PAUSED]: paused ? [...rest, host] : rest });
  };
  return { value, set };
}

createRoot(document.getElementById("root")!).render(<Popup />);
