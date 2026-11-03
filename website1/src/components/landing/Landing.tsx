"use client";
import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Github } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
const TextLink = ({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);
const logo = "/logo.png";
import { mainClip, inspectClip, organizeClip } from "./clips";
const requestPoster = "/landing/request.png";
const inspectPoster = "/landing/inspect.png";
const organizePoster = "/landing/organize.png";
import { inspectFocus, organizeChapter } from "./featureClips";
const inspectFocusPoster = "/landing/inspect-focus.jpg";
const organizeFocusPoster = "/landing/organize-focus.jpg";
import "./style.css";
import "./resource-motion.css";
import "./source-adaptations.css";
import "./distinct-composition.css";
import "./website-buttons.css";
import "./scroll-motion.css";
import MagnetLines from "./components/MagnetLines";
import PixelCard from "./components/PixelCard";
function useRecording() {
  const video = useRef<HTMLVideoElement>(null),
    root = useRef<HTMLDivElement>(null),
    begun = useRef(false),
    userPaused = useRef(false);
  const [time, T] = useState(0),
    [playing, P] = useState(false),
    [error, E] = useState(false);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let id = 0;
    const update = () => {
      T(v.currentTime);
      if (v.requestVideoFrameCallback) id = v.requestVideoFrameCallback(update);
    };
    if (v.requestVideoFrameCallback) id = v.requestVideoFrameCallback(update);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (document.hidden || mq.matches) v.pause();
    };
    const observer = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) v.pause();
        else if (
          e.intersectionRatio >= 0.55 &&
          !userPaused.current &&
          !mq.matches
        ) {
          begun.current = true;
          v.play().catch(() => {});
        }
      },
      { threshold: [0, 0.55] },
    );
    if (root.current) observer.observe(root.current);
    document.addEventListener("visibilitychange", stop);
    mq.addEventListener("change", stop);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", stop);
      mq.removeEventListener("change", stop);
      if (id) v.cancelVideoFrameCallback(id);
    };
  }, []);
  const toggle = () => {
    begun.current = true;
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      userPaused.current = false;
      if (v.ended) v.currentTime = 0;
      v.play().catch(() => P(false));
    } else {
      userPaused.current = true;
      v.pause();
    }
  };
  const seek = (at: number) => {
    begun.current = true;
    userPaused.current = true;
    const v = video.current;
    if (v) {
      v.pause();
      v.currentTime = at;
      T(at);
    }
  };
  const events = {
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) =>
      T(e.currentTarget.currentTime),
    onPlay: () => P(true),
    onPause: () => P(false),
    onEnded: () => P(false),
    onError: () => E(true),
  };
  return {
    video,
    root,
    time,
    playing,
    error,
    toggle,
    seek,
    events,
    resetError: () => E(false),
  };
}
function Film({
  src,
  poster,
  label,
  large = false,
}: {
  src: string;
  poster: string;
  label: string;
  large?: boolean;
}) {
  const m = useRecording(),
    [ready, R] = useState(false),
    [slow, S] = useState(false),
    [attempt, A] = useState(0);
  useEffect(() => {
    R(false);
    S(false);
    const t = setTimeout(() => S(true), 10000);
    return () => clearTimeout(t);
  }, [src, attempt]);
  const retry = () => {
    m.resetError();
    A(attempt + 1);
  };
  useEffect(() => {
    if (ready || m.error || attempt >= 1) return;
    const t = setTimeout(() => A((a) => a + 1), 25000);
    return () => clearTimeout(t);
  }, [ready, m.error, attempt]);
  return (
    <div ref={m.root} className={"film " + (large ? "large-film" : "")}>
      <div className="film-media" data-ready={ready}>
        <video
          key={attempt}
          ref={m.video}
          controls
          muted
          playsInline
          preload="auto"
          poster={poster}
          src={src}
          aria-label={label}
          {...m.events}
          onLoadedData={() => R(true)}
          onCanPlay={() => R(true)}
          onPlaying={() => R(true)}
        />
        {!ready && !m.error && !slow && (
          <div
            className="film-loading"
            role="status"
            aria-label="Loading product demo"
          >
            <div className="loading-mark" aria-hidden="true">
              {Array.from({ length: 240 }, (_, i) => (
                <span
                  key={i}
                  style={{
                    animationDelay: `${(((i * 73) % 240) / 240) * 2.4}s`,
                  }}
                />
              ))}
            </div>
            <span className="sr-only">Loading the workspace film</span>
          </div>
        )}
        {(m.error || slow) && !ready && (
          <div className="film-fallback" role="status">
            <p>
              {m.error
                ? "The film could not load."
                : "The film is taking longer than expected."}
            </p>
            <button onClick={retry}>Retry film →</button>
            <a href={src} target="_blank" rel="noopener noreferrer">
              Open video directly ↗
            </a>
          </div>
        )}
      </div>
      <button className="recording-toggle" onClick={m.toggle}>
        {m.playing ? "Pause film" : "Play film"}
      </button>
    </div>
  );
}

