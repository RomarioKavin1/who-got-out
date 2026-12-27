import { useEffect } from "react";
import { useLocation } from "react-router";
import { GetExtension } from "../sections/GetExtension.tsx";
import { Message } from "../sections/Message.tsx";
import { ReplyTo } from "../sections/ReplyTo.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** One conversation: you're told to buy, you see how it went for others, you ask for a way out, one of the buyers speaks. */
export function Home() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return (
    <>
      <title>Who Got Out</title>
      <Message />
      <ReplyTo />
      <WhoSaidIt />
      <GetExtension />
    </>
  );
}
