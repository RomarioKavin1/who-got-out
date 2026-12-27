const STEPS = [
  "Download it and unzip the file.",
  "Open chrome://extensions and turn on Developer mode, at the top right.",
  "Choose Load unpacked, and pick the folder you unzipped.",
];
/** A real page the extension answers on, and the coin this page has been about. */
const FIRST_PAGE = "https://stellar.expert/explorer/public/asset/GREENLIGHT-GBYADV6UIZCFKRIY2WBNRYQXVPB77WDXW7N6L7ADKVYSPMA357VTGXLM";

export function GetExtension() {
  return (
    <section className="section split">
      <div className="stack stack-l words" id="extension" tabIndex={-1}>
        <h2 className="title">Have it answer everywhere you read.</h2>
        <p className="lead">It reads pages on your own device and never sends their text or address anywhere. You can switch it off for any website.</p>
        <p>Bought something, or thinking about it? It can keep an eye on a coin, and tell you when it gets harder to sell or the issuer switches on freezing.</p>
        <a href="/who-got-out-extension.zip" download className="button primary">
          Download the extension
        </a>
        <p className="small">For Chrome, Brave or Edge on a computer. It isn’t in a browser store yet, so you add it by hand.</p>
      </div>
      <ol className="steps">
        {STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
        <li>
          <span>
            <a href={FIRST_PAGE} target="_blank" rel="noreferrer">Open a page about GREENLIGHT</a> and look for the badge.
          </span>
        </li>
      </ol>
    </section>
  );
}
