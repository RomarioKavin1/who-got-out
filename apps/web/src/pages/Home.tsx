import type { Asset } from "@who-got-out/core";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { GREENLIGHT } from "../data.ts";
import { GetExtension } from "../sections/GetExtension.tsx";
import { Message } from "../sections/Message.tsx";
import { ReplyTo } from "../sections/ReplyTo.tsx";

/** One conversation: you're told to buy, you see how it went for others, you ask for a way out. */
export function Home() {
  const { hash, key } = useLocation();
  const [coin, setCoin] = useState<Asset>(GREENLIGHT);
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return (
    <>
      <title>Who Got Out</title>
      <Message onCoin={setCoin} />
      <ReplyTo coin={coin} />
      <GetExtension />
    </>
  );
}
