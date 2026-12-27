import { useEffect } from "react";
import { useLocation } from "react-router";
import { GetExtension } from "../sections/GetExtension.tsx";
import { Message } from "../sections/Message.tsx";
import { Reply } from "../sections/Reply.tsx";
import { TakePlace } from "../sections/TakePlace.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** One story: you're told to buy, you ask them to stand behind it, you find out how it went for others, one of them speaks. */
export function Home() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return (
    <>
      <title>Who Got Out</title>
      <Message />
      <Reply />
      <TakePlace />
      <WhoSaidIt />
      <GetExtension />
    </>
  );
}
