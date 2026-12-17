import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { wheelTicks, winChime } from "@/lib/sound";

const SYMBOLS = ["heart", "cherry", "wine", "myra", "cross", "star"] as const;
type SymbolId = (typeof SYMBOLS)[number];

const CELL = 86;
const VISIBLE = 3;
const NAMES: Record<SymbolId, string> = {
  heart: "Heart",
  cherry: "Cherry",
  wine: "Wine",
  myra: "Myra",
  cross: "Cross",
  star: "Star",
};

const START: SymbolId[][] = [
  ["heart", "cherry", "wine"],
  ["myra", "myra", "myra"],
  ["cross", "cross", "star"],
];

function pick(): SymbolId {
  return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
}

function SymbolFace({ id }: { id: SymbolId }) {
  if (id === "myra") {
    return (
      <svg viewBox="0 0 64 64" className="slot-face" aria-hidden="true">
        <path d="M14 46c0-16 8-24 18-26 10 2 18 10 18 26z" fill="#e23b4a" />
        <path d="M18 46c0-12 6-18 14-20 8 2 14 8 14 20z" fill="#ff5d72" />
        <path
          d="M10 48C10 24 20 14 32 10c12 4 22 14 22 38h-6C48 28 41 20 32 17 23 20 16 28 16 48z"
          fill="#f0a31a"
        />
        <path d="M30 16h4v30h-4z" fill="#ffd15a" />
        <rect x="8" y="44" width="48" height="10" rx="2" fill="#e89416" />
        <rect x="8" y="44" width="48" height="4" rx="1" fill="#ffd15a" />
        <circle cx="32" cy="12" r="4.2" fill="#ffd15a" />
        <circle cx="32" cy="12" r="2" fill="#e89416" />
        <path d="M32 3v6M29 6h6" fill="none" stroke="#f0a31a" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="18" cy="49" r="1.8" fill="#ef3b4a" />
        <circle cx="32" cy="49" r="1.8" fill="#3db4ef" />
        <circle cx="46" cy="49" r="1.8" fill="#ef3b4a" />
        <text x="32" y="41" textAnchor="middle" fontSize="7" fontFamily="Arial, sans-serif" fontWeight="700" fill="#fff6ea">
          MYRA
        </text>
      </svg>
    );
  }
  if (id === "cherry") {
    return (
      <svg viewBox="0 0 64 64" className="slot-face" aria-hidden="true">
        <path d="M31 20c1-8 12-12 18-7" fill="none" stroke="#3d9a45" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M34 16c5-1 9 2 9 5-4 0-7 0-9-5z" fill="#8ed86a" />
        <path d="M27 15c-6 1-8 5-5 7 3-2 5-3 5-7z" fill="#5fbe58" />
        <ellipse cx="23" cy="42" rx="11" ry="10.5" fill="#c81f38" />
        <ellipse cx="23" cy="39" rx="11" ry="8" fill="#f04458" />
        <ellipse cx="19" cy="35" rx="4" ry="2.4" fill="#fff" opacity="0.75" />
        <ellipse cx="40" cy="40" rx="11" ry="10.5" fill="#d22640" />
        <ellipse cx="40" cy="37" rx="11" ry="8" fill="#ff4d64" />
        <ellipse cx="36" cy="33" rx="3.6" ry="2.2" fill="#fff" opacity="0.7" />
        <path d="M29 26c5 5 7 7 3 11" fill="none" stroke="#3d9a45" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "wine") {
    return (
      <svg viewBox="0 0 64 64" className="slot-face" aria-hidden="true">
        <path d="M14 8h36l-4 20c-1 10-8 16-14 17-6-1-13-7-14-17z" fill="#f7fbff" />
        <path d="M17 16h30l-3 12c-1 7-6 11-12 12-6-1-11-5-12-12z" fill="#a31d42" />
        <path d="M19 18h10c-1 5-3 8-6 9-4-1-5-5-4-9z" fill="#e45478" opacity="0.9" />
        <ellipse cx="24" cy="14" rx="3.2" ry="5" fill="#fff" opacity="0.75" />
        <rect x="29" y="45" width="6" height="9" rx="2" fill="#d5deea" />
        <ellipse cx="32" cy="55" rx="14" ry="3.6" fill="#c5d0de" />
        <ellipse cx="32" cy="54" rx="14" ry="2.2" fill="#eef3f8" />
      </svg>
    );
  }
  if (id === "star") {
    return (
      <svg viewBox="0 0 64 64" className="slot-face" aria-hidden="true">
        <path d="M32 8l6.2 13.4 14.6 1.6-11 9.8 3.2 14.4L32 40.8 19 47.2l3.2-14.4-11-9.8 14.6-1.6z" fill="#f0a31a" />
        <path d="M32 14l4.4 9.6 10.4 1.1-7.8 7 2.2 10.2L32 36.6 23 42l2.2-10.3-7.8-7 10.4-1.1z" fill="#ffd15a" />
        <path d="M24 20l4 2 2-4" fill="#fff6c8" opacity="0.9" />
      </svg>
    );
  }
  if (id === "cross") {
    return (
      <svg viewBox="0 0 64 64" className="slot-face" aria-hidden="true">
        <path d="M14 10h12l6 12 6-12h12L38 32l12 22H38l-6-12-6 12H14l12-22z" fill="#1f93d8" />
        <path d="M18 14h7l5 10 5-10h7L34 30l8 16h-7l-3-8-3 8h-7l8-16z" fill="#63c8f6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className="slot-face" aria-hidden="true">
      <path d="M32 54C18 42 10 33 14 23c3-8 12-9 16-2 2-7 13-8 18-1 6 9 0 18-16 34z" fill="#e23b55" />
      <path d="M32 50C22 40 16 33 19 26c2-5 8-6 11-2 1-5 8-6 12-1 4 6 0 12-10 27z" fill="#ff6b84" />
      <path d="M22 26c2-3 6-4 8-1" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
    </svg>
  );
}

export function Slots({ onHub }: { onHub: () => void }) {
  const [strips, setStrips] = useState<SymbolId[][]>(START);
  const [shift, setShift] = useState([0, 0, 0]);
  const [motion, setMotion] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [paytable, setPaytable] = useState(false);
  const [line, setLine] = useState<number | null>(null);
  const [banner, setBanner] = useState("");
  const finals = useRef<SymbolId[][]>(START);
  const spinId = useRef(0);
  const pulling = useRef(false);
  const pullNow = useRef(0);
  const originY = useRef(0);
  const busy = useRef(false);
  const durations = [1200, 1650, 2150];
  const [pull, setPull] = useState(0);
  const [held, setHeld] = useState(false);

  function finish(id: number) {
    if (id !== spinId.current) return;
    spinId.current += 1;
    const shown = finals.current;
    const hit = [0, 1, 2].find((row) => shown.every((col) => col[row] === shown[0][row]));
    setMotion(false);
    setShift([0, 0, 0]);
    setStrips(shown);
    setSpinning(false);
    busy.current = false;
    if (hit != null) {
      setLine(hit);
      setBanner(`Three ${NAMES[shown[0][hit]]}s`);
      winChime();
    }
  }

  function spin() {
    if (spinning || busy.current) return;
    busy.current = true;
    const nextFinals = [0, 1, 2].map(() => [pick(), pick(), pick()] as SymbolId[]);
    finals.current = nextFinals;
    const id = spinId.current + 1;
    spinId.current = id;
    const reduced =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setLine(null);
    setBanner("");
    setPaytable(false);
    if (reduced) {
      setStrips(nextFinals);
      setSpinning(false);
      busy.current = false;
      spinId.current += 1;
      const hit = [0, 1, 2].find((row) => nextFinals.every((col) => col[row] === nextFinals[0][row]));
      if (hit != null) {
        setLine(hit);
        setBanner(`Three ${NAMES[nextFinals[0][hit]]}s`);
        winChime();
      }
      return;
    }
    const next = nextFinals.map((final, index) => {
      const filler = Array.from({ length: 16 + index * 5 }, pick);
      return [...strips[index].slice(0, VISIBLE), ...filler, ...final];
    });
    setSpinning(true);
    setMotion(false);
    setStrips(next);
    setShift([0, 0, 0]);
    wheelTicks(durations[2]);
    window.setTimeout(() => finish(id), durations[2] + 80);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setMotion(true);
        setShift(next.map((strip) => (strip.length - VISIBLE) * CELL));
      });
    });
  }

  function landed(index: number) {
    if (!motion || index !== 2) return;
    finish(spinId.current);
  }

  function setPullTo(value: number) {
    pullNow.current = value;
    setPull(value);
  }

  function releaseLever(spinNow: boolean) {
    if (spinNow) {
      setPullTo(1);
      spin();
      window.setTimeout(() => setPullTo(0), 280);
      return;
    }
    setPullTo(0);
  }

  function onLeverDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (spinning) return;
    pulling.current = true;
    setHeld(true);
    originY.current = event.clientY - pullNow.current * 130;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onLeverMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!pulling.current || spinning) return;
    const dy = event.clientY - originY.current;
    setPullTo(Math.min(1, Math.max(0, dy / 130)));
  }

  function onLeverUp() {
    if (!pulling.current) return;
    pulling.current = false;
    setHeld(false);
    releaseLever(pullNow.current > 0.72);
  }

  return (
    <div className="slots">
      <div className="slots-backdrop" aria-hidden="true" />
      <button type="button" className="btn btn-ghost slots-back" onClick={onHub}>
        Hub
      </button>
      <div className="slot-machine">
        <div className="slot-stage">
          <div className="slot-cabinet">
            <div className="slot-window">
              <div className="slot-reels">
                {strips.map((strip, index) => (
                  <div className="slot-reel" key={index}>
                    <div
                      className={`slot-strip${motion ? " is-moving" : ""}`}
                      style={{
                        transform: `translateY(-${shift[index]}px)`,
                        transitionDuration: motion ? `${durations[index]}ms` : "0ms",
                      }}
                      onTransitionEnd={() => landed(index)}
                    >
                      {strip.map((id, cell) => (
                        <div className="slot-cell" key={`${index}-${cell}`}>
                          <SymbolFace id={id} />
                        </div>
                      ))}
                    </div>
                    {line != null ? <div className="slot-win" style={{ top: line * CELL }} /> : null}
                  </div>
                ))}
              </div>
              <div className="slot-glass" aria-hidden="true" />
            </div>
            <div className="slot-dock">
              <button type="button" className="slot-key" onClick={() => setPaytable((open) => !open)}>
                Paytable
              </button>
              <div className="slot-readout" aria-live="polite">
                {banner}
              </div>
            </div>
            {paytable ? (
              <ul className="slot-pay">
                {SYMBOLS.map((id) => (
                  <li key={id}>
                    <SymbolFace id={id} />
                    <span>3 {NAMES[id]}s</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <button
            type="button"
            className={`slot-lever${held ? " is-held" : ""}`}
            style={{ "--pull": pull } as CSSProperties}
            aria-label="Pull the lever"
            disabled={spinning}
            onPointerDown={onLeverDown}
            onPointerMove={onLeverMove}
            onPointerUp={onLeverUp}
            onPointerCancel={onLeverUp}
            onKeyDown={(event: ReactKeyboardEvent<HTMLButtonElement>) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              if (spinning) return;
              setPullTo(1);
              window.setTimeout(() => releaseLever(true), 140);
            }}
          >
            <span className="slot-lever-swing">
              <span className="slot-lever-arm" />
              <span className="slot-lever-knob" />
            </span>
            <span className="slot-lever-mount" />
          </button>
        </div>
      </div>
    </div>
  );
}
