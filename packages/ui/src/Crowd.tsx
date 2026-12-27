import { type Buyer, formatXlm, isUnderTen, shortAddress } from "@who-got-out/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { arrange, type Spot, spotAt } from "./crowd-layout.ts";

interface CrowdProps {
  buyers: readonly Buyer[];
  /** What the picture shows, for people who can't see it. */
  label: string;
  /** Accounts drawn solid: the ones who could have spoken, or you. */
  solid?: ReadonlySet<string>;
  picked?: string;
  onPick?: (b: Buyer) => void;
  /** Start with everyone's money in place, then let it drain to what came back: "now", or "wait" for later. */
  drain?: "now" | "wait";
  onDrained?: () => void;
}

const DRAIN_MS = 2200;
const HOLD_MS = 500;
const easeOut = (t: number) => 1 - (1 - t) ** 4;

/** One circle per buyer. */
export function Crowd({ buyers, label, solid, picked, onPick, drain, onDrained }: CrowdProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const spots = useMemo(() => (size.width ? arrange(buyers, size.width, size.height) : []), [buyers, size]);
  /** How far the money has drained, 0 to 1. Kept here so picking someone doesn't start it over. */
  const progress = useRef(drain ? 0 : 1);
  const done = useRef(onDrained);
  done.current = onDrained;

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => {
      const { width, height } = e!.contentRect;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    watch.observe(canvas.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    if (!spots.length) return;
    const paint = () => draw(el, size, spots, { solid, picked, progress: progress.current });
    paint();
    if (drain === "wait" || progress.current === 1) return;
    let frame = 0;
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now - progress.current * DRAIN_MS + (progress.current ? 0 : HOLD_MS);
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      progress.current = still ? 1 : Math.min(1, Math.max(0, (now - start) / DRAIN_MS));
      paint();
      if (progress.current < 1) frame = requestAnimationFrame(step);
      else done.current?.();
    };
    // Not until it's in view, or nobody sees it happen.
    const seen = new IntersectionObserver(([e]) => {
      if (!e!.isIntersecting) return;
      seen.disconnect();
      frame = requestAnimationFrame(step);
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [spots, size, solid, picked, drain]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={label}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const spot = spotAt(spots, e.clientX - box.left, e.clientY - box.top);
        if (spot) onPick?.(spot.buyer);
      }}
    />
  );
}

interface Look {
  solid?: ReadonlySet<string>;
  picked?: string;
  progress: number;
}

function draw(el: HTMLCanvasElement, { width, height }: { width: number; height: number }, spots: readonly Spot[], { solid, picked, progress }: Look) {
  const scale = devicePixelRatio || 1;
  el.width = Math.round(width * scale);
  el.height = Math.round(height * scale);
  const c = el.getContext("2d")!;
  c.scale(scale, scale);
  const style = getComputedStyle(el);
  const [ink, back] = [style.getPropertyValue("--ink"), style.getPropertyValue("--back")];
  const circle = (x: number, y: number, r: number) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
  };
  for (const s of spots) {
    if (solid?.has(s.buyer.account)) {
      circle(s.x, s.y, s.r);
      c.fillStyle = ink;
      c.fill();
    } else {
      // The money goes from left to right, as if someone walked through the crowd collecting it.
      const own = easeOut(Math.min(1, Math.max(0, progress * 1.7 - (0.7 * s.x) / width)));
      const share = 1 + (s.back - 1) * own;
      if (share > 0) {
        circle(s.x, s.y, s.r * Math.sqrt(share));
        c.fillStyle = back;
        c.fill();
      }
      const line = Math.min(1.75, Math.max(0.9, s.r / 7));
      circle(s.x, s.y, s.r - line / 2);
      c.lineWidth = line;
      c.strokeStyle = ink;
      c.stroke();
    }
    if (s.buyer.account === picked) {
      circle(s.x, s.y, s.r + 4);
      c.lineWidth = 3;
      c.strokeStyle = ink;
      c.stroke();
    }
  }
}

/** A coin's buyers, and what happened to whoever you pick. */
export function BuyerCrowd({ buyers, code }: { buyers: readonly Buyer[]; code: string }) {
  const [picked, setPicked] = useState<Buyer>();
  const byPaid = useMemo(() => [...buyers].sort((a, b) => (a.paid < b.paid ? 1 : a.paid > b.paid ? -1 : 0)), [buyers]);
  const next = () => setPicked(byPaid[(picked ? byPaid.indexOf(picked) + 1 : 0) % byPaid.length]);
  return (
    <div className="crowd">
      <Crowd buyers={buyers} label={`${buyers.length} circles, one for each account that bought ${code}. ${buyers.filter(isUnderTen).length} of them are empty or nearly empty.`} picked={picked?.account} onPick={setPicked} drain="now" />
      <div className="crowd-notes">
        <p className="crowd-key">
          Each circle is one account that bought. Bigger circles paid more. The <strong className="back">blue</strong> is what they got back.
        </p>
        <div className="crowd-readout">
          <p role="status">
            {picked ? `${shortAddress(picked.account)} paid ${formatXlm(picked.paid)} XLM and got ${picked.back ? `${formatXlm(picked.back)} XLM` : "nothing"} back.` : "Tap a circle to see what happened to that buyer."}
          </p>
          <button type="button" className="button" onClick={next}>
            {picked ? "Next buyer" : "Start with whoever paid most"}
          </button>
        </div>
      </div>
    </div>
  );
}
