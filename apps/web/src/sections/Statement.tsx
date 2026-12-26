import { type Statement, STATEMENT_IDS, STATEMENTS } from "@who-got-out/core";
import { useId } from "react";

export function StatementPicker({ value, onChange, disabled }: { value: Statement; onChange: (s: Statement) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <fieldset disabled={disabled}>
      <legend>What do you want to say?</legend>
      <div className="choices">
        {STATEMENT_IDS.map((s) => (
          <label key={s}>
            <input type="radio" name={name} checked={value === s} onChange={() => onChange(s)} />
            {STATEMENTS[s]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
