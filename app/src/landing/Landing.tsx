// The landing page: one scroll story. Nine "acts" pin to the screen, one after another, over a
// single live 3D scene (world.ts). The last act is the footer.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MARKETS, SETTINGS } from "../chain/config";
import { useMarketLive } from "../lib/live";
import { link } from "../lib/router";
import { usd, priceDigits } from "../lib/format";
import { Wordmark } from "../ui/Logo";
import { GlitchAlonePanel, GlitchOfThreePanel, LadderPanel, RealFallPanel, StepsList, TryPanel, VaultPanel, publish } from "./Panels";
import { ACTS, clamp01, easeSliders, ramp, tell } from "./story";
import type { World } from "./world";
import "./landing.css";

const COLUMNS = [
  { name: "Oracle", key: "oracle" },
  { name: "Book", key: "mid" },
  { name: "Last trade", key: "last" },
] as const;

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const [scene, setScene] = useState<"loading" | "ready" | "none">("loading");

  useEffect(() => {
    let world: World | null = null;
    let stopped = false;
    let raf = 0;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const acts = [...root.current!.querySelectorAll<HTMLElement>(".act")];
    const header = root.current!.querySelector(".chrome");

    // the 3D part is a separate download, so the text never waits for it
    Promise.all([import("./world"), document.fonts.load('800 100px "Bricolage Grotesque"').catch(() => null)])
      .then(([{ World }]) => {
        if (stopped || !canvas.current) return;
        world = new World(canvas.current);
        setScene("ready");
      })
      .catch((e) => {
        console.warn("3D scene not available, showing the still image", e);
        if (!stopped) setScene("none");
      });

    // where each act starts and how long it stays pinned; only measured when the layout changes
    let plan: { top: number; pinned: number; screen: number }[] = [];
    const measure = () => {
      plan = acts.map((el) => {
        const screen = (el.firstElementChild as HTMLElement).offsetHeight;
        return { top: el.offsetTop, pinned: Math.max(1, el.offsetHeight - screen), screen };
      });
      world?.resize();
    };
    const watcher = new ResizeObserver(measure);
    watcher.observe(root.current!);
    watcher.observe(layer.current!);
    measure();

    const pointer = { x: 0, y: 0 };
    const sway = { x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || calm) return;
      pointer.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.y = (e.clientY / innerHeight) * 2 - 1;
    };
    addEventListener("pointermove", onPointer, { passive: true });

    let y = scrollY;
    let before = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - before) / 1000);
      before = now;
      // glide towards the real scroll position, so a mouse wheel feels as smooth as a trackpad
      const follow = calm ? 1 : 1 - Math.exp(-dt * 8);
      y += (scrollY - y) * follow;
      if (Math.abs(scrollY - y) < 0.1) y = scrollY;
      sway.x += (pointer.x - sway.x) * follow * 0.4;
      sway.y += (pointer.y - sway.y) * follow * 0.4;

      easeSliders(calm ? 1 : 1 - Math.exp(-dt * 10));
      const p = plan.map((a) => clamp01((y - a.top) / a.pinned));
      const x = plan.map((a) => clamp01((y - a.top - a.pinned) / a.screen));
      const story = tell({ p, x, t: p.reduce((sum, v) => sum + v, 0) + x.reduce((sum, v) => sum + v, 0) });

      header?.classList.toggle("scrolled", scrollY > 30);
      publish(story);
      acts.forEach((el, i) => {
        // the text fades at the edges of its act instead of sliding through the next one
        const shown = (i ? ramp(x[i - 1], 0.6, 1) : 1) * (i < acts.length - 1 ? 1 - ramp(x[i], 0, 0.4) : 1);
        el.style.setProperty("--shown", shown.toFixed(3));
        el.classList.toggle("is-off", shown < 0.02);
      });
      if (!world || document.hidden) return;
      world.render(story, calm ? 0 : now / 1000, sway, Math.abs(scrollY - y) > 1);
      const on = ramp(story.columns, 0.7, 1) * (1 - ramp(story.gone, 0, 0.3));
      labels.current.forEach((el, i) => {
        if (!el) return;
        el.style.opacity = on.toFixed(3);
        if (on <= 0) return;
        const at = world!.columnLabel(i);
        const value = story.prices[COLUMNS[i].key];
        el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`;
        el.classList.toggle("is-low", value < 1760);
        const text = usd(value, 0);
        if (el.lastElementChild!.textContent !== text) el.lastElementChild!.textContent = text;
      });
    };
    raf = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      watcher.disconnect();
      removeEventListener("pointermove", onPointer);
      world?.dispose();
    };
  }, []);

  return (
    <div className="landing" ref={root}>
      <div className={`scene-layer is-${scene}`} ref={layer} aria-hidden>
        {scene === "none" ? <img className="scene-still" src="/hero.jpg" alt="" /> : <canvas className="scene" ref={canvas} />}
        {COLUMNS.map((c, i) => (
          <div key={c.key} className="column-label" ref={(el) => void (labels.current[i] = el)}>
            <span>{c.name}</span>
            <b>$1,800</b>
          </div>
        ))}
      </div>
      <Chrome />

      <Act n={0}>
        <div className="copy">
          <h1>One bad price can't liquidate you.</h1>
          <p>Trade gold and silver with up to 10× leverage. Wickproof checks three prices and uses the middle one.</p>
          <div className="cta-row">
            <a className="btn btn-lg" href="/trade" onClick={(e) => link(e, "/trade")}>
              Start trading
            </a>
            <a className="btn btn-lg btn-ghost" href="#try">
              Try to liquidate me
            </a>
          </div>
        </div>
        <HeroTape />
      </Act>

      <Act n={1}>
        <div className="copy">
          <h2>One bad price melts a good position.</h2>
          <p>On an exchange that only reads the oracle, a single wrong print is enough. Gold never fell, but your position is gone.</p>
          <GlitchAlonePanel />
        </div>
      </Act>

      <Act n={2}>
        <div className="copy">
          <h2>Here, three prices hold you up.</h2>
          <p>The same glitch hits the oracle. The order book and the last trade don't move, so the middle price doesn't either.</p>
          <GlitchOfThreePanel />
        </div>
      </Act>

      <Act n={3} side="right">
        <div className="copy">
          <h2>A real fall is still a real fall.</h2>
          <p>When gold really drops, all three prices drop together. Any trader can then liquidate the position and earn a 1% penalty.</p>
          <RealFallPanel />
        </div>
      </Act>

      <Act n={4} side="right">
        <div className="copy">
          <h2>Now you try to liquidate it.</h2>
          <p>Long 1 oz at $1,800 with 150 USDC. Moving one price is enough on an oracle-only exchange. Here you have to move two.</p>
          <TryPanel />
        </div>
      </Act>

      <Act n={5} side="top">
        <div className="copy">
          <h2>Gold and silver, each with its own book.</h2>
          <p>Buyers on one side, sellers on the other. The books run on MagicBlock, so placing or cancelling an order costs no gas.</p>
        </div>
        <LadderPanel />
      </Act>

      <Act n={6}>
        <div className="copy">
          <h2>Your USDC stays in the vault.</h2>
          <p>Trading only changes numbers on the rollup. The money itself never leaves Solana.</p>
          <VaultPanel />
        </div>
      </Act>

      <Act n={7}>
        <div className="copy">
          <h2>Five steps, in and out.</h2>
          <StepsList />
        </div>
      </Act>

      <Act n={8} side="end">
        <div className="copy">
          <h2>Trade the metal, not the glitch.</h2>
          <div className="cta-row">
            <a className="btn btn-lg" href="/trade" onClick={(e) => link(e, "/trade")}>
              Start trading
            </a>
          </div>
        </div>
        <Footer />
      </Act>
    </div>
  );
}

/** One pinned screen of the story. Its height in landing.css decides how long it stays. */
function Act({ n, side = "left", children }: { n: number; side?: "left" | "right" | "top" | "end"; children: ReactNode }) {
  return (
    <section className={`act act-${ACTS[n]}`} id={ACTS[n]}>
      <div className={`act-screen on-${side}`}>{children}</div>
    </section>
  );
}

function Chrome() {
  const gold = useMarketLive(MARKETS[0], 1000);
  return (
    <header className="chrome">
      <a href="/" onClick={(e) => link(e, "/")}>
        <Wordmark />
      </a>
      <nav className="chrome-nav">
        <a href="#try">Simulator</a>
        <a href="#book">Order book</a>
        <a href="#steps">How it works</a>
        <a href="/docs" onClick={(e) => link(e, "/docs")}>
          Docs
        </a>
      </nav>
      {gold.online && (
        <span className="chrome-live mono">
          <span className="live-dot" /> XAU <b>{usd(gold.mark)}</b>
        </span>
      )}
      <a className="btn btn-sm" href="/trade" onClick={(e) => link(e, "/trade")}>
        Launch app
      </a>
    </header>
  );
}

/** Live mark prices under the hero. Only shown while the market can be reached. */
function HeroTape() {
  const gold = useMarketLive(MARKETS[0], 1000);
  const silver = useMarketLive(MARKETS[1], 1000);
  if (!gold.online || !silver.online) return null;
  return (
    <div className="hero-tape mono">
      {[gold, silver].map((s, i) => (
        <span key={MARKETS[i].symbol}>
          <span className="live-dot" />
          <b>{MARKETS[i].name}</b> {usd(s.mark, priceDigits(MARKETS[i].symbol))}
        </span>
      ))}
    </div>
  );
}

const RULES = [
  ["10×", "max leverage"],
  [`${SETTINGS.maintenanceMarginBps / 100}%`, "maintenance margin"],
  [`${SETTINGS.liquidationPenaltyBps / 100}%`, "liquidation penalty"],
  [`${SETTINGS.priceBandBps / 100}%`, "price band"],
  [`${SETTINGS.maxPriceAgeSecs} s`, "oldest oracle price"],
];

function Footer() {
  return (
    <footer className="foot">
      <dl className="rules">
        {RULES.map(([value, name]) => (
          <div key={name}>
            <dd>{value}</dd>
            <dt>{name}</dt>
          </div>
        ))}
      </dl>
      <div className="foot-row">
        <Wordmark />
        <nav>
          <a href="#try">Simulator</a>
          <a href="#book">Order book</a>
          <a href="#steps">How it works</a>
        <a href="/docs" onClick={(e) => link(e, "/docs")}>
          Docs
        </a>
        </nav>
        <p>
          Built by Ansh Verma, Samir Kumar and Prateek Rastogi for the Turbin3 Builders Cohort. Runs on Solana devnet with test money. Not financial advice.
        </p>
      </div>
    </footer>
  );
}
