import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

interface Props {
  onLaunchMode: (mode: "bugfix" | "preview") => void;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.setAttribute("data-js", "");
    const items = Array.from(el.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (typeof IntersectionObserver === "undefined" || prefersReducedMotion()) {
      items.forEach((i) => i.setAttribute("data-in", ""));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.setAttribute("data-in", "");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0 },
    );
    items.forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, [root]);
}

function useScrollFrame(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let active = true;
    const run = () => {
      raf = 0;
      if (active) fnRef.current();
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([e]) => {
              active = e.isIntersecting;
              if (active) queue();
            },
            { rootMargin: "200px 0px" },
          )
        : undefined;
    io?.observe(el);
    queue();
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      io?.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref]);
}

function pinnedProgress(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  const travel = r.height - vh;
  if (travel <= 1) return clamp01((vh * 0.9 - r.top) / (vh * 0.7));
  return clamp01(-r.top / travel);
}

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

function Odometer({ value, className = "" }: { value: string; className?: string }) {
  const chars = value.split("");
  return (
    <span className={`fd-vlt-odo ${className}`}>
      <span className="fd-vlt-sr">{value}</span>
      {chars.map((c, i) => {
        const fromRight = chars.length - i;
        if (!/\d/.test(c)) {
          return (
            <span key={`s${fromRight}${c}`} className="fd-vlt-odo-sep" aria-hidden="true">
              {c}
            </span>
          );
        }
        return (
          <span key={`d${fromRight}`} className="fd-vlt-odo-col" aria-hidden="true">
            <span
              className="fd-vlt-odo-strip"
              style={{ transform: `translateY(-${Number(c) * 10}%)`, transitionDelay: `${fromRight * 22}ms` }}
            >
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

function Logo() {
  return (
    <svg className="fd-vlt-logo" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M6 7l6 10 6-10" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function Arrow() {
  return (
    <svg className="fd-vlt-arrow" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M3 8h9.5M8.5 3.5L13 8l-4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

const NAV = [
  { href: "#workspace", label: "Live Studio" },
  { href: "#platform", label: "Architecture" },
  { href: "#capabilities", label: "Instruments" },
  { href: "#metrics", label: "Benchmarks" },
];

function Nav({ onLaunchMode }: Props) {
  const [condensed, setCondensed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setCondensed(window.scrollY > 16);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const jumpTo = (mode: "bugfix" | "preview") => {
    onLaunchMode(mode);
    setOpen(false);
    document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <header className="fd-vlt-nav" data-condensed={condensed || undefined} data-open={open || undefined}>
      <div className="fd-vlt-nav-in">
        <a className="fd-vlt-brand" href="#top" aria-label="VeriPatch home">
          <Logo />
          <span>VeriPatch</span>
        </a>
        <nav className="fd-vlt-nav-links" aria-label="Primary">
          {NAV.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="fd-vlt-nav-cta">
          <button type="button" className="fd-vlt-nav-signin" onClick={() => jumpTo("bugfix")}>
            FAIL → PASS Engine
          </button>
          <button type="button" className="fd-vlt-btn fd-vlt-btn-sm" onClick={() => jumpTo("preview")}>
            What If Studios
          </button>
          <button
            type="button"
            className="fd-vlt-burger"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <span />
            <span />
          </button>
        </div>
      </div>
      <div className="fd-vlt-sheet" hidden={!open}>
        {NAV.map((n) => (
          <a key={n.href} href={n.href} onClick={() => setOpen(false)}>
            {n.label}
          </a>
        ))}
        <button type="button" className="fd-vlt-btn" onClick={() => jumpTo("preview")}>
          Open What If Studios <Arrow />
        </button>
      </div>
    </header>
  );
}

type ProofEvent = { id: number; stage: string; detail: string; badge: string; ok: boolean };
const STREAM_EVENTS: Omit<ProofEvent, "id">[] = [
  { stage: "esbuild React Live", detail: "client/src/App.jsx · 0 errors", badge: "SAFE", ok: true },
  { stage: "Hinglish Intent Parse", detail: "“theme ko blue kar do” → 14 tokens", badge: "99.4%", ok: true },
  { stage: "Sandbox Repro Gate", detail: "pytest tests/test_auth.py", badge: "FAIL→PASS", ok: true },
  { stage: "AST Symbol Graph", detail: "49 functions & JSX components indexed", badge: "INDEXED", ok: true },
  { stage: "GitHub PR Shipper", detail: "veripatch/sim-ui-update → main", badge: "PR #42", ok: true },
];

function VerificationCard() {
  const cardRef = useRef<HTMLDivElement>(null);
  const [symbolsCount, setSymbolsCount] = useState(14820);
  const [events, setEvents] = useState<ProofEvent[]>([
    { id: -1, stage: "What If Studios Live", detail: "UniMart → SamiMart + Top Search", badge: "SAFE", ok: true },
    { id: -2, stage: "Docker Sandbox Gate", detail: "Reproduced bug → verified fix", badge: "PASS", ok: true },
    { id: -3, stage: "AST Blast Radius", detail: "2 files touched · 0 regressions", badge: "0 BREAK", ok: true },
  ]);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    let i = 0;
    let visible = true;
    const el = cardRef.current;
    const io =
      el && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([e]) => (visible = e.isIntersecting))
        : undefined;
    if (el) io?.observe(el);
    const id = window.setInterval(() => {
      if (!visible || document.hidden) return;
      const ev = STREAM_EVENTS[i % STREAM_EVENTS.length];
      i += 1;
      setSymbolsCount((c) => c + 49);
      setEvents((list) => [{ ...ev, id: i }, ...list].slice(0, 3));
    }, 2600);
    return () => {
      window.clearInterval(id);
      io?.disconnect();
    };
  }, []);

  useEffect(() => {
    const card = cardRef.current;
    if (!card || prefersReducedMotion()) return;
    const zone = card.closest<HTMLElement>(".fd-vlt-hero") ?? card;
    const s = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, gx: 50, gy: 30 };
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - (last || now)) / 1000 || 0.016);
      last = now;
      const k = 380;
      const c = 30;
      s.vx += (k * (s.tx - s.x) - c * s.vx) * dt;
      s.vy += (k * (s.ty - s.y) - c * s.vy) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      card.style.setProperty("--rx", `${s.y.toFixed(3)}deg`);
      card.style.setProperty("--ry", `${s.x.toFixed(3)}deg`);
      card.style.setProperty("--gx", `${s.gx}%`);
      card.style.setProperty("--gy", `${s.gy}%`);
      const settled =
        Math.abs(s.tx - s.x) < 0.01 && Math.abs(s.ty - s.y) < 0.01 && Math.abs(s.vx) < 0.01 && Math.abs(s.vy) < 0.01;
      raf = settled ? 0 : requestAnimationFrame(step);
    };
    const kick = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(step);
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const r = card.getBoundingClientRect();
      const px = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const py = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      s.tx = Math.max(-1, Math.min(1, px)) * 9;
      s.ty = Math.max(-1, Math.min(1, py)) * -7;
      s.gx = Math.round(clamp01((e.clientX - r.left) / r.width) * 100);
      s.gy = Math.round(clamp01((e.clientY - r.top) / r.height) * 100);
      kick();
    };
    const leave = () => {
      s.tx = 0;
      s.ty = 0;
      s.gx = 50;
      s.gy = 30;
      kick();
    };
    zone.addEventListener("pointermove", move);
    zone.addEventListener("pointerleave", leave);
    return () => {
      zone.removeEventListener("pointermove", move);
      zone.removeEventListener("pointerleave", leave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="fd-vlt-card-wrap">
      <span className="fd-vlt-fig" aria-hidden="true">
        Fig. 01, Verification ledger, live
      </span>
      <div ref={cardRef} className="fd-vlt-card" aria-label="Live verification telemetry">
        <div className="fd-vlt-card-glare" aria-hidden="true" />
        <div className="fd-vlt-card-top">
          <span className="fd-vlt-mono">AST + Sandbox · Runtime</span>
          <span className="fd-vlt-live">
            <i aria-hidden="true" /> Live
          </span>
        </div>
        <div className="fd-vlt-card-bal" aria-live="polite">
          <Odometer value={symbolsCount.toLocaleString("en-US")} />
          <span className="fd-vlt-card-cur" style={{ marginLeft: 8, marginTop: "0.42em" }}>
            symbols verified
          </span>
        </div>
        <div className="fd-vlt-card-meta">
          <span>Engine: esbuild + Docker</span>
          <span>Languages: EN · HI · HINGLISH</span>
        </div>
        <svg className="fd-vlt-spark" viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true">
          <path
            d="M0 54 L22 50 L44 48 L66 44 L88 38 L110 40 L132 32 L154 34 L176 26 L198 28 L220 20 L242 22 L264 14 L286 15 L320 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M0 54 L22 50 L44 48 L66 44 L88 38 L110 40 L132 32 L154 34 L176 26 L198 28 L220 20 L242 22 L264 14 L286 15 L320 6 L320 64 L0 64Z"
            fill="currentColor"
            opacity="0.06"
          />
        </svg>
        <ul className="fd-vlt-txns">
          {events.map((t) => (
            <li key={t.id} className="fd-vlt-txn">
              <span className="fd-vlt-txn-dot" data-in={t.ok || undefined} aria-hidden="true" />
              <span className="fd-vlt-txn-who">
                <b>{t.stage}</b>
                <small>{t.detail}</small>
              </span>
              <span className="fd-vlt-txn-amt">{t.badge}</span>
            </li>
          ))}
        </ul>
      </div>
      <span className="fd-vlt-dim fd-vlt-dim-x" aria-hidden="true">
        <i />
        440
        <i />
      </span>
    </div>
  );
}

function Hero({ onLaunchMode }: Props) {
  const launch = (mode: "bugfix" | "preview") => {
    onLaunchMode(mode);
    document.getElementById("workspace")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <section className="fd-vlt-hero fd-vlt-grid-bg" id="top">
      <div className="fd-vlt-wrap fd-vlt-hero-in">
        <div className="fd-vlt-hero-copy">
          <p className="fd-vlt-eyebrow fd-vlt-rise" style={{ "--d": "0ms" } as CSSProperties}>
            <span className="fd-vlt-tag">What If Studios</span> Live React simulation in English, Hindi &amp; Hinglish
          </p>
          <h1 className="fd-vlt-h1">
            <span className="fd-vlt-mask">
              <span style={{ "--d": "80ms" } as CSSProperties}>Patches that</span>
            </span>
            <span className="fd-vlt-mask">
              <span style={{ "--d": "170ms" } as CSSProperties}>hold their</span>
            </span>
            <span className="fd-vlt-mask">
              <span style={{ "--d": "260ms" } as CSSProperties}>
                line<span className="fd-vlt-dot">.</span>
              </span>
            </span>
          </h1>
          <p className="fd-vlt-lede fd-vlt-rise" style={{ "--d": "420ms" } as CSSProperties}>
            Speak or type any change in English, Hindi, or Hinglish. VeriPatch indexes your AST, renders a live
            Before/After React preview, proves tests move from FAIL to PASS, and opens a clean GitHub PR.
          </p>
          <div className="fd-vlt-ctas fd-vlt-rise" style={{ "--d": "520ms" } as CSSProperties}>
            <button type="button" className="fd-vlt-btn" onClick={() => launch("preview")}>
              Open What If Studios <Arrow />
            </button>
            <button type="button" className="fd-vlt-btn fd-vlt-btn-ghost" onClick={() => launch("bugfix")}>
              Run Bug Repro (FAIL → PASS)
            </button>
          </div>
          <p className="fd-vlt-fine fd-vlt-rise" style={{ "--d": "600ms" } as CSSProperties}>
            Zero blind merges · Self-healing esbuild bundler · Direct GitHub PR shipping
          </p>
        </div>
        <div className="fd-vlt-hero-card fd-vlt-rise" style={{ "--d": "300ms" } as CSSProperties}>
          <VerificationCard />
        </div>
      </div>
      <div className="fd-vlt-wrap">
        <dl className="fd-vlt-ticker">
          {[
            ["FAIL → PASS", "mandatory sandbox proof gate"],
            ["3 Languages", "English, Hindi & Hinglish voice"],
            ["< 3.5s", "live React esbuild bundle preview"],
            ["1-Click PR", "verified diff pushed to GitHub"],
          ].map(([k, v], i) => (
            <div key={k} className="fd-vlt-rise" style={{ "--d": `${680 + i * 70}ms` } as CSSProperties}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <span className="fd-vlt-reg fd-vlt-reg-tl" aria-hidden="true" />
      <span className="fd-vlt-reg fd-vlt-reg-tr" aria-hidden="true" />
      <span className="fd-vlt-spec" aria-hidden="true">
        AST · SANDBOX · ESBUILD · GITHUB PR
      </span>
    </section>
  );
}

const STEPS = [
  {
    k: "01",
    t: "Multilingual voice & text intent.",
    d: "Dictate via WisprFlow or type naturally in English, Hindi, or Hinglish—VeriPatch extracts exact target components, colors, layouts, or failing behavior.",
  },
  {
    k: "02",
    t: "AST symbol & component graph.",
    d: "Parses Python functions, classes, and React JSX/TSX trees so edits land on real components without breaking imports or exports.",
  },
  {
    k: "03",
    t: "Live Before / After React preview.",
    d: "Bundles both the baseline repo and your simulated edit via local esbuild so you inspect real interactive UI side-by-side before touching main.",
  },
  {
    k: "04",
    t: "Verified diff & GitHub PR.",
    d: "Runs static, AST, and sandbox regression gates—then ships a minimal unified diff to a new branch and opens a Pull Request.",
  },
];

const PIECES: Record<string, [number, number]> = {
  side: [0.02, 0.16],
  bal: [0.06, 0.22],
  flow: [0.26, 0.44],
  card: [0.5, 0.66],
  txns: [0.72, 0.86],
  appr: [0.78, 0.92],
};

function PlatformArchitecture() {
  const outer = useRef<HTMLElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const reduced = useRef(false);
  useEffect(() => {
    reduced.current = prefersReducedMotion();
  }, []);
  useScrollFrame(outer, () => {
    const el = outer.current;
    if (!el) return;
    const p = reduced.current ? 1 : pinnedProgress(el);
    el.querySelectorAll<HTMLElement>("[data-piece]").forEach((n) => {
      const [a, b] = PIECES[n.dataset.piece ?? ""] ?? [0, 1];
      n.style.setProperty("--t", easeOut(clamp01((p - a) / (b - a))).toFixed(3));
    });
    const idx = p < 0.24 ? 0 : p < 0.48 ? 1 : p < 0.7 ? 2 : 3;
    el.querySelectorAll<HTMLElement>("[data-step]").forEach((n, i) => {
      if (i === idx) n.setAttribute("data-active", "");
      else n.removeAttribute("data-active");
    });
    el.style.setProperty("--p", p.toFixed(3));
    if (readout.current) readout.current.textContent = `${String(Math.round(p * 100)).padStart(3, "0")}%`;
  });

  return (
    <section ref={outer} className="fd-vlt-plat" id="platform">
      <div className="fd-vlt-plat-stick">
        <div className="fd-vlt-wrap fd-vlt-plat-grid">
          <div className="fd-vlt-plat-copy">
            <p className="fd-vlt-label">02, Architecture</p>
            <h2 className="fd-vlt-h2">
              Six modules.
              <br />
              Zero blind merges.
            </h2>
            <ol className="fd-vlt-steps">
              {STEPS.map((s, i) => (
                <li key={s.k} data-step="" data-active={i === 0 || undefined}>
                  <span className="fd-vlt-step-k">{s.k}</span>
                  <div>
                    <h3>{s.t}</h3>
                    <p>{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="fd-vlt-plat-bar" aria-hidden="true">
              <i />
              <span ref={readout}>000%</span>
            </div>
          </div>

          <div className="fd-vlt-dash-wrap" aria-label="VeriPatch verification pipeline blueprint" role="img">
            <div className="fd-vlt-dash">
              <div className="fd-vlt-dash-chrome">
                <span />
                <span />
                <span />
                <em>veripatch.studio/pipeline</em>
              </div>
              <div className="fd-vlt-dash-body">
                {(["side", "bal", "flow", "card", "txns", "appr"] as const).map((k, i) => (
                  <div key={k} className={`fd-vlt-slot fd-vlt-slot-${k}`} aria-hidden="true">
                    <span>{String.fromCharCode(65 + i)}</span>
                  </div>
                ))}

                <div className="fd-vlt-piece fd-vlt-slot-side" data-piece="side" style={{ "--dx": "-80px", "--dy": "0px" } as CSSProperties}>
                  <div className="fd-vlt-side">
                    <b>
                      <Logo /> VeriPatch Engine
                    </b>
                    {["Voice Brief", "AST Graph", "Repro Gate", "What If UI", "Diff Audit", "GitHub PR"].map((n, i) => (
                      <span key={n} data-on={i === 3 || undefined}>
                        {n}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="fd-vlt-piece fd-vlt-slot-bal" data-piece="bal" style={{ "--dx": "0px", "--dy": "-60px" } as CSSProperties}>
                  <div className="fd-vlt-tile">
                    <small>Verification coverage · Live repo</small>
                    <strong>100% Proof-Gated</strong>
                    <span className="fd-vlt-delta">▲ Every patch verified before PR</span>
                    <div className="fd-vlt-split">
                      <i style={{ width: "45%" }} />
                      <i style={{ width: "25%" }} />
                      <i style={{ width: "20%" }} />
                      <i style={{ width: "10%" }} />
                    </div>
                    <div className="fd-vlt-legend">
                      <span>AST 45%</span>
                      <span>esbuild 25%</span>
                      <span>Sandbox 20%</span>
                      <span>Diff 10%</span>
                    </div>
                  </div>
                </div>

                <div className="fd-vlt-piece fd-vlt-slot-flow" data-piece="flow" style={{ "--dx": "90px", "--dy": "40px" } as CSSProperties}>
                  <div className="fd-vlt-tile">
                    <small>Patch convergence · Self-healing loop</small>
                    <div className="fd-vlt-bars">
                      {[92, 84, 96, 88, 99, 94, 100, 95, 98, 97, 100, 100].map((h, i) => (
                        <span key={i}>
                          <i style={{ height: `${h}%` }} />
                          <i style={{ height: `${Math.round(h * 0.55)}%` }} />
                        </span>
                      ))}
                    </div>
                    <span className="fd-vlt-runway">Self-healing JSX &amp; esbuild fallback active</span>
                  </div>
                </div>

                <div className="fd-vlt-piece fd-vlt-slot-card" data-piece="card" style={{ "--dx": "120px", "--dy": "-30px" } as CSSProperties}>
                  <div className="fd-vlt-mini-card">
                    <div>
                      <Logo />
                      <span>Sandbox</span>
                    </div>
                    <span className="fd-vlt-mini-pan">MODE · REACT_LIVE</span>
                    <div className="fd-vlt-mini-foot">
                      <span>esbuild bundle</span>
                      <span>0.42s compile</span>
                    </div>
                    <i className="fd-vlt-mini-meter" style={{ "--m": "0.94" } as CSSProperties} />
                  </div>
                </div>

                <div className="fd-vlt-piece fd-vlt-slot-txns" data-piece="txns" style={{ "--dx": "0px", "--dy": "80px" } as CSSProperties}>
                  <div className="fd-vlt-tile fd-vlt-table">
                    <small>Recent verification trace</small>
                    {[
                      ["01", "Intent Parse", "Hinglish → UI", "OK"],
                      ["02", "AST Index", "49 symbols", "OK"],
                      ["03", "React Live", "Before / After", "SAFE"],
                      ["04", "GitHub PR", "Branch pushed", "READY"],
                    ].map((r) => (
                      <div key={r[1]} className="fd-vlt-row">
                        <span>{r[0]}</span>
                        <span>{r[1]}</span>
                        <span>{r[2]}</span>
                        <span>{r[3]}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="fd-vlt-piece fd-vlt-slot-appr" data-piece="appr" style={{ "--dx": "60px", "--dy": "70px" } as CSSProperties}>
                  <div className="fd-vlt-tile fd-vlt-appr">
                    <small>Ready to ship</small>
                    <strong>Verified Diff</strong>
                    <span>0 AST regressions detected</span>
                    <div className="fd-vlt-appr-btns">
                      <span>Inspect</span>
                      <span>Accept &amp; Open PR</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <span className="fd-vlt-fig fd-vlt-fig-b" aria-hidden="true">
              Fig. 02, VeriPatch execution pipeline, assembled from six modules
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

const CAPS: { k: string; t: string; d: string; specs: [string, string][]; art: ReactNode }[] = [
  {
    k: "01",
    t: "What If Studios",
    d: "Simulate any UI or code change on a live React repo and compare Before vs. After side-by-side in real time.",
    specs: [
      ["Bundler", "Local esbuild"],
      ["Preview", "Live React DOM"],
      ["Fallback", "Self-healing"],
    ],
    art: (
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <rect x="22" y="20" width="70" height="80" fill="none" stroke="currentColor" />
        <rect x="108" y="20" width="70" height="80" fill="currentColor" opacity="0.9" />
        <path d="M96 60h8" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    k: "02",
    t: "Multilingual Voice",
    d: "Built for WisprFlow dictation in English, Hindi, and Hinglish—capturing colloquial developer commands accurately.",
    specs: [
      ["Languages", "EN · HI · Hinglish"],
      ["Brand Renames", "Split-JSX aware"],
      ["Latency", "< 2 seconds"],
    ],
    art: (
      <svg viewBox="0 0 200 120" aria-hidden="true">
        {[36, 56, 76, 96, 116, 136, 156].map((x, i) => {
          const h = [22, 46, 70, 84, 62, 38, 24][i];
          return <rect key={x} x={x} y={60 - h / 2} width="6" height={h} fill="currentColor" opacity={0.4 + (i % 3) * 0.25} />;
        })}
      </svg>
    ),
  },
  {
    k: "03",
    t: "FAIL → PASS Proof",
    d: "Generates a failing reproduction test first, verifies the bug exists, then proves your patch turns the suite green.",
    specs: [
      ["Gate 1", "Verified FAIL"],
      ["Gate 2", "Verified PASS"],
      ["Retries", "Autonomous loop"],
    ],
    art: (
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <circle cx="62" cy="60" r="28" fill="none" stroke="currentColor" strokeDasharray="3 3" />
        <circle cx="138" cy="60" r="28" fill="currentColor" opacity="0.9" />
        <path d="M92 60h16" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
  {
    k: "04",
    t: "AST Symbol Graph",
    d: "Indexes functions, classes, and React components across monorepos so patches target exact AST boundaries.",
    specs: [
      ["Parsers", "Python + JS/TSX"],
      ["Monorepo", "Client/Server aware"],
      ["Safety", "Export preserved"],
    ],
    art: (
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <circle cx="100" cy="26" r="6" fill="currentColor" />
        <circle cx="56" cy="70" r="6" fill="currentColor" />
        <circle cx="144" cy="70" r="6" fill="currentColor" />
        <circle cx="100" cy="98" r="6" fill="currentColor" />
        <path d="M100 26L56 70M100 26L144 70M56 70L100 98M144 70L100 98" stroke="currentColor" />
      </svg>
    ),
  },
  {
    k: "05",
    t: "Impact & Risk Audit",
    d: "Computes blast radius, flags breaking API/prop changes, and surfaces concise risk notes before shipping.",
    specs: [
      ["Verdicts", "SAFE · WARN · BREAK"],
      ["Checks", "Static + AST"],
      ["Diff", "Cumulative unified"],
    ],
    art: (
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <path d="M100 18l54 20v32c0 26-22 44-54 52-32-8-54-26-54-52V38z" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M82 62l12 12 24-26" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    ),
  },
  {
    k: "06",
    t: "One-Click GitHub PR",
    d: "Creates a clean feature branch, commits the verified unified diff, and opens a ready-to-merge Pull Request.",
    specs: [
      ["Branching", "Isolated PR branch"],
      ["Auth", "Env or custom PAT"],
      ["Output", "Live GitHub PR URL"],
    ],
    art: (
      <svg viewBox="0 0 200 120" aria-hidden="true">
        <circle cx="64" cy="34" r="7" fill="currentColor" />
        <circle cx="64" cy="88" r="7" fill="currentColor" />
        <circle cx="136" cy="60" r="7" fill="currentColor" />
        <path d="M64 41v40M64 48c32 0 40 12 65 12" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    ),
  },
];

function Capabilities() {
  const outer = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const dist = useRef(0);
  const reduced = useRef(false);

  useEffect(() => {
    reduced.current = prefersReducedMotion();
    const o = outer.current;
    const t = track.current;
    if (!o || !t) return;
    const measure = () => {
      if (reduced.current) {
        o.style.height = "";
        return;
      }
      dist.current = Math.max(0, t.scrollWidth - t.clientWidth);
      o.style.height = `${dist.current + window.innerHeight}px`;
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(t);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useScrollFrame(outer, () => {
    const o = outer.current;
    const t = track.current;
    if (!o || !t || reduced.current) return;
    const r = o.getBoundingClientRect();
    const p = dist.current > 0 ? clamp01(-r.top / dist.current) : 0;
    t.style.setProperty("--x", `${(-p * dist.current).toFixed(1)}px`);
    o.style.setProperty("--p", p.toFixed(4));
    if (count.current) count.current.textContent = String(Math.min(CAPS.length, 1 + Math.floor(p * CAPS.length * 0.999))).padStart(2, "0");
  });

  return (
    <section ref={outer} className="fd-vlt-caps" id="capabilities" aria-label="Capabilities">
      <div className="fd-vlt-caps-stick">
        <div className="fd-vlt-wrap fd-vlt-caps-head">
          <div>
            <p className="fd-vlt-label fd-vlt-on-dark">03, Instruments</p>
            <h2 className="fd-vlt-h2">Six instruments. One proof engine.</h2>
          </div>
          <p className="fd-vlt-caps-count" aria-hidden="true">
            <span ref={count}>01</span> / {String(CAPS.length).padStart(2, "0")}
          </p>
        </div>
        <div ref={track} className="fd-vlt-caps-track" tabIndex={0} aria-label="Instruments, scroll horizontally">
          {CAPS.map((c) => (
            <article key={c.k} className="fd-vlt-cap">
              <div className="fd-vlt-cap-top">
                <span className="fd-vlt-mono">{c.k}</span>
                <span className="fd-vlt-mono">VeriPatch / {c.t}</span>
              </div>
              <div className="fd-vlt-cap-art">{c.art}</div>
              <h3>{c.t}</h3>
              <p>{c.d}</p>
              <dl>
                {c.specs.map(([a, b]) => (
                  <div key={a}>
                    <dt>{a}</dt>
                    <dd>{b}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
          <div className="fd-vlt-cap-end" aria-hidden="true" />
        </div>
        <div className="fd-vlt-wrap">
          <div className="fd-vlt-caps-progress" aria-hidden="true">
            <i />
          </div>
        </div>
      </div>
    </section>
  );
}

export function VaultShowcase({ onLaunchMode }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useReveal(root);
  return (
    <div ref={root} className="fd-vlt">
      <style>{css}</style>
      <Nav onLaunchMode={onLaunchMode} />
      <Hero onLaunchMode={onLaunchMode} />
      <PlatformArchitecture />
      <Capabilities />
    </div>
  );
}

const css = `
.fd-vlt {
  --fd-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --fd-ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --fd-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --fd-dur-1: 120ms;
  --fd-dur-2: 240ms;
  --fd-dur-3: 420ms;
  --fd-dur-4: 700ms;

  --fd-vlt-ink: #0b0b0c;
  --fd-vlt-ink-2: #1c1c1f;
  --fd-vlt-paper: #ffffff;
  --fd-vlt-canvas: #f4f4f5;
  --fd-vlt-mute: #5e5e66;
  --fd-vlt-mute-dark: #a1a1aa;
  --fd-vlt-line: rgba(11, 11, 12, 0.1);
  --fd-vlt-line-2: rgba(11, 11, 12, 0.2);
  --fd-vlt-line-dark: rgba(255, 255, 255, 0.12);
  --fd-vlt-sans: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter Variable", "Inter", "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif;
  --fd-vlt-mono: ui-monospace, "SF Mono", "JetBrains Mono Variable", "JetBrains Mono", Menlo, Consolas, monospace;
  --fd-vlt-nav-h: 64px;

  position: relative;
  display: block;
  margin: 0;
  padding: 0;
  background: var(--fd-vlt-paper);
  color: var(--fd-vlt-ink);
  font: 400 1rem/1.5 var(--fd-vlt-sans);
  letter-spacing: -0.005em;
  text-align: left;
  -webkit-font-smoothing: antialiased;
  overflow-x: clip;
  border-bottom: 1px solid var(--fd-vlt-ink);
}
.fd-vlt, .fd-vlt *, .fd-vlt *::before, .fd-vlt *::after { box-sizing: border-box; }
.fd-vlt :where(h1, h2, h3, h4, p, ul, ol, li, dl, dt, dd, figure, figcaption, blockquote, header, section, nav, article) {
  margin: 0; padding: 0; border: 0; font: inherit; color: inherit; letter-spacing: inherit; background: none;
}
.fd-vlt :where(ul, ol) { list-style: none; }
.fd-vlt :where(a) { color: inherit; text-decoration: none; }
.fd-vlt :where(button) {
  appearance: none; -webkit-appearance: none; margin: 0; padding: 0; border: 0; background: none;
  font: inherit; color: inherit; letter-spacing: inherit; text-align: inherit; cursor: pointer; line-height: inherit;
}
.fd-vlt :where(svg) { display: block; overflow: visible; }
.fd-vlt :where(b, strong) { font-weight: 600; }
.fd-vlt-sr { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

.fd-vlt-wrap { width: 100%; max-width: 1280px; margin: 0 auto; padding: 0 32px; }
.fd-vlt-mono { font: 500 0.6875rem/1.4 var(--fd-vlt-mono); letter-spacing: 0.08em; text-transform: uppercase; }
.fd-vlt-label { font: 500 0.75rem/1.4 var(--fd-vlt-mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--fd-vlt-mute); }
.fd-vlt-on-dark { color: var(--fd-vlt-mute-dark); }
.fd-vlt-h2 { margin-top: 18px; font: 600 clamp(2rem, 4.6vw, 4rem)/1 var(--fd-vlt-sans); letter-spacing: -0.04em; }

.fd-vlt-grid-bg { position: relative; isolation: isolate; }
.fd-vlt-grid-bg::before {
  content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none;
  background-image:
    linear-gradient(to right, rgba(11,11,12,0.07) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(11,11,12,0.07) 1px, transparent 1px),
    linear-gradient(to right, rgba(11,11,12,0.03) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(11,11,12,0.03) 1px, transparent 1px);
  background-size: 96px 96px, 96px 96px, 24px 24px, 24px 24px;
  background-position: center top;
  -webkit-mask-image: radial-gradient(ellipse 80% 70% at 50% 40%, #000 40%, transparent 100%);
  mask-image: radial-gradient(ellipse 80% 70% at 50% 40%, #000 40%, transparent 100%);
}

.fd-vlt-btn {
  display: inline-flex; align-items: center; gap: 10px; height: 48px; padding: 0 22px;
  border: 1px solid var(--fd-vlt-ink); border-radius: 0; background: var(--fd-vlt-ink); color: var(--fd-vlt-paper);
  font: 500 0.9375rem/1 var(--fd-vlt-sans); letter-spacing: -0.005em; text-decoration: none; white-space: nowrap;
  transition: transform var(--fd-dur-1) var(--fd-ease-out), background-color var(--fd-dur-2) var(--fd-ease-out);
}
.fd-vlt-btn:hover { background: var(--fd-vlt-ink-2); }
.fd-vlt-btn:active { transform: scale(0.96); }
.fd-vlt-btn .fd-vlt-arrow { transition: transform var(--fd-dur-2) var(--fd-spring); }
.fd-vlt-btn:hover .fd-vlt-arrow { transform: translateX(3px); }
.fd-vlt-btn-sm { height: 36px; padding: 0 14px; font-size: 0.8125rem; }
.fd-vlt-btn-ghost { background: transparent; color: var(--fd-vlt-ink); border-color: var(--fd-vlt-line-2); }
.fd-vlt-btn-ghost:hover { background: var(--fd-vlt-canvas); border-color: var(--fd-vlt-ink); }
.fd-vlt-tag {
  display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border: 1px solid var(--fd-vlt-ink);
  font: 600 0.625rem/1 var(--fd-vlt-mono); letter-spacing: 0.08em; text-transform: uppercase;
}

.fd-vlt-nav {
  position: sticky; top: 0; z-index: 50; display: block;
  background: rgba(255,255,255,0.88); border-bottom: 1px solid var(--fd-vlt-line);
  -webkit-backdrop-filter: saturate(180%) blur(16px); backdrop-filter: saturate(180%) blur(16px);
}
.fd-vlt-nav-in {
  display: flex; align-items: center; gap: 32px; max-width: 1280px; margin: 0 auto; padding: 0 32px;
  height: var(--fd-vlt-nav-h); transition: height var(--fd-dur-3) var(--fd-ease-out);
}
.fd-vlt-nav[data-condensed] .fd-vlt-nav-in { height: 52px; }
.fd-vlt-brand { display: inline-flex; align-items: center; gap: 10px; font: 600 1.0625rem/1 var(--fd-vlt-sans); letter-spacing: -0.02em; color: var(--fd-vlt-ink); }
.fd-vlt-nav-links { display: flex; gap: 28px; margin-right: auto; }
.fd-vlt-nav-links a, .fd-vlt-nav-signin { font: 450 0.875rem/1 var(--fd-vlt-sans); color: var(--fd-vlt-mute); transition: color var(--fd-dur-1) linear; }
.fd-vlt-nav-links a:hover, .fd-vlt-nav-signin:hover { color: var(--fd-vlt-ink); }
.fd-vlt-nav-cta { display: flex; align-items: center; gap: 18px; margin-left: auto; }
.fd-vlt-burger { display: none; width: 40px; height: 40px; position: relative; }
.fd-vlt-burger span { position: absolute; left: 11px; right: 11px; height: 1.5px; background: var(--fd-vlt-ink); }
.fd-vlt-burger span:first-child { top: 16px; }
.fd-vlt-burger span:last-child { top: 23px; }
.fd-vlt-sheet { display: grid; gap: 4px; padding: 8px 20px 20px; border-top: 1px solid var(--fd-vlt-line); }
.fd-vlt-sheet[hidden] { display: none; }
.fd-vlt-sheet a:not(.fd-vlt-btn) { display: block; padding: 14px 0; border-bottom: 1px solid var(--fd-vlt-line); font: 500 1.25rem/1.2 var(--fd-vlt-sans); }

.fd-vlt-hero { padding: 48px 0 0; min-height: 88vh; display: flex; flex-direction: column; justify-content: center; }
.fd-vlt-hero-in { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr); gap: 48px; align-items: center; }
.fd-vlt-eyebrow { display: inline-flex; align-items: center; gap: 12px; font: 500 0.875rem/1.3 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-h1 { margin-top: 24px; font: 600 clamp(3rem, 7.6vw, 7rem)/0.94 var(--fd-vlt-sans); letter-spacing: -0.055em; color: var(--fd-vlt-ink); }
.fd-vlt-mask { display: block; overflow: hidden; padding-bottom: 0.06em; margin-bottom: -0.06em; }
.fd-vlt-mask > span { display: block; animation: fd-vlt-mask 950ms var(--fd-ease-out) both; animation-delay: var(--d, 0ms); }
.fd-vlt-dot { color: var(--fd-vlt-mute); }
@keyframes fd-vlt-mask { from { transform: translateY(105%); } to { transform: none; } }
.fd-vlt-rise { animation: fd-vlt-rise 850ms var(--fd-ease-out) both; animation-delay: var(--d, 0ms); }
@keyframes fd-vlt-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
.fd-vlt-lede { margin-top: 24px; max-width: 36em; font: 400 clamp(1.05rem, 1.35vw, 1.2rem)/1.5 var(--fd-vlt-sans); letter-spacing: -0.012em; color: var(--fd-vlt-mute); }
.fd-vlt-ctas { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 32px; }
.fd-vlt-fine { margin-top: 16px; font: 400 0.8125rem/1.4 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-hero-card { justify-self: end; width: 100%; max-width: 440px; }
.fd-vlt-ticker { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); margin-top: 64px; border-top: 1px solid var(--fd-vlt-ink); }
.fd-vlt-ticker > div { padding: 18px 20px 24px 0; border-right: 1px solid var(--fd-vlt-line); }
.fd-vlt-ticker > div + div { padding-left: 20px; }
.fd-vlt-ticker > div:last-child { border-right: 0; }
.fd-vlt-ticker dt { font: 600 1.45rem/1.1 var(--fd-vlt-sans); letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.fd-vlt-ticker dd { margin-top: 6px; font: 400 0.8125rem/1.4 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-reg { position: absolute; width: 18px; height: 18px; pointer-events: none; }
.fd-vlt-reg::before, .fd-vlt-reg::after { content: ""; position: absolute; background: var(--fd-vlt-ink); }
.fd-vlt-reg::before { left: 8.5px; top: 0; width: 1px; height: 18px; }
.fd-vlt-reg::after { top: 8.5px; left: 0; height: 1px; width: 18px; }
.fd-vlt-reg-tl { top: 24px; left: 24px; }
.fd-vlt-reg-tr { top: 24px; right: 24px; }
.fd-vlt-spec { position: absolute; right: 32px; bottom: 14px; font: 500 0.625rem/1 var(--fd-vlt-mono); letter-spacing: 0.12em; color: var(--fd-vlt-mute); }

.fd-vlt-card-wrap { position: relative; perspective: 1100px; padding: 28px 0 32px; }
.fd-vlt-fig { position: absolute; top: 0; left: 0; font: 500 0.6875rem/1 var(--fd-vlt-mono); letter-spacing: 0.06em; color: var(--fd-vlt-mute); }
.fd-vlt-fig-b { top: auto; bottom: -28px; }
.fd-vlt-card {
  --rx: 0deg; --ry: 0deg; --gx: 50%; --gy: 30%;
  position: relative; overflow: hidden; padding: 26px 26px 10px;
  background: var(--fd-vlt-paper); color: var(--fd-vlt-ink); border: 1px solid var(--fd-vlt-ink);
  box-shadow: 14px 14px 0 -1px var(--fd-vlt-canvas), 14px 14px 0 0 var(--fd-vlt-line-2);
  transform: rotateX(var(--rx)) rotateY(var(--ry)); transform-style: preserve-3d; will-change: transform;
}
.fd-vlt-card-glare { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(420px circle at var(--gx) var(--gy), rgba(11,11,12,0.05), transparent 60%); }
.fd-vlt-card-top { display: flex; justify-content: space-between; align-items: center; color: var(--fd-vlt-mute); }
.fd-vlt-live { display: inline-flex; align-items: center; gap: 6px; font: 500 0.6875rem/1 var(--fd-vlt-mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--fd-vlt-ink); }
.fd-vlt-live i { width: 6px; height: 6px; border-radius: 50%; background: #16a34a; animation: fd-vlt-pulse 1.6s var(--fd-ease-in-out) infinite; }
@keyframes fd-vlt-pulse { 50% { opacity: 0.25; } }
.fd-vlt-card-bal { display: flex; align-items: flex-start; gap: 4px; margin-top: 22px; font: 600 clamp(1.85rem, 3vw, 2.5rem)/1.1 var(--fd-vlt-sans); letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }
.fd-vlt-card-cur { font-size: 0.45em; color: var(--fd-vlt-mute); letter-spacing: 0; }
.fd-vlt-card-meta { display: flex; gap: 18px; margin-top: 10px; font: 500 0.6875rem/1.3 var(--fd-vlt-mono); letter-spacing: 0.04em; color: var(--fd-vlt-mute); }
.fd-vlt-spark { width: 100%; height: 64px; margin-top: 20px; color: var(--fd-vlt-ink); }
.fd-vlt-txns { margin-top: 14px; border-top: 1px solid var(--fd-vlt-line); }
.fd-vlt-txn { display: grid; grid-template-columns: 10px 1fr auto; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--fd-vlt-line); }
.fd-vlt-txn:last-child { border-bottom: 0; }
.fd-vlt-txn-dot { width: 7px; height: 7px; border: 1px solid var(--fd-vlt-ink); }
.fd-vlt-txn-dot[data-in] { background: var(--fd-vlt-ink); }
.fd-vlt-txn-who { display: grid; gap: 2px; min-width: 0; }
.fd-vlt-txn-who b { font: 500 0.875rem/1.2 var(--fd-vlt-sans); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fd-vlt-txn-who small { font: 400 0.75rem/1.2 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-txn-amt { font: 500 0.75rem/1 var(--fd-vlt-mono); letter-spacing: 0.04em; }
.fd-vlt-dim { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 8px; font: 500 0.625rem/1 var(--fd-vlt-mono); letter-spacing: 0.1em; color: var(--fd-vlt-mute); }
.fd-vlt-dim i { flex: 1; height: 7px; border-left: 1px solid var(--fd-vlt-line-2); border-right: 1px solid var(--fd-vlt-line-2); position: relative; }
.fd-vlt-dim i::after { content: ""; position: absolute; left: 0; right: 0; top: 3px; height: 1px; background: var(--fd-vlt-line-2); }

.fd-vlt-odo { position: relative; display: inline-flex; overflow: hidden; line-height: 1.1; height: 1.1em; }
.fd-vlt-odo-col { display: inline-block; height: 1.1em; overflow: hidden; }
.fd-vlt-odo-strip { display: flex; flex-direction: column; transition: transform 900ms var(--fd-ease-out); will-change: transform; }
.fd-vlt-odo-strip > span { display: block; height: 1.1em; line-height: 1.1em; text-align: center; }
.fd-vlt-odo-sep { display: inline-block; }

.fd-vlt-plat { position: relative; height: 280vh; background: var(--fd-vlt-canvas); border-top: 1px solid var(--fd-vlt-line); border-bottom: 1px solid var(--fd-vlt-line); --p: 0; }
.fd-vlt-plat-stick { position: sticky; top: 0; height: 100vh; display: flex; align-items: center; overflow: hidden; }
.fd-vlt-plat-grid { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); gap: 64px; align-items: center; }
.fd-vlt-steps { margin-top: 36px; border-top: 1px solid var(--fd-vlt-line-2); }
.fd-vlt-steps li { display: grid; grid-template-columns: 40px 1fr; gap: 12px; padding: 16px 0; border-bottom: 1px solid var(--fd-vlt-line); opacity: 0.38; transition: opacity var(--fd-dur-3) var(--fd-ease-out); }
.fd-vlt-steps li[data-active] { opacity: 1; }
.fd-vlt-step-k { font: 500 0.75rem/1.6 var(--fd-vlt-mono); color: var(--fd-vlt-mute); }
.fd-vlt-steps h3 { font: 600 1.0625rem/1.3 var(--fd-vlt-sans); letter-spacing: -0.015em; }
.fd-vlt-steps p { margin-top: 6px; font: 400 0.9375rem/1.5 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-plat-bar { display: flex; align-items: center; gap: 12px; margin-top: 24px; }
.fd-vlt-plat-bar i { position: relative; flex: 1; height: 1px; background: var(--fd-vlt-line-2); overflow: hidden; }
.fd-vlt-plat-bar i::after { content: ""; position: absolute; inset: 0; background: var(--fd-vlt-ink); transform-origin: left; transform: scaleX(var(--p)); }
.fd-vlt-plat-bar span { font: 500 0.6875rem/1 var(--fd-vlt-mono); font-variant-numeric: tabular-nums; color: var(--fd-vlt-mute); }

.fd-vlt-dash-wrap { position: relative; }
.fd-vlt-dash { background: var(--fd-vlt-paper); border: 1px solid var(--fd-vlt-ink); box-shadow: 18px 18px 0 -1px var(--fd-vlt-paper), 18px 18px 0 0 var(--fd-vlt-line-2); }
.fd-vlt-dash-chrome { display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border-bottom: 1px solid var(--fd-vlt-line); }
.fd-vlt-dash-chrome span { width: 8px; height: 8px; border: 1px solid var(--fd-vlt-line-2); border-radius: 50%; }
.fd-vlt-dash-chrome em { margin-left: 12px; font: 500 0.6875rem/1 var(--fd-vlt-mono); font-style: normal; color: var(--fd-vlt-mute); }
.fd-vlt-dash-body {
  position: relative; display: grid; gap: 10px; padding: 12px; height: 470px;
  grid-template-columns: 150px repeat(6, minmax(0, 1fr));
  grid-template-rows: 1.05fr 1fr 1fr;
  grid-template-areas:
    "side bal bal bal flow flow flow"
    "side card card txns txns txns txns"
    "side appr appr txns txns txns txns";
}
.fd-vlt-slot-side { grid-area: side; }
.fd-vlt-slot-bal { grid-area: bal; }
.fd-vlt-slot-flow { grid-area: flow; }
.fd-vlt-slot-card { grid-area: card; }
.fd-vlt-slot-txns { grid-area: txns; }
.fd-vlt-dash-body > .fd-vlt-slot-appr { grid-area: appr; }
.fd-vlt-slot { border: 1px dashed var(--fd-vlt-line-2); display: flex; align-items: flex-start; justify-content: flex-start; padding: 8px; }
.fd-vlt-slot span { font: 500 0.625rem/1 var(--fd-vlt-mono); color: var(--fd-vlt-mute); letter-spacing: 0.1em; }
.fd-vlt-piece {
  --t: 0; --dx: 0px; --dy: 0px; position: relative; z-index: 1; min-width: 0; min-height: 0;
  opacity: var(--t);
  transform: translate3d(calc(var(--dx) * (1 - var(--t))), calc(var(--dy) * (1 - var(--t))), 0) scale(calc(0.94 + 0.06 * var(--t)));
  will-change: transform, opacity;
}
.fd-vlt-piece > * { height: 100%; }
.fd-vlt-tile { display: flex; flex-direction: column; gap: 6px; height: 100%; padding: 12px 14px; background: var(--fd-vlt-paper); border: 1px solid var(--fd-vlt-ink); overflow: hidden; }
.fd-vlt-tile small { font: 500 0.625rem/1.2 var(--fd-vlt-mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--fd-vlt-mute); }
.fd-vlt-tile strong { font: 600 1.4rem/1.1 var(--fd-vlt-sans); letter-spacing: -0.035em; }
.fd-vlt-delta { font: 500 0.75rem/1 var(--fd-vlt-sans); color: var(--fd-vlt-ink); }
.fd-vlt-split { display: flex; gap: 2px; height: 8px; margin-top: auto; }
.fd-vlt-split i { display: block; height: 100%; background: var(--fd-vlt-ink); }
.fd-vlt-split i:nth-child(2) { opacity: 0.6; }
.fd-vlt-split i:nth-child(3) { opacity: 0.35; }
.fd-vlt-split i:nth-child(4) { opacity: 0.16; }
.fd-vlt-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; font: 400 0.625rem/1.2 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-bars { flex: 1; display: flex; align-items: flex-end; gap: 5px; min-height: 0; padding-top: 6px; }
.fd-vlt-bars span { flex: 1; display: flex; align-items: flex-end; gap: 1px; height: 100%; }
.fd-vlt-bars i { flex: 1; display: block; background: var(--fd-vlt-ink); }
.fd-vlt-bars i + i { background: transparent; border: 1px solid var(--fd-vlt-ink); }
.fd-vlt-runway { font: 500 0.6875rem/1 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-side { display: flex; flex-direction: column; gap: 2px; height: 100%; padding: 10px; border: 1px solid var(--fd-vlt-ink); background: var(--fd-vlt-paper); }
.fd-vlt-side b { display: flex; align-items: center; gap: 6px; margin-bottom: 12px; font: 600 0.75rem/1.2 var(--fd-vlt-sans); }
.fd-vlt-side b svg { width: 14px; height: 14px; }
.fd-vlt-side span { padding: 7px 8px; font: 450 0.75rem/1 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-side span[data-on] { background: var(--fd-vlt-ink); color: var(--fd-vlt-paper); }
.fd-vlt-mini-card { position: relative; display: flex; flex-direction: column; justify-content: space-between; height: 100%; padding: 12px; background: var(--fd-vlt-ink); color: var(--fd-vlt-paper); overflow: hidden; }
.fd-vlt-mini-card > div:first-child { display: flex; justify-content: space-between; align-items: center; font: 500 0.625rem/1 var(--fd-vlt-mono); letter-spacing: 0.1em; text-transform: uppercase; color: var(--fd-vlt-mute-dark); }
.fd-vlt-mini-card svg { width: 16px; height: 16px; color: #fff; }
.fd-vlt-mini-pan { font: 500 0.75rem/1 var(--fd-vlt-mono); letter-spacing: 0.04em; }
.fd-vlt-mini-foot { display: flex; justify-content: space-between; font: 400 0.6875rem/1.2 var(--fd-vlt-sans); color: var(--fd-vlt-mute-dark); }
.fd-vlt-mini-meter { display: block; height: 2px; background: rgba(255,255,255,0.18); position: relative; }
.fd-vlt-mini-meter::after { content: ""; position: absolute; inset: 0; background: #fff; transform-origin: left; transform: scaleX(var(--m)); }
.fd-vlt-table { gap: 0; }
.fd-vlt-table small { margin-bottom: 6px; }
.fd-vlt-row { display: grid; grid-template-columns: 36px 1fr 0.9fr auto; gap: 8px; padding: 8px 0; border-top: 1px solid var(--fd-vlt-line); font: 400 0.75rem/1.2 var(--fd-vlt-sans); }
.fd-vlt-row span:first-child, .fd-vlt-row span:nth-child(3) { color: var(--fd-vlt-mute); }
.fd-vlt-row span:last-child { font-variant-numeric: tabular-nums; font-weight: 600; text-align: right; }
.fd-vlt-appr strong { font-size: 1.125rem; }
.fd-vlt-appr > span { font: 400 0.6875rem/1.2 var(--fd-vlt-sans); color: var(--fd-vlt-mute); }
.fd-vlt-appr-btns { display: flex; gap: 6px; margin-top: auto; }
.fd-vlt-appr-btns span { padding: 6px 8px; border: 1px solid var(--fd-vlt-ink); font: 500 0.625rem/1 var(--fd-vlt-sans); }
.fd-vlt-appr-btns span:last-child { background: var(--fd-vlt-ink); color: var(--fd-vlt-paper); }

.fd-vlt-caps { position: relative; height: 260vh; background: var(--fd-vlt-ink); color: var(--fd-vlt-paper); --p: 0; }
.fd-vlt-caps-stick { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; justify-content: center; gap: 40px; overflow: hidden; }
.fd-vlt-caps-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; }
.fd-vlt-caps-count { font: 500 0.875rem/1 var(--fd-vlt-mono); color: var(--fd-vlt-mute-dark); font-variant-numeric: tabular-nums; }
.fd-vlt-caps-count span { color: var(--fd-vlt-paper); }
.fd-vlt-caps-track {
  --x: 0px; display: flex; gap: 20px; width: 100%; overflow: visible;
  padding: 0 max(32px, calc((100% - 1280px) / 2 + 32px));
  transform: translate3d(var(--x), 0, 0); will-change: transform;
}
.fd-vlt-cap {
  flex: 0 0 min(400px, 80vw); display: flex; flex-direction: column; min-height: min(480px, 56vh); padding: 22px;
  border: 1px solid var(--fd-vlt-line-dark); background: var(--fd-vlt-ink-2);
  transition: border-color var(--fd-dur-2) var(--fd-ease-out), background-color var(--fd-dur-2) var(--fd-ease-out);
}
.fd-vlt-cap:hover { border-color: rgba(255,255,255,0.4); background: #222226; }
.fd-vlt-cap-top { display: flex; justify-content: space-between; color: var(--fd-vlt-mute-dark); }
.fd-vlt-cap-art { flex: 1; display: grid; place-items: center; min-height: 110px; padding: 16px 0; color: var(--fd-vlt-paper); }
.fd-vlt-cap-art svg { width: 78%; max-width: 220px; height: auto; }
.fd-vlt-cap h3 { font: 600 1.55rem/1.1 var(--fd-vlt-sans); letter-spacing: -0.03em; }
.fd-vlt-cap p { margin-top: 10px; font: 400 0.9375rem/1.5 var(--fd-vlt-sans); color: var(--fd-vlt-mute-dark); }
.fd-vlt-cap dl { margin-top: 20px; border-top: 1px solid var(--fd-vlt-line-dark); }
.fd-vlt-cap dl div { display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid var(--fd-vlt-line-dark); font: 400 0.8125rem/1.2 var(--fd-vlt-sans); }
.fd-vlt-cap dt { color: var(--fd-vlt-mute-dark); }
.fd-vlt-cap dd { font-variant-numeric: tabular-nums; }
.fd-vlt-cap-end { flex: 0 0 1px; }
.fd-vlt-caps-progress { position: relative; height: 1px; background: var(--fd-vlt-line-dark); }
.fd-vlt-caps-progress i { position: absolute; inset: 0; background: var(--fd-vlt-paper); transform-origin: left; transform: scaleX(var(--p)); }

@media (max-width: 900px) {
  .fd-vlt-wrap, .fd-vlt-nav-in { padding: 0 20px; }
  .fd-vlt-nav-links, .fd-vlt-nav-signin { display: none; }
  .fd-vlt-burger { display: block; }
  .fd-vlt-hero { min-height: 0; padding-top: 40px; }
  .fd-vlt-hero-in { grid-template-columns: 1fr; gap: 40px; }
  .fd-vlt-hero-card { justify-self: stretch; max-width: 520px; }
  .fd-vlt-ticker { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-top: 48px; }
  .fd-vlt-spec, .fd-vlt-reg { display: none; }
  .fd-vlt-plat { height: auto; padding: 72px 0; }
  .fd-vlt-plat-stick { position: relative; height: auto; overflow: visible; }
  .fd-vlt-plat-grid { grid-template-columns: 1fr; gap: 36px; }
  .fd-vlt-steps li { opacity: 1; }
  .fd-vlt-plat-bar { display: none; }
  .fd-vlt-dash-body {
    height: auto; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: none; grid-auto-rows: minmax(120px, auto);
    grid-template-areas: "bal bal" "flow flow" "card appr" "txns txns";
  }
  .fd-vlt-slot-side { display: none; }
}
`;
