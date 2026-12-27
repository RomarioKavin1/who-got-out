import type { Ask } from "@who-got-out/core/chain";
import { Person } from "@who-got-out/ui";
import { BUYBACK, testnetContract } from "../data.ts";

interface Props {
  step: Ask["step"] | "before";
  code: string;
  spend: number;
  price: number;
  bought?: boolean;
  /** The contract had the coins when the deal finished. */
  delivered?: boolean;
  frozen?: boolean;
  /** Whose move it is. */
  turn?: "you" | "them";
}

type Place = "you" | "contract" | "them";
const NAMES: Record<Place, string> = { you: "you", contract: "the contract", them: "them" };

/** Where the money and the coins are right now. They only move when a transaction goes through. */
export function Stage({ step, code, spend, price, bought, delivered, frozen, turn }: Props) {
  const money: Place = step === "promised" || step === "held" ? "contract" : step === "sold" ? "you" : "them";
  const coins: Place | null = step === "held" ? "contract" : step === "sold" ? (delivered ? "them" : "you") : bought ? "you" : null;
  const xlm = `${price.toLocaleString("en")} XLM`;
  return (
    <div className="stage">
      <p className="sr-only">{`${xlm} is with ${NAMES[money]}.${coins ? ` ${spend} ${code}${frozen ? ", frozen," : ""} is with ${NAMES[coins]}.` : ""}`}</p>
      <div className={turn === "you" ? "stage-who stage-turn" : "stage-who"}>
        <Person />
        <strong>You</strong>
      </div>
      <div className={money === "contract" ? "stage-box stage-locked" : "stage-box"}>
        <a href={testnetContract(BUYBACK)} target="_blank" rel="noreferrer">
          The contract
        </a>
      </div>
      <div className={turn === "them" ? "stage-who stage-turn" : "stage-who"}>
        <Person />
        <strong>Them</strong>
      </div>
      <span aria-hidden className={`token token-money at-${money}${step === "before" ? " token-maybe" : ""}`}>{xlm}</span>
      {coins && (
        <span aria-hidden className={`token token-coins at-${coins}${frozen ? " token-frozen" : ""}`}>
          {spend.toLocaleString("en")} {code}
          {frozen && " frozen"}
        </span>
      )}
    </div>
  );
}
