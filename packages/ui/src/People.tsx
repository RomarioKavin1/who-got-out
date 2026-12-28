import { type Buyer, gotOut } from "@who-got-out/core";
import { useEffect, useRef } from "react";

interface Props {
  buyers: readonly Buyer[];
  /** What the picture shows, for people who can't see it. */
  label: string;
  picked?: string;
  onPick?: (b: Buyer) => void;
  /** Everyone who could have spoken, in violet. Without it, violet is whoever got their money back, and they walk out. */
  suspects?: ReadonlySet<string>;
}

interface Spot {
  buyer: Buyer;
  x: number;
  y: number;
  /** Where they walk to, if they got out. */
  out?: { x: number; y: number };
}

const TALL = 1.25; // a person's height against their width
const ARRIVE = 700;
const SPREAD = 450;
const LEAVE = 1350;
const WALK = 900;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3);
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Everyone the same size, whoever paid most first. The left (or the top, on a phone) is left empty for those who get out. */
function arrange(buyers: readonly Buyer[], width: number, height: number, room: boolean): { spots: Spot[]; cell: number } {
  const wide = width > 700;
  const left = room && wide ? width * 0.25 : 0;
  const top = room && !wide ? height * 0.24 : 0;
  let columns = 1;
  while (Math.ceil(buyers.length / columns) * ((width - left) / columns) * TALL > height - top) columns++;
  const cell = Math.min((width - left) / columns, 72);
  const sorted = [...buyers].sort((a, b) => (a.paid < b.paid ? 1 : a.paid > b.paid ? -1 : a.account < b.account ? -1 : 1));
  const beside = Math.max(1, Math.floor((wide ? left * 0.82 : width) / cell));
  let gone = 0;
  const spots = sorted.map((buyer, i) => {
    const spot: Spot = { buyer, x: left + ((i % columns) + 0.5) * cell, y: top + (Math.floor(i / columns) + 0.5) * cell * TALL };
    if (room && gotOut(buyer)) {
      spot.out = { x: ((gone % beside) + 0.5) * cell, y: (Math.floor(gone / beside) + 0.5) * cell * TALL };
      gone++;
    }
    return spot;
  });
  return { spots, cell };
}

function person(c: CanvasRenderingContext2D, x: number, y: number, size: number) {
  c.beginPath();
  c.arc(x, y - size * 0.27, size * 0.2, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.moveTo(x - size * 0.36, y + size * 0.52);
  c.lineTo(x - size * 0.36, y + size * 0.3);
  c.arc(x, y + size * 0.3, size * 0.36, Math.PI, 0);
  c.lineTo(x + size * 0.36, y + size * 0.52);
  c.fill();
}

/** Everyone who bought, as people. Those who got their money back walk out of the crowd. */
export function People({ buyers, label, picked, onPick, suspects }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const seen = useRef<{ spots: Spot[]; at: { x: number; y: number }[]; start: number; of?: readonly Buyer[] }>({ spots: [], at: [], start: 0 });

  useEffect(() => {
    const el = canvas.current!;
    const now = seen.current;
    const from = now.at;
    const fresh = now.of !== buyers;
    let frame = 0;
    let visible = false;
    const paint = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !buyers.length) return;
      const { spots, cell } = arrange(buyers, width, height, !suspects);
      now.spots = spots;
      const scale = devicePixelRatio || 1;
      el.width = Math.round(width * scale);
      el.height = Math.round(height * scale);
      const c = el.getContext("2d")!;
      c.scale(scale, scale);
      const style = getComputedStyle(el);
      const [ink, yours] = ["--ink", "--yours"].map((v) => style.getPropertyValue(v)) as [string, string];
      const time = still() ? Infinity : performance.now() - now.start;
      const leaving = spots.filter((s) => s.out).length;
      let nth = 0;
      const at: { x: number; y: number }[] = [];
      let chosen: (() => void) | undefined;
      // Large enough to see, without covering the neighbours of a small crowd.
      const big = Math.min(cell * 1.9, Math.max(cell, 40));
      spots.forEach((s, i) => {
        const a = from.length ? from[i % from.length]! : { x: s.x, y: height + cell };
        const t = ease((time - (s.x / width) * SPREAD) / ARRIVE);
        let x = a.x + (s.x - a.x) * t;
        let y = a.y + (s.y - a.y) * t;
        let violet = suspects?.has(s.buyer.account) ?? false;
        if (s.out) {
          const w = (time - LEAVE - (nth++ * 900) / Math.max(10, leaving)) / WALK;
          if (w > 0) {
            violet = true;
            const e = ease(w);
            x += (s.out.x - s.x) * e;
            // A few steps on the way.
            y += (s.out.y - s.y) * e - (w < 1 ? Math.abs(Math.sin(w * Math.PI * 5)) * cell * 0.22 : 0);
          }
        }
        at.push({ x, y });
        const draw = (size: number) => {
          c.fillStyle = violet ? yours : ink;
          person(c, x, y, size);
        };
        if (s.buyer.account === picked) {
          chosen = () => {
            c.fillStyle = style.getPropertyValue("--ground");
            person(c, x, y, big * 1.2);
            draw(big);
          };
        } else draw(cell);
      });
      chosen?.();
      now.at = at;
      if (time < LEAVE + WALK + 900) frame = requestAnimationFrame(paint);
    };
    // Not until it's in view, or nobody sees them leave.
    const look = new IntersectionObserver(
      ([e]) => {
        if (!e!.isIntersecting || visible) return;
        visible = true;
        if (fresh) {
          now.of = buyers;
          now.start = performance.now();
        }
        paint();
      },
      { threshold: 0.2 },
    );
    look.observe(el);
    const resize = new ResizeObserver(() => {
      if (!visible) return;
      cancelAnimationFrame(frame);
      paint();
    });
    resize.observe(el);
    return () => {
      look.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [buyers, picked, suspects]);

  return (
    <canvas
      ref={canvas}
      className="people"
      role="img"
      aria-label={label}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const far = (s: Spot) => Math.hypot((s.out ?? s).x - (e.clientX - box.left), (s.out ?? s).y - (e.clientY - box.top));
        const { spots } = seen.current;
        if (spots.length) onPick?.(spots.reduce((best, s) => (far(s) < far(best) ? s : best)).buyer);
      }}
    />
  );
}

/** One person, for drawing scenes with. */
export const Person = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 72 98" className={className} aria-hidden>
    <circle cx="36" cy="20" r="20" />
    <path d="M0 98V77a36 36 0 0 1 72 0v21z" />
  </svg>
);
