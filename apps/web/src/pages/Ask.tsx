import { parseAsset } from "@who-got-out/core";
import { useNavigate, useSearchParams } from "react-router";
import { AskForm } from "../sections/AskForm.tsx";

/** The question, ready to ask, for the coin you were told about. */
export function Ask() {
  const navigate = useNavigate();
  return (
    <section className="band band-yours">
      <title>Would you buy it back? · Who Got Out</title>
      <AskForm real={parseAsset(useSearchParams()[0].get("coin") ?? "")} heading="h1" onAsked={(id) => navigate(`/ask/${id}`)} />
    </section>
  );
}
