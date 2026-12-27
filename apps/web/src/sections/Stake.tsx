interface Props {
  /** XLM the buyer spends, and XLM the other person would pay for the coins. */
  spend: number;
  price: number;
  /** Dashed until someone locks it. Blue once the buyer has it, as everywhere else on the site. */
  state: "asked" | "locked" | "paid";
}

const SIZE = 200;

/** What you'd spend as a circle, and inside it the part you'd get back. Areas are to scale. */
export function Stake({ spend, price, state }: Props) {
  const outer = SIZE / 2 - 2;
  const inner = outer * Math.sqrt(Math.min(1, price / spend) || 0);
  return (
    <svg className={`stake stake-${state}`} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`${price} of ${spend} XLM ${{ asked: "asked for", locked: "locked for you", paid: "came back" }[state]}`}>
      <circle cx="50%" cy="50%" r={outer} />
      <circle cx="50%" cy="50%" r={inner} className="stake-part" />
      <text x="50%" y="50%" dy="0.35em">
        {price.toLocaleString("en")}
      </text>
    </svg>
  );
}
