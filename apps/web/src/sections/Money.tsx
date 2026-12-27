interface Props {
  /** XLM the buyer spends, and XLM the other person would pay for the coins. */
  spend: number;
  price: number;
  /** An outline until someone locks it. */
  state: "asked" | "locked" | "paid";
  /** Lets the visitor drag the price. */
  onPrice?: (price: number) => void;
}

const PART = { asked: "they’d pay back", locked: "locked for you", paid: "back in your account" };
const xlm = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });

/** What you'd spend, and how much of it is covered. Widths are to scale. */
export function Money({ spend, price, state, onPrice }: Props) {
  const share = `${Math.min(1, price / spend) * 100}%`;
  return (
    <div className={`money money-${state}`}>
      {onPrice ? (
        <input
          type="range"
          aria-label="Drag to change how much they’d pay back"
          aria-valuetext={`${xlm(price)} of ${xlm(spend)} XLM`}
          min={1}
          max={spend}
          value={price}
          style={{ "--share": price === spend ? 1 : (price - 1) / (spend - 1) } as React.CSSProperties}
          onChange={(e) => onPrice(Number(e.target.value))}
        />
      ) : (
        <div className="money-bar" aria-hidden>
          <div style={{ width: share }} />
        </div>
      )}
      <p className="money-part">
        <strong>{xlm(price)} XLM</strong> {PART[state]}
      </p>
      {spend > price && (
        <p className="money-rest">
          <strong>{xlm(spend - price)}</strong> {state === "paid" ? "lost" : "you could lose"}
        </p>
      )}
    </div>
  );
}
