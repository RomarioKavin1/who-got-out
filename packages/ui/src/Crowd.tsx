import { type Asset, type Buyer, formatXlm, gotOut, shortAddress } from "@who-got-out/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExitNow } from "./Exit.tsx";
import { arrange, type Spot, spotAt } from "./crowd-layout.ts";

interface CrowdProps {
  buyers: readonly Buyer[];
  /** What the picture shows, for people who can't see it. */
  label: string;
  /** Accounts drawn in ink: the ones who could have spoken, or you. */
  solid?: ReadonlySet<string>;
  picked?: string;
  onPick?: (b: Buyer) => void;
  /** Start with everyone's money in place, then let it drain to what came back: "now", or "wait" for later. */
  drain?: "now" | "wait";
  onDrained?: () => void;
}

const DRAIN_MS = 2200;
const HOLD_MS = 500;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeOut = (t: number) => 1 - (1 - t) ** 4;

/** One dot per buyer. */
export function Crowd({ buyers, label, solid, picked, onPick, drain, onDrained }: CrowdProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, most: 0 });
  const { spots, height } = useMemo(() => (size.width ? arrange(buyers, size.width, size.most) : { spots: [], height: 0 }), [buyers, size]);
  /** How far the money has drained, 0 to 1. Kept here so picking someone doesn't start it over. */
  const progress = useRef(drain && !still() ? 0 : 1);
  const done = useRef(onDrained);
  done.current = onDrained;

  useEffect(() => {
    const watch = new ResizeObserver(([e]) => {
      const { width } = e!.contentRect;
      const most = parseFloat(getComputedStyle(e!.target).maxHeight);
      setSize((s) => (s.width === width && s.most === most ? s : { width, most }));
    });
    watch.observe(canvas.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    if (!spots.length) return;
    const paint = () => draw(el, { width: size.width, height }, spots, { solid, picked, progress: progress.current });
    paint();
    if (drain === "wait" || progress.current === 1) return;
    let frame = 0;
    let start: number | undefined;
    const step = (now: number) => {
      start ??= now - progress.current * DRAIN_MS + (progress.current ? 0 : HOLD_MS);
      progress.current = Math.min(1, Math.max(0, (now - start) / DRAIN_MS));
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
      style={height ? { height } : undefined}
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
  const [ink, yours, tint, edge] = ["--ink", "--yours", "--tint", "--edge"].map((v) => style.getPropertyValue(v)) as [string, string, string, string];
  const disc = (x: number, y: number, r: number, colour: string) => {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = colour;
    c.fill();
  };
  for (const s of spots) {
    if (solid?.has(s.buyer.account)) disc(s.x, s.y, s.r, ink);
    else {
      // Empty, until money fills it.
      const line = Math.max(1, s.r * 0.14);
      disc(s.x, s.y, s.r, edge);
      disc(s.x, s.y, s.r - line, tint);
      // The money goes from left to right, as if someone walked past collecting it.
      const own = easeOut(Math.min(1, Math.max(0, progress * 1.7 - (0.7 * s.x) / width)));
      const share = 1 + (s.back - 1) * own;
      if (share > 0) disc(s.x, s.y, s.r * Math.sqrt(share), yours);
    }
    if (s.buyer.account === picked) {
      c.beginPath();
      c.arc(s.x, s.y, s.r * 1.18, 0, Math.PI * 2);
      c.lineWidth = Math.max(2, s.r * 0.22);
      c.strokeStyle = ink;
      c.stroke();
    }
  }
}

/** A coin's buyers, and what happened to whoever you pick. */
export function BuyerCrowd({ buyers, asset }: { buyers: readonly Buyer[]; asset: Asset }) {
  const { code } = asset;
  const [picked, setPicked] = useState<Buyer>();
  const byPaid = useMemo(() => [...buyers].sort((a, b) => (a.paid < b.paid ? 1 : a.paid > b.paid ? -1 : 0)), [buyers]);
  const next = () => setPicked(byPaid[(picked ? byPaid.indexOf(picked) + 1 : 0) % byPaid.length]);
  const out = buyers.filter(gotOut).length;
  const none = buyers.filter((b) => !b.back).length;
  return (
    <div className="crowd">
      <Crowd buyers={buyers} label={`${buyers.length} dots, one for each account that bought ${code}. ${out} got their money back.`} picked={picked?.account} onPick={setPicked} drain="now" />
      <div className="crowd-notes">
        <p className="crowd-key">
          One dot for each buyer, starting with whoever paid most. <strong className="back">Violet</strong> is money that came back. {out.toLocaleString("en")} of {buyers.length.toLocaleString("en")} got theirs back so far.
          {none > 0 && ` ${none.toLocaleString("en")} haven’t sold any for XLM yet, which counts as nothing back.`}
        </p>
        <div className="crowd-readout">
          <p role="status">
            {picked ? `${shortAddress(picked.account)} paid ${formatXlm(picked.paid)} XLM and got ${picked.back ? `${formatXlm(picked.back)} XLM` : "nothing"} back.` : "Tap a dot to see what happened to that buyer."}
          </p>
          {picked && <ExitNow asset={asset} account={picked.account} />}
          <button type="button" className="button" onClick={next}>
            {picked ? "Next buyer" : "Start with whoever paid most"}
          </button>
        </div>
      </div>
    </div>
  );
}
