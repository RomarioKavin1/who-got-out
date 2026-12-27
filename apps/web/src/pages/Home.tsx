import { useEffect } from "react";
import { useLocation } from "react-router";
import { GetExtension } from "../sections/GetExtension.tsx";
import { Message } from "../sections/Message.tsx";
import { TakePlace } from "../sections/TakePlace.tsx";
import { WhoSaidIt } from "../sections/WhoSaidIt.tsx";

/** One story: you're told to buy, you find out how it went for the others, one of them warns you. */
export function Home() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);
  return (
    <>
      <title>Who Got Out</title>
      <Message />
      <TakePlace />
      <WhoSaidIt />
      <GetExtension />
    </>
  );
}
