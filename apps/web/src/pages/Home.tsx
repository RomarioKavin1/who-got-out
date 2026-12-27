import type { Asset } from "@who-got-out/core";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { FIRST_COIN } from "../data.ts";
import { GetExtension } from "../sections/GetExtension.tsx";
import { ReplyTo } from "../sections/ReplyTo.tsx";
import { See } from "../sections/See.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** One thing to do on each screen: see who got out, make them stand behind it, speak, take it with you. */
export function Home() {
  const { hash, key } = useLocation();
  const [coin, setCoin] = useState<Asset>(FIRST_COIN);
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return (
    <>
      <title>Who Got Out</title>
      <See onCoin={setCoin} />
      <ReplyTo coin={coin} />
      <GetExtension />
      <WhoSaidIt next />
    </>
  );
}