const featureStories = [
  {
    title: "The answer is in the details.",
    intro: "The request has returned. Now inspect the result.",
    src: inspectFocus,
    poster: inspectFocusPoster,
    label: "Response search recording",
    actions: [
      {
        at: 0.6,
        label: "Read the result",
        detail: "The JSON response appears with its status and timing.",
      },
      {
        at: 1.3,
        label: "Find active",
        detail:
          "The search field contains active. Its match is highlighted in the JSON.",
      },
      {
        at: 2.6,
        label: "Clear the search",
        detail: "The search clears. The response stays in place.",
      },
    ],
  },
  {
    title: "One call leads to another.",
    intro: "Collections beside the request. Open tabs across the workbench.",
    src: organizeChapter,
    poster: organizeFocusPoster,
    label: "Request organization recording",
    actions: [
      {
        at: 0,
        label: "Create project",
        detail:
          "The POST create request is selected in the collection and open in a tab.",
      },
      {
        at: 2.5,
        label: "List projects",
        detail:
          "The GET list request becomes active. The create request stays beside it.",
      },
    ],
  },
];
// Transitions.dev Texts reveal adapted for a once-only, reduced-motion-aware section entrance.
// Latched scroll entrance for the flow/context sections. Arms only via JS, never under reduced motion.
function useSectionReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.classList.add("reveal-armed");
    const o = new IntersectionObserver(
      (es) => {
        for (const e of es)
          if (e.isIntersecting) {
            el.classList.add("is-shown");
            o.disconnect();
            break;
          }
      },
      { threshold: 0.12 },
    );
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return ref;
}
function Reveal({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null),
    [shown, S] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          S(true);
          o.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    if (root.current) o.observe(root.current);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={root} className={"t-stagger " + (shown ? "is-shown" : "")}>
      {children}
    </div>
  );
}
function FlowScene() {
  const root = useRef<HTMLElement>(null),
    begun = useRef(false);
  const sr = useSectionReveal<HTMLElement>();
  const [name, N] = useState("launch"),
    [step, S] = useState(0),
    [playing, P] = useState(false),
    [visible, V] = useState(false),
    [ready, R] = useState(false),
    [reduced, D] = useState(false),
    [env, E] = useState("local"),
    [tick, T] = useState(0),
    [expected, X] = useState(200);
  const word = "launch";
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      D(q.matches);
      R(true);
      if (q.matches) P(false);
    };
    sync();
    q.addEventListener("change", sync);
    const o = new IntersectionObserver(([e]) => V(e.isIntersecting), {
      threshold: 0.35,
    });
    if (root.current) o.observe(root.current);
    return () => {
      o.disconnect();
      q.removeEventListener("change", sync);
    };
  }, []);
  useEffect(() => {
    if (ready && visible && !begun.current) {
      begun.current = true;
      if (!reduced) {
        N("");
        P(true);
      }
    }
  }, [ready, visible, reduced]);
  useEffect(() => {
    if (!playing || !visible) return;
    const timer = setTimeout(
      () => {
        if (tick < word.length) {
          N(word.slice(0, tick + 1));
          T(tick + 1);
        } else if (step === 0) {
          E("staging");
          S(1);
        } else if (step < 4) S(step + 1);
        else {
          N("");
          E("local");
          S(0);
          T(0);
          X(200);
        }
      },
      tick < word.length ? 160 : step >= 4 ? 2800 : 1400,
    );
    return () => clearTimeout(timer);
  }, [playing, visible, tick, step]);
  const take = () => {
      begun.current = true;
      P(false);
    },
    replay = () => {
      begun.current = true;
      N("");
      E("local");
      S(0);
      T(0);
      X(200);
      P(true);
    };
  const slug = name.toLowerCase().replace(/[^a-z0-9-]/g, "") || "untitled",
    base =
      env === "local" ? "http://localhost:8787" : "https://api.example.test";
  return (
    <section
      ref={(el) => {
        root.current = el;
        sr.current = el;
      }}
      id="flow"
      className="flow-scene"
    >
      <div className="scene-top">
        <span>01 / LIVE EXAMPLE</span>
        <span>NOT A VIDEO · NO REQUEST SENT</span>
      </div>
      <Reveal>
        <h2 className="t-stagger-line">
          One change.
          <br />
          <em>All the way through.</em>
        </h2>
        <p className="t-stagger-line t-stagger-line--2">
          The name becomes part of the request. Resolve it, capture the returned
          ID, then check the result. Watch it happen, or make it yours.
        </p>
      </Reveal>
      <div className="flow-composition">
        <div className="flow-source rv">
          <label htmlFor="flow-name">
            Project name <span>01</span>
          </label>
          <input
            id="flow-name"
            value={name}
            maxLength={24}
            onFocus={take}
            onChange={(e) => {
              take();
              N(e.target.value);
              S(2);
            }}
          />
          <div className="flow-environments">
            <span>Environment</span>
            <div>
              {["local", "staging"].map((x) => (
                <button
                  key={x}
                  aria-pressed={env === x}
                  onClick={() => {
                    take();
                    E(x);
                    S(2);
                  }}
                >
                  {x} {env === x ? "✓" : "→"}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flow-connector" aria-hidden="true">
          →
        </div>
        <div className="flow-target rv rv-1">
          <span>
            THE RESOLVED REQUEST <b>02</b>
          </span>
          <div className="resolved-call">
            <strong>GET</strong>
            <code>
              <span className="swap" key={base}>
                {base}
              </span>
              <br />
              /projects/<mark key={slug}>{slug}</mark>
            </code>
          </div>
          <div className="flow-ready">
            <i />
            {step >= 2 ? "Example ready" : "Preparing example"}
            <span>Local illustration</span>
          </div>
        </div>
      </div>
      <div className="flow-continuation">
        <div className="rv rv-1">
          <button
            aria-pressed={step >= 3}
            onClick={() => {
              take();
              S(3);
            }}
          >
            <span>03</span> Capture the ID →
          </button>
          <code className="swap" key={step >= 3 ? "captured" : "waiting"}>
            {step >= 3 ? "project_" + slug : "Waiting for the example response"}
          </code>
        </div>
        <div className="rv rv-2">
          <button
            aria-pressed={step >= 4}
            onClick={() => {
              take();
              S(4);
            }}
          >
            <span>04</span> Check the result →
          </button>
          <code
            className="swap"
            key={step >= 4 ? (expected === 200 ? "pass" : "fail") : "pending"}
          >
            {step >= 4
              ? expected === 200
                ? "✓ Status 200 · ID captured"
                : "× Expected 200 · received 422"
              : "Ready after capture"}
          </code>
          <button
            className="fixture-toggle"
            onClick={() => {
              take();
              S(4);
              X(expected === 200 ? 422 : 200);
            }}
          >
            Use {expected === 200 ? "422" : "200"} fixture
          </button>
        </div>
      </div>
      <div className="scene-bottom rv rv-2">
        <span>
          {reduced
            ? "Reduced motion. Autoplay is off."
            : playing
              ? visible
                ? "Typing, resolving and checking on a loop"
                : "Paused offscreen"
              : "Your values. Your control."}
        </span>
        <div>
          <button onClick={() => (playing ? P(false) : replay())}>
            {playing ? "Pause" : "Replay example"} {playing ? "Ⅱ" : "↻"}
          </button>
          <button onClick={take}>Take over →</button>
        </div>
      </div>
    </section>
  );
}
function CapabilityNotes() {
  const [open, S] = useState(0);
  const rows = [
    [
      "The request speaks its own language.",
      "HTTP and GraphQL editors, plus text WebSocket and SSE surfaces in development. gRPC is planned.",
    ],
    [
      "Context stays with the work.",
      "Projects, collections and environment variables are stored locally. Current exchange uses JSON files, not Git directory sync.",
    ],
    [
      "Expected results become checks.",
      "Declarative assertions and a bounded collection runner are in development. A fixture pass is not native or Java release verification.",
    ],
    [
      "A starting point, not a blank page.",
      "Narrow cURL, Postman and OpenAPI JSON import paths are present. Full-fidelity migration, ZIP and Bruno import are not implemented.",
    ],
  ];
  return (
    <section className="capability-notes" id="details">
      <div className="scene-top">
        <span>04 / UNDER THE HOOD</span>
        <span>DEVELOPMENT, IN PLAIN WORDS</span>
      </div>
      <h2>
        Less ceremony.
        <br />
        <em>More working context.</em>
      </h2>
      <div className="capability-list">
        {rows.map(([title, body], i) => (
          <article key={title}>
            <button
              aria-expanded={open === i}
              onClick={() => S(open === i ? -1 : i)}
            >
              <span>0{i + 1}</span>
              <h3>{title}</h3>
              <b>{open === i ? "−" : "+"}</b>
            </button>
            {open === i && <p>{body}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}
function useSceneCycle(length: number, delay = 2200) {
  const root = useRef<HTMLElement>(null),
    [index, I] = useState(0),
    [auto, A] = useState(true),
    [visible, V] = useState(false),
    [reduced, R] = useState(false);
  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: reduce)"),
      sync = () => R(q.matches);
    sync();
    q.addEventListener("change", sync);
    const o = new IntersectionObserver(([e]) => V(e.isIntersecting), {
      threshold: 0.35,
    });
    if (root.current) o.observe(root.current);
    return () => {
      o.disconnect();
      q.removeEventListener("change", sync);
    };
  }, []);
  useEffect(() => {
    if (!auto || !visible || reduced) return;
    const t = setTimeout(() => I((index + 1) % length), delay);
    return () => clearTimeout(t);
  }, [index, auto, visible, reduced]);
  return {
    root,
    index,
    auto,
    reduced,
    visible,
    choose: (i: number) => {
      A(false);
      I(i);
    },
    stop: () => A(false),
    toggle: () => A(!auto),
  };
}
function SlideTabs({
  items,
  value,
  onChange,
}: {
  items: string[];
  value: number;
  onChange: (i: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null),
    pill = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const move = (animate: boolean) => {
      const t = bar.current?.querySelectorAll("button")[value],
        p = pill.current;
      if (!t || !p) return;
      if (!animate) p.style.transition = "none";
      p.style.transform = `translateX(${t.offsetLeft}px)`;
      p.style.width = `${t.offsetWidth}px`;
      if (!animate) {
        void p.offsetWidth;
        p.style.transition = "";
      }
    };
    move(true);
    const f = () => move(false);
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [value]);
  return (
    <div className="bento-tabs" ref={bar}>
      <span ref={pill} className="bento-pill" aria-hidden="true" />
      {items.map((x, i) => (
        <button aria-pressed={value === i} onClick={() => onChange(i)} key={x}>
          {x}
        </button>
      ))}
    </div>
  );
}
function EvidenceFilm({ index }: { index: number }) {
  const m = useRecording(),
    [open, O] = useState(false),
    story = featureStories[index];
  return (
    <div className="evidence-film">
      <button aria-expanded={open} onClick={() => O(!open)}>
        {open ? "Hide" : "See"} the actual recording {open ? "−" : "↗"}
      </button>
      {open && (
        <div ref={m.root}>
          <video
            ref={m.video}
            src={story.src}
            poster={story.poster}
            controls
            muted
            playsInline
            preload="metadata"
            aria-label={story.label}
            {...m.events}
          />
          <div className="evidence-cues">
            {story.actions.map((a) => (
              <button key={a.label} onClick={() => m.seek(a.at)}>
                {a.label} →
              </button>
            ))}
          </div>
          <p>Actual browser development recording · Local fixture</p>
        </div>
      )}
    </div>
  );
}
function SearchCard() {
  const m = useSceneCycle(4, 1800),
    [custom, Q] = useState<string | null>(null);
  const terms = ["", "act", "active", ""],
    term = custom ?? terms[m.index],
    entries = [
      ["id", "prj_001"],
      ["name", "INTEND workspace"],
      ["status", "active"],
      ["requests", "24"],
    ],
    matches = term
      ? entries.filter((x) =>
          x.join(" ").toLowerCase().includes(term.toLowerCase()),
        ).length
      : 0;
  const highlight = (value: string) => {
    const at = value.toLowerCase().indexOf(term.toLowerCase());
    return term && at >= 0 ? (
      <>
        {value.slice(0, at)}
        <mark>{value.slice(at, at + term.length)}</mark>
        {value.slice(at + term.length)}
      </>
    ) : (
      value
    );
  };
  return (
    <article ref={m.root} className="bento-card search-card">
      <div className="bento-eyebrow">02 / INSPECT</div>
      <h3>Find the useful part.</h3>
      <p>
        A returned body. A moving search.
        <br />
        The match stays in context.
      </p>
      <div className="response-mini">
        <div className="response-meta">
          <b>200 OK</b>
          <span>10 ms · 230 B</span>
        </div>
        <label htmlFor="json-search">
          Find in response <span>{term ? matches + " matches" : "JSON"}</span>
        </label>
        <div className="search-field">
          <span>⌕</span>
          <input
            id="json-search"
            value={term}
            placeholder="Search JSON"
            onFocus={() => {
              m.stop();
              Q(term);
            }}
            onChange={(e) => {
              m.stop();
              Q(e.target.value);
            }}
          />
          <button
            aria-label="Clear JSON search"
            onClick={() => {
              m.stop();
              Q("");
            }}
          >
            ×
          </button>
        </div>
        <pre>
          {"{\n"}
          {entries.map(([k, v], i) => (
            <React.Fragment key={k}>
              <span
                className={
                  term &&
                  [k, v].join(" ").toLowerCase().includes(term.toLowerCase())
                    ? "matched-line"
                    : ""
                }
              >
                <i>{i + 1}</i>
                {'  "'}
                {highlight(k)}
                {'": "'}
                {highlight(v)}
                {'"' + (i < entries.length - 1 ? "," : "")}
              </span>
              {"\n"}
            </React.Fragment>
          ))}
          {"}"}
        </pre>
      </div>
      <div className="card-controls">
        <span>
          {m.reduced
            ? "Motion off"
            : m.auto
              ? "Searching automatically"
              : "Manual search"}
        </span>
        <button
          onClick={() => {
            Q(null);
            m.toggle();
          }}
        >
          {m.auto ? "Pause" : "Animate"} →
        </button>
      </div>
      <EvidenceFilm index={0} />
    </article>
  );
}
function CollectionCard() {
  const m = useSceneCycle(3, 2600),
    requests = [
      ["POST", "Create project", "/projects", '{\n  "name": "Launch"\n}'],
      ["GET", "List projects", "/projects", "Accept: application/json"],
      [
        "GET",
        "Project detail",
        "/projects/prj_001",
        "Authorization: Bearer {{TOKEN}}",
      ],
    ],
    r = requests[m.index];
  return (
    <article ref={m.root} className="bento-card collection-card">
      <div className="bento-eyebrow">03 / ORGANIZE</div>
      <h3>The next call is close.</h3>
      <p>Different request. Same working context.</p>
      <div className="collection-mini">
        <div className="collection-tree">
          <span>⌄ Project API</span>
          {requests.map((x, i) => (
            <button
              key={x[1]}
              aria-pressed={m.index === i}
              onClick={() => m.choose(i)}
            >
              <b>{x[0]}</b>
              {x[1]}
            </button>
          ))}
        </div>
        <div className="collection-editor">
          <div className="mini-open-tabs">
            {requests.slice(0, 2).map((x, i) => (
              <button
                key={x[1]}
                aria-pressed={m.index === i}
                onClick={() => m.choose(i)}
              >
                {x[1]}
              </button>
            ))}
          </div>
          <div className="editor-change" key={m.index}>
            <strong>{r[0]}</strong>
            <code>{r[2]}</code>
            <pre>{r[3]}</pre>
          </div>
          <span className="local-save">● Saved locally · Example</span>
        </div>
      </div>
      <div className="card-controls">
        <span>
          {m.reduced
            ? "Motion off"
            : m.auto
              ? "Moving through the collection"
              : "Your selection"}
        </span>
        <button onClick={m.toggle}>{m.auto ? "Pause" : "Animate"} →</button>
      </div>
      <EvidenceFilm index={1} />
    </article>
  );
}
function ProtocolCard() {
  const m = useSceneCycle(2, 3000);
  return (
    <article ref={m.root} className="bento-card protocol-card">
      <div className="bento-eyebrow">04 / COMPOSE</div>
      <h3>The right language.</h3>
      <p>A different shape for a different call.</p>
      <SlideTabs
        items={["HTTP", "GraphQL"]}
        value={m.index}
        onChange={m.choose}
      />
      <div className="protocol-code" key={m.index}>
        <span>{m.index ? "POST /graphql" : "GET /projects"}</span>
        <pre>
          {m.index
            ? "query Projects {\n  projects {\n    id\n    name\n  }\n}"
            : "Accept: application/json\nAuthorization: Bearer\n  {{TOKEN}}"}
        </pre>
      </div>
      <div className="card-controls">
        <span>Illustrative editor</span>
        <button onClick={m.toggle}>{m.auto ? "Pause" : "Animate"} →</button>
      </div>
    </article>
  );
}
function CheckCard() {
  const m = useSceneCycle(3, 2300);
  return (
    <article
      ref={m.root}
      className={"bento-card check-card check-state-" + m.index}
    >
      <div className="bento-eyebrow">05 / VERIFY</div>
      <h3>Evidence over guesswork.</h3>
      <p>Change the result. The check responds.</p>
      <div className="check-orbit">
        <span className="check-orbit-ring" />
        <span
          key={m.index}
          data-state={m.index === 1 ? "in" : "out"}
          className="t-success-check"
        >
          <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <path
              d="M12 24L21 33L37 15"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        {m.index !== 1 && <b>{m.index === 0 ? "…" : "×"}</b>}
      </div>
      <div className="check-verdict" role="status">
        {
          [
            "Waiting for the response",
            "2 checks passed",
            "Status check failed",
          ][m.index]
        }
        <span>
          {
            [
              "No result yet",
              "200 OK · ID exists",
              "Expected 200 · received 422",
            ][m.index]
          }
        </span>
      </div>
      <SlideTabs
        items={["Pending", "Pass", "Fail"]}
        value={m.index}
        onChange={m.choose}
      />
      <div className="card-controls">
        <span>Local fixture</span>
        <button onClick={m.toggle}>{m.auto ? "Pause" : "Animate"} →</button>
      </div>
    </article>
  );
}
function MotionCard({
  kind,
  label,
  children,
}: {
  kind: string;
  label: string;
  children: React.ReactNode | ((phase: number) => React.ReactNode);
}) {
  const m = useSceneCycle(3, 3000);
  return (
    <article
      ref={m.root}
      className={"motion-card art-" + kind + " phase-" + m.index}
      data-motion={m.auto && !m.reduced && m.visible ? "playing" : "paused"}
    >
      <div className="art-label">
        <span>{label}</span>
        <span aria-hidden="true">↗</span>
      </div>
      {typeof children === "function" ? children(m.index) : children}
      <button
        className="art-pause"
        aria-label={(m.auto ? "Pause " : "Play ") + label + " animation"}
        onClick={m.toggle}
      >
        {m.auto ? "Ⅱ" : "▷"}
      </button>
    </article>
  );
}
function BentoSection() {
  const m = useSceneCycle(2, 3000),
    [mode, M] = useState<"orbit" | "attract">("orbit"),
    [pulse, P] = useState(true);
  return (
    <section className="distinct-section" id="features">
      <header className="distinct-heading">
        <span className="eyebrow">THE WAY YOU WORK</span>
        <h2>
          Bring your API work
          <br />
          <em>into focus.</em>
        </h2>
        <p>
          Keep requests in collections.
          <br />
          Move from a call to its response.
        </p>
      </header>
      <div className="distinct-grid">
        <article ref={m.root} className="direction-study">
          <div className="study-meta">
            <span>01 / REQUESTS, TOGETHER</span>
            <span>MOVE OR TOUCH</span>
          </div>
          <div
            className="direction-field"
            role="img"
            aria-label="An interactive field of red needles follows your movement"
          >
            <MagnetLines
              spacing={27}
              lineWidth={1.2}
              lineHeight={15}
              lineColor="#b1a698"
              accentColor="#ff302c"
              shape="needle"
              mode={mode}
              radius={190}
              fade={0.35}
              edgeFade={0.3}
              idle={m.auto && !m.reduced && m.visible}
              intro={false}
              clickPulse={false}
              inertia={0.58}
              stretch={0.3}
              tiltX={0}
            />
          </div>
          <div className="direction-caption">
            <div>
              <h3>Give every request a place.</h3>
              <p>Collections and tabs keep the next call close.</p>
            </div>
            <div className="direction-controls">
              <button
                aria-pressed={mode === "orbit"}
                onClick={() => M("orbit")}
              >
                Orbit
              </button>
              <button
                aria-pressed={mode === "attract"}
                onClick={() => M("attract")}
              >
                Draw in
              </button>
              <button
                aria-label={
                  m.auto ? "Pause ambient field" : "Play ambient field"
                }
                onClick={m.toggle}
              >
                {m.auto ? "Ⅱ" : "▷"}
              </button>
            </div>
          </div>
        </article>
        <article className="pixel-study">
          <PixelCard
            colors={["#8c2826", "#cf332c", "#ff6457"]}
            gap={9}
            pixelSize={2.4}
            speed={14}
            paused={!pulse}
            glow={0.08}
            spotlight={0.1}
            trigger="always"
            opacity={0.4}
            fade={0.35}
            radius={0}
            intro={false}
            noFocus
          >
            <div className="pixel-content">
              <div className="study-meta">
                <span>02 / READ THE RESPONSE</span>
                <button
                  aria-label={
                    pulse ? "Pause pixel motion" : "Play pixel motion"
                  }
                  onClick={() => P(!pulse)}
                >
                  {pulse ? "Ⅱ" : "▷"}
                </button>
              </div>
              <div className="aperture-art" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="pixel-caption">
                <span className="eyebrow">STATUS / TIMING / BODY</span>
                <h3>
                  Look closer.
                  <br />
                  Know what came back.
                </h3>
                <p>Inspect the result. Search the response.</p>
              </div>
            </div>
          </PixelCard>
        </article>
      </div>
      <div className="distinct-closing">
        <span>REQUEST / RESPONSE / REPEAT</span>
        <p>
          Build the call.
          <br />
          <strong>Read the result.</strong>
          <i aria-hidden="true">↗</i>
        </p>
        <span>BUILT WITH INTENT.</span>
      </div>
      <p className="distinct-credit">
        Visual metaphors for organizing requests and inspecting responses. Built
        with React Bits Magnet Lines and Pixel Card; not live API data.
      </p>
    </section>
  );
}
function ContextSection() {
  const m = useSceneCycle(2, 2800),
    [project, P] = useState("Project API"),
    [saved, S] = useState(false);
  const sr = useSectionReveal<HTMLElement>();
  const env = m.index ? "staging" : "local",
    base = m.index ? "https://api.example.test" : "http://localhost:8787";
  return (
    <section ref={sr} className="context-section" id="context">
      <div className="scene-top rv">
        <span>CONTEXT / STAY WITH THE WORK</span>
        <span>PROJECTS · COLLECTIONS · ENVIRONMENTS</span>
      </div>
      <div className="context-heading">
        <h2 className="rv">
          A different destination.
          <br />
          <em>The same request.</em>
        </h2>
        <p className="rv rv-1">
          Keep the work grouped by project. Use an environment variable where
          the destination changes. The request itself keeps its place.
        </p>
      </div>
      <div
        ref={m.root as React.RefObject<HTMLDivElement>}
        className="context-workspace rv rv-1"
      >
        <div className="context-sidebar">
          <span>WORKSPACES</span>
          {["Project API", "Personal experiments"].map((x) => (
            <button
              aria-pressed={project === x}
              onClick={() => {
                P(x);
                S(false);
              }}
              key={x}
            >
              <i>⌘</i>
              {x}
              <b>→</b>
            </button>
          ))}
          <div className="context-storage">
            <strong>On this device.</strong>
            <p>
              Workspace state is local.
              <br />
              API traffic goes to its destination.
            </p>
          </div>
        </div>
        <div className="context-editor">
          <div className="context-toolbar">
            <span className="swap" key={project}>
              {project}
            </span>
            <SlideTabs
              items={["local", "staging"]}
              value={m.index}
              onChange={m.choose}
            />
          </div>
          <div className="variable-row">
            <span>VARIABLE</span>
            <span>VALUE</span>
            <code>BASE_URL</code>
            <code key={env}>{base}</code>
          </div>
          <p className="context-request">
            GET {"{{BASE_URL}}"}/projects <span>↓</span>
          </p>
          <div className="context-resolved" key={env}>
            <b>GET</b>
            <code>{base}/projects</code>
          </div>
          <div className="context-actions">
            <button onClick={() => S(!saved)}>
              <span className="swap" key={saved ? "saved" : "unsaved"}>
                {saved ? "✓ Example saved" : "Save this example"}
              </span>{" "}
              →
            </button>
            <span>
              {saved ? "Local page state only" : env + " · No request sent"}
            </span>
            <button onClick={m.toggle}>
              {m.auto ? "Pause animation" : "Animate environments"}
            </button>
          </div>
        </div>
      </div>
      <div className="context-footnotes">
        <article>
          <span>01</span>
          <h3>Local by design.</h3>
          <p>
            Projects, collections and environments stay together in the
            development workspace.
          </p>
        </article>
        <article>
          <span>02</span>
          <h3>Nothing sent by surprise.</h3>
          <p>
            This website only illustrates resolution. It does not contact the
            destination shown.
          </p>
        </article>
        <article>
          <span>03</span>
          <h3>Share files, not claims.</h3>
          <p>
            Current exchange is JSON files. Git directory sync is planned, not
            presented as finished.
          </p>
        </article>
      </div>
    </section>
  );
}
function ImportSection() {
  const [command, C] = useState(
      "curl -X GET 'https://api.example.test/projects' -H 'Accept: application/json'",
    ),
    [parsed, P] = useState(false),
    [error, E] = useState("");
  const url = command.match(/https?:[^\s'"]+/)?.[0] ?? "",
    method =
      command.match(/-X\s+(GET|POST|PUT|PATCH|DELETE)/i)?.[1]?.toUpperCase() ??
      "GET";
  const parse = () => {
    if (!command.trim().startsWith("curl ") || !url) {
      E("Use a cURL command with an HTTP or HTTPS URL.");
      P(false);
    } else {
      E("");
      P(true);
    }
  };
  return (
    <section className="import-section" id="bring">
      <div className="scene-top">
        <span>STARTING POINTS / BRING WHAT YOU HAVE</span>
        <span>NO IMPORT IS PERFORMED BY THIS PAGE</span>
      </div>
      <div className="import-layout">
        <div>
          <h2>
            Skip the
            <br />
            <em>blank request.</em>
          </h2>
          <p>
            A familiar command can become a useful starting point. Review the
            method, URL and headers before it becomes part of your workspace.
          </p>
          <div className="format-tags">
            <span>cURL</span>
            <span>Postman</span>
            <span>OpenAPI JSON</span>
          </div>
          <small>
            Narrow import paths are in development. Full-fidelity migration, ZIP
            and Bruno import are not implemented.
          </small>
        </div>
        <div className="import-machine">
          <div className="machine-top">
            <span>COMMAND → REQUEST</span>
            <span>LOCAL ILLUSTRATION</span>
          </div>
          <label htmlFor="curl-example">Try the command</label>
          <textarea
            id="curl-example"
            value={command}
            onChange={(e) => {
              C(e.target.value);
              P(false);
              E("");
            }}
            spellCheck={false}
          />
          <button
            className="parse-command"
            onClick={parsed ? () => P(false) : parse}
          >
            {parsed ? "Edit the command" : "Read this command"} →
          </button>
          {error && (
            <p className="parse-error" role="alert">
              {error}
            </p>
          )}
          <div className={"parsed-fields " + (parsed ? "is-parsed" : "")}>
            <div>
              <span>METHOD</span>
              <b>{parsed ? method : "−"}</b>
            </div>
            <div>
              <span>DESTINATION</span>
              <code>{parsed ? url : "Waiting for a command"}</code>
            </div>
            <div>
              <span>HEADER</span>
              <code>
                {parsed
                  ? command.includes("Accept: application/json")
                    ? "Accept: application/json"
                    : "No recognized Accept header"
                  : "−"}
              </code>
            </div>
          </div>
          <p>
            Simple website parser, not the product importer. It reads the method
            and URL plus the example Accept header. Nothing is sent or saved to
            an API workspace.
          </p>
        </div>
      </div>
    </section>
  );
}
function DevelopmentPath() {
  const [stage, S] = useState(0);
  const rows = [
    [
      "In the development source",
      "HTTP and GraphQL editing, local projects, collections, environments, response viewing and bounded checks. Films on this page show that browser development interface.",
    ],
    [
      "Before a native release",
      "The Java-backed Tauri rebuild, native packaging and release verification remain ahead. There is no rebuilt installer on this page.",
    ],
    [
      "Further ahead",
      "Git directory sync, deeper response tools and outbound AI-context review are planned or prototype work. They are not represented as completed here.",
    ],
  ];
  return (
    <section className="development-path">
      <span className="eyebrow">AN HONEST VIEW OF THE PROJECT</span>
      <h2>
        A clear direction.
        <br />
        <em>A visible work in progress.</em>
      </h2>
      <div className="development-rail">
        {rows.map(([title, body], i) => (
          <button key={title} aria-pressed={stage === i} onClick={() => S(i)}>
            <span>0{i + 1}</span>
            <strong>{title}</strong>
            <i>{stage === i ? "↓" : "→"}</i>
          </button>
        ))}
      </div>
      <div className="development-panel" key={stage}>
        <span>0{stage + 1} / STATUS</span>
        <p>{rows[stage][1]}</p>
      </div>
    </section>
  );
}
export function Landing() {
  const [faq, F] = useState(-1),
    [menu, M] = useState(false);
  const { theme, toggleTheme } = useTheme();
  const dark = theme === "dark";
  return (
    <>
      <div
        className="intend-site direction-two"
        data-theme={dark ? "dark" : "light"}
      >
        <nav className="site-nav" aria-label="Page navigation">
          <Link href="/" className="brand" aria-label="INTEND home">
            <img src={logo} alt="" />
            <b>INTEND</b>
          </Link>
          <button
            className="mobile-menu-toggle"
            aria-label="Toggle menu"
            aria-expanded={menu}
            aria-controls="landing-nav-links"
            onClick={() => M(!menu)}
          >
            {menu ? "Close" : "Menu"} <span>{menu ? "−" : "+"}</span>
          </button>
          <div id="landing-nav-links" className={menu ? "is-open" : ""}>
            <a href="#features" onClick={() => M(false)}>
              Features
            </a>
            <Link href="/docs" onClick={() => M(false)}>
              Docs
            </Link>
            <a
              href="https://github.com/pskuntal1248/http-client-intend"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Github size={14} aria-hidden="true" /> GitHub ↗
            </a>
            <button
              className="theme-toggle"
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              onClick={toggleTheme}
            >
              {dark ? "Light" : "Dark"}
            </button>
            <Link
              href="/download"
              className="nav-download"
              onClick={() => M(false)}
            >
              Download ↗
            </Link>
          </div>
        </nav>
        <main id="top">
          <section className="new-hero">
            <div className="hero-kicker">
              <span>AN INDEPENDENT API WORKSPACE</span>
              <span>DESKTOP / INDEPENDENT</span>
            </div>
            <header className="photo-hero-copy">
              <h1>Send with intent.</h1>
              <p>
                An API workspace for the whole request, from first call to
                checked response.
              </p>
            </header>
            <div className="hero-bottom">
              <p>
                Write the call.
                <br />
                Stay with the response.
              </p>
              <div className="hero-primary-actions">
                <Link href="/download" className="round-cta">
                  <span>Download INTEND</span>
                  <b>→</b>
                </Link>
                <a
                  href="https://github.com/pskuntal1248/http-client-intend"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hero-github"
                >
                  <Github size={14} aria-hidden="true" /> View on GitHub ↗
                </a>
              </div>
            </div>
            <div className="hero-statement" aria-hidden="true">
              <span>REQUEST</span>
              <i>→</i>
              <span>RESPONSE</span>
            </div>
          </section>
          <section className="product-stage" id="demo">
            <div className="stage-heading">
              <div>
                <span className="eyebrow">THE WORKSPACE</span>
                <h2>
                  Less between you
                  <br />
                  and the answer.
                </h2>
              </div>
              <p>
                The actual development UI.
                <br />A local test server. One complete request.
              </p>
            </div>
            <div className="stage-screen">
              <Film
                large
                src="/landing/INTEND-demo.mp4"
                poster="/landing/INTEND-demo-poster.png"
                label="Edited INTEND development demo: compose, send and inspect"
              />
            </div>
            <div className="stage-caption">
              <span>REQUEST → RESPONSE → NEXT STEP</span>
              <span>Play the 16-second edited development film ↗</span>
            </div>
          </section>
          <BentoSection />
          <div className="live-workflow-section">
            <div className="live-workflow-intro">
              <span className="eyebrow">BACK TO THE WORKSPACE</span>
              <h2>
                From a thought
                <br />
                <em>to a checked response.</em>
              </h2>
              <p>A working local example. Type a name and follow it through.</p>
            </div>
            <FlowScene />
          </div>
          <ContextSection />
          <ImportSection />
          <CapabilityNotes />
          <DevelopmentPath />
          <section className="build-section" id="build">
            <div>
              <span className="eyebrow">STILL TAKING SHAPE</span>
              <h2>
                Built deliberately.
                <br />
                <em>Not finished yet.</em>
              </h2>
              <p>
                Download the existing v2 JavaFX release, or follow the next
                workspace in development. The recordings above show the
                development interface, not the released installer.
              </p>
              <div className="release-actions">
                <Link href="/download">Download v2 →</Link>
                <Link href="/docs">Read the docs ↗</Link>
                <TextLink href="https://github.com/pskuntal1248/http-client-intend">
                  View on GitHub ↗
                </TextLink>
              </div>
              <small className="repo-note">
                The repository may describe an earlier version.
              </small>
            </div>
            <div className="questions">
              {[
                [
                  "Can I install this version?",
                  "The Download page offers the existing v2 JavaFX release. The new Tauri workspace shown above is in development and is not an installable release yet.",
                ],
                [
                  "Does local mean offline?",
                  "Workspace data is local. Sending an API request contacts its destination, and using a remote model contacts your configured provider.",
                ],
                [
                  "What is coming next?",
                  "The Java migration, deeper response tools and outbound AI-context review remain planned or prototype work. They are not presented here as completed features.",
                ],
              ].map(([q, a], i) => (
                <article key={q}>
                  <button
                    aria-expanded={faq === i}
                    onClick={() => F(faq === i ? -1 : i)}
                  >
                    {q}
                    <span>{faq === i ? "−" : "+"}</span>
                  </button>
                  {faq === i && <p>{a}</p>}
                </article>
              ))}
            </div>
          </section>
        </main>
        <footer>
          <div className="footer-top">
            <div>
              <a className="brand" href="#top">
                <img src={logo} alt="" />
                <b>INTEND</b>
              </a>
              <p>
                Make the call.
                <br />
                Keep the context.
              </p>
            </div>
            <div>
              <h3>Explore</h3>
              <a href="#demo">The workspace ↗</a>
              <a href="#flow">Follow the data ↗</a>
              <a href="#features">A closer look ↗</a>
            </div>
            <div>
              <h3>The project</h3>
              <Link href="/download">Download ↗</Link>
              <Link href="/docs">Docs ↗</Link>
              <a href="#build">Development status ↗</a>
              <TextLink href="https://github.com/Pskuntal1248/http-client-INTEND">
                Existing repository
              </TextLink>
            </div>
          </div>
          <div className="footer-wordmark" aria-hidden="true">
            INTEND<span>↗</span>
          </div>
          <div className="footer-bottom">
            <span>INDEPENDENT API TOOLING / IN DEVELOPMENT</span>
            <a href="#top">Back to top ↑</a>
          </div>
        </footer>
        <p className="site-disclaimer">
          Website examples do not send API requests or make model calls.
        </p>
      </div>
    </>
  );
}
