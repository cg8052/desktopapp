import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Volume2, VolumeX } from "lucide-react";
import { onSound, setSoundPref, stopTicks, wantsSound, wheelTicks, winChime } from "@/lib/sound";
import { VolumeSlider } from "@/components/gacha/volume";
import { listFeed, recordSpin, type FeedItem } from "@/lib/feed";
import {
  MENU_WHEELS,
  WISHLIST,
  clearPulls,
  loadPulls,
  hitValue,
  money,
  pickSlice,
  savePulls,
  sliceArcs,
  sliceFace,
  spinBonus,
  tributeAmount,
  type MenuWheelId,
  type PullHit,
  type Slice,
  type Wheel,
  type WheelSource,
} from "@/lib/wheel";

const SPIN_MS = 6600;
const COLORS = ["#3a1468", "#4a1878", "#2c1058", "#5a2088", "#34145e", "#461870"];

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
  }, []);
  return reduced;
}

function wedge(cx: number, cy: number, r: number, start: number, end: number): string {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const large = end - start > 180 ? 1 : 0;
  const x1 = cx + r * Math.cos(rad(start));
  const y1 = cy + r * Math.sin(rad(start));
  const x2 = cx + r * Math.cos(rad(end));
  const y2 = cy + r * Math.sin(rad(end));
  return `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
}

function nextRotation(current: number, arc: { start: number; end: number }): number {
  const span = Math.max(arc.end - arc.start, 0.01);
  const pad = Math.min(span * 0.12, Math.max(1.4, span * 0.07));
  const reach = Math.max((span - pad * 2) / 2, span * 0.08);
  const offset = pad + Math.random() ** 2 * reach;
  const angle = Math.random() < 0.5 ? arc.start + offset : arc.end - offset;
  const landing = -angle;
  const mod = ((current % 360) + 360) % 360;
  const landMod = ((landing % 360) + 360) % 360;
  let delta = landMod - mod;
  if (delta <= 0) delta += 360;
  return current + 5 * 360 + delta;
}

export function PrizeWheel({
  slices,
  rotation,
  animate,
  spinning,
  winnerId,
  held,
  onSpin,
  canSpin,
}: {
  slices: Slice[];
  rotation: number;
  animate: boolean;
  spinning: boolean;
  winnerId: string | null;
  held?: boolean;
  onSpin?: () => void;
  canSpin?: boolean;
}) {
  const arcs = sliceArcs(slices);
  return (
    <div className="dial">
      <div className="dial-pointer" aria-hidden="true" />
      <div
        className={`dial-rotor${spinning ? " is-spinning" : ""}${held ? " is-held" : ""}`}
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: animate ? `transform ${SPIN_MS}ms cubic-bezier(0.07, 0.82, 0.02, 1)` : "none",
        }}
      >
        <div className="dial-idle">
          <svg viewBox="0 0 200 200" className="dial-svg" aria-hidden="true">
            {slices.map((slice, index) => {
              const arc = arcs[index] ?? { start: 0, end: 0, mid: 0 };
              const sweep = arc.end - arc.start;
              const mid = ((arc.mid - 90) * Math.PI) / 180;
              const labelR = sweep < 24 ? 70 : 64;
              const lx = 100 + labelR * Math.cos(mid);
              const ly = 100 + labelR * Math.sin(mid);
              const face = sliceFace(slice);
              const hit = winnerId === slice.id;
              return (
                <g key={slice.id}>
                  <path
                    d={wedge(100, 100, 94, arc.start - 90, arc.end - 90)}
                    fill={hit ? "#9a4ee0" : COLORS[index % COLORS.length]}
                    stroke={hit ? "#2a2a2a" : "#2a2a2a"}
                    strokeWidth={hit ? 1.6 : 0.7}
                  />
                  <text
                    x={lx}
                    y={ly}
                    fill="#fff"
                    fontSize={sweep < 18 ? 5.2 : face.length > 12 ? 6.4 : 8.4}
                    fontFamily="Cormorant Garamond, Palatino, serif"
                    fontWeight={600}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${arc.mid}, ${lx}, ${ly})`}
                  >
                    {face}
                  </text>
                </g>
              );
            })}
            <circle cx="100" cy="100" r="94" fill="none" stroke="#2a2a2a" strokeWidth="2.4" />
          </svg>
        </div>
      </div>
      {onSpin ? (
        <button type="button" className="dial-hub" onClick={onSpin} disabled={!canSpin}>
          Spin
        </button>
      ) : (
        <div className="dial-hub">Myra</div>
      )}
    </div>
  );
}

export function Machine({
  wheel,
  source,
  onForge,
  onHub,
  presetId,
  spinOn,
  spins,
  onPreset,
  onSpin,
  onReroll,
  onConsume,
}: {
  wheel: Wheel;
  source: WheelSource;
  onForge: () => void;
  onHub: () => void;
  presetId?: MenuWheelId;
  spinOn?: boolean;
  spins?: number;
  onPreset?: (id: MenuWheelId) => void;
  onSpin?: (on: boolean) => void;
  onReroll?: () => void;
  onConsume?: (on: boolean) => void;
}) {
  const reduced = useReducedMotion();
  const saved = useRef(loadPulls(wheel)).current;
  const goneRef = useRef<string[]>(saved.gone);
  const [board, setBoard] = useState(() => wheel.slices.filter((slice) => !goneRef.current.includes(slice.id)));
  const [hits, setHits] = useState<PullHit[]>(saved.hits);
  const [spinsLeft, setSpinsLeft] = useState(() =>
    typeof saved.left === "number" ? saved.left : Math.max(0, wheel.spins || 0),
  );
  const spinsRef = useRef(spinsLeft);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(() => -(sliceArcs(board)[0]?.mid ?? 0));
  const [animate, setAnimate] = useState(false);
  const [landed, setLanded] = useState<Slice | null>(null);
  const [flash, setFlash] = useState(false);
  const [sound, setSound] = useState(false);
  const tokenRef = useRef(0);

  useEffect(() => {
    setSound(wantsSound());
    return onSound(setSound);
  }, []);

  useEffect(() => {
    if (!spinning || !sound || reduced) return;
    wheelTicks(SPIN_MS);
    return () => stopTicks();
  }, [spinning, sound, reduced]);

  const canSpin = board.length > 0 && !spinning && !(wheel.spinLimit && spinsLeft <= 0);
  const total = hits.reduce((sum, hit) => sum + hitValue(hit.face), 0);
  const settled = wheel.spinLimit && spinsLeft === 0 && !spinning && hits.length > 0;

  function spin() {
    if (!canSpin) return;
    if (wheel.spinLimit) {
      spinsRef.current -= 1;
      setSpinsLeft(spinsRef.current);
    }
    const result = pickSlice({ ...wheel, slices: board });
    const bonus = wheel.spinLimit ? spinBonus(result) : 0;
    const index = Math.max(0, board.findIndex((slice) => slice.id === result.id));
    const base = -(sliceArcs(board)[0]?.mid ?? 0);
    const final = nextRotation(base, sliceArcs(board)[index] ?? { start: 0, end: 0, mid: 0 });
    const token = ++tokenRef.current;
    setLanded(null);
    setSpinning(true);
    setAnimate(false);
    setRotation(base);
    const finish = () => {
      if (tokenRef.current !== token) return;
      setSpinning(false);
      if (bonus) spinsRef.current += bonus;
      if (wheel.spinLimit && wheel.consume) {
        const removed = !goneRef.current.includes(result.id);
        spinsRef.current = Math.min(spinsRef.current, Math.max(0, board.length - (removed ? 1 : 0)));
      }
      if (wheel.spinLimit) setSpinsLeft(spinsRef.current);
      if ((wheel.consume || result.once) && !goneRef.current.includes(result.id)) {
        goneRef.current = [...goneRef.current, result.id];
        setBoard((slices) => slices.filter((slice) => slice.id !== result.id));
      }
      const next = [{ face: sliceFace(result), at: Date.now() }, ...hits].slice(0, 100);
      setHits(next);
      savePulls(wheel, { hits: next, gone: goneRef.current, ...(wheel.spinLimit ? { left: spinsRef.current } : {}) });
      const done = wheel.spinLimit && spinsRef.current <= 0;
      setLanded(done ? { ...result, id: "total" } : result);
      setFlash(true);
      window.setTimeout(() => setFlash(false), 720);
      if (!done && sound && !reduced) winChime();
      if (source === "default" && presetId) {
        const name = MENU_WHEELS.find((item) => item.id === presetId)?.name;
        if (name) void recordSpin({ data: { wheel: name, face: sliceFace(result) } }).catch(() => undefined);
      }
    };
    if (reduced) {
      setRotation(final);
      finish();
      return;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setAnimate(true);
        setRotation(final);
        window.setTimeout(finish, SPIN_MS);
      });
    });
  }

  const showTotal = settled && landed?.id === "total";
  const due = landed && landed.id !== "total" ? tributeAmount(landed) : null;

  return (
    <div className="play-stage">
      <div className="play-top">
      <div className="play-head">
        {source === "default" && onPreset && onSpin && onReroll && presetId ? (
          <div className="menu-picks">
            <div className="menu-grid">
              {MENU_WHEELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`btn btn-ghost menu-pick${presetId === item.id ? " is-on" : ""}`}
                  aria-pressed={presetId === item.id}
                  onClick={() => onPreset(item.id)}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <div className="menu-toggles">
              <label className="once-toggle">
                <input type="checkbox" checked={Boolean(spinOn)} onChange={(event) => onSpin(event.target.checked)} />
                <span>Spin limit</span>
              </label>
              {onConsume ? (
                <label className="once-toggle">
                  <input type="checkbox" checked={wheel.consume} onChange={(event) => onConsume(event.target.checked)} />
                  <span>Remove when hit</span>
                </label>
              ) : null}
              {spinOn ? (
                <button type="button" className="btn btn-text" onClick={onReroll}>
                  d8+2 · {spins} {spins === 1 ? "spin" : "spins"}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
      <aside className="play-side">
          <div className="rules-card">
            <p className="mono-label">The rules</p>
            <ul>
              <li>18+ only. Minors do not interact.</li>
              <li>A tribute is voluntary. It is not a purchase.</li>
              <li>Whatever the wheel lands on is the gift you send.</li>
              <li>Send that exact amount on her Throne.</li>
              <li>Lower gifts land more often.</li>
            </ul>
          </div>
          <aside className="hit-log">
          <div className="hit-head">
            <p className="mono-label">Hits</p>
            <button
              type="button"
              className="btn btn-text"
              onClick={() => {
                setHits([]);
                goneRef.current = [];
                setBoard(wheel.slices);
                setSpinsLeft(wheel.spins);
                spinsRef.current = wheel.spins;
                clearPulls(wheel);
              }}
            >
              Clear
            </button>
          </div>
          {hits.length === 0 ? <p className="hint">Nothing yet.</p> : null}
          <ol>
            {hits.map((hit) => (
              <li key={hit.at}>{hit.face}</li>
            ))}
          </ol>
          {wheel.spinLimit ? (
            <p className="mono-label mt-3">
              {spinsLeft} {spinsLeft === 1 ? "spin" : "spins"}
            </p>
          ) : null}
          </aside>
        </aside>
      </div>
      <div className="play-layout">
        <div className="play-main">
          <div className="wheel-slot">
          <h2 className="altar-title play-title">{wheel.title}</h2>
          {board.length > 0 ? (
            <div className="dial-slot">
              <PrizeWheel
                slices={board}
                rotation={rotation}
                animate={animate}
                spinning={spinning}
                held={Boolean(landed)}
                winnerId={landed && landed.id !== "total" ? landed.id : null}
                onSpin={spin}
                canSpin={canSpin && !landed}
              />
              {landed ? (
                <div className="result-pop is-on-wheel" role="dialog" aria-modal="true" aria-label="Pull result">
                  <button
                    type="button"
                    className="result-pop-back"
                    aria-label="Close"
                    onClick={() => {
                      setLanded(null);
                      setFlash(false);
                    }}
                  />
                  <section className={`result-card${flash && !reduced ? " is-flash" : ""}${showTotal ? " is-total" : ""}`}>
                    {flash && !reduced ? <div className="result-flash" aria-hidden="true" /> : null}
                    {showTotal ? (
                      <>
                        <p className="mono-label">Grand total</p>
                        <p className="amount glisten">{money(total)}</p>
                        <p className="total-spins">
                          {hits.length} {hits.length === 1 ? "spin" : "spins"}
                        </p>
                        <p className="flavor">The spins are spent. Send the whole tribute.</p>
                        <a className="btn btn-rose btn-lg mt-4" href={WISHLIST} target="_blank" rel="noreferrer noopener">
                          Send {money(total)} on Throne
                          <span className="result-share" aria-hidden="true">
                            <ArrowUpRight className="icon" />
                          </span>
                        </a>
                      </>
                    ) : (
                      <>
                        <p className="mono-label">The gift</p>
                        <p className={`amount glisten${due == null ? " is-words" : ""}`}>{sliceFace(landed)}</p>
                        {landed.flavor ? <p className="flavor">{landed.flavor}</p> : null}
                        {due != null ? (
                          <a className="btn btn-rose btn-lg mt-4" href={WISHLIST} target="_blank" rel="noreferrer noopener">
                            Send {money(due)} on Throne
                            <span className="result-share" aria-hidden="true">
                              <ArrowUpRight className="icon" />
                            </span>
                          </a>
                        ) : (
                          <p className="hint mt-3">No tribute on this pull. The wheel said what it said.</p>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-text mt-2"
                      onClick={() => {
                        setLanded(null);
                        setFlash(false);
                      }}
                    >
                      Close
                    </button>
                  </section>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="hint text-center">The wheel is empty.</p>
          )}
        </div>
      </div>
      </div>
      <LiveFeed />
      <div className="play-tools">
        <p className="mono-label basis-full">COM1  9600  8N1</p>
        <button
          type="button"
          className="btn btn-ghost"
          aria-pressed={sound}
          onClick={() => {
            const next = !sound;
            setSound(next);
            setSoundPref(next);
          }}
        >
          {sound ? <Volume2 className="icon" /> : <VolumeX className="icon" />}
          {sound ? "Sound" : "Muted"}
        </button>
        <VolumeSlider />
        <button type="button" className="btn btn-ghost" onClick={onHub}>
          Hub
        </button>
        <button type="button" className="btn btn-ghost" onClick={onForge}>
          Forge
        </button>
      </div>
    </div>
  );
}

function ago(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function LiveFeed() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    let stop = false;
    const load = () => {
      void listFeed()
        .then((rows) => {
          if (!stop) setItems(rows);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      const room = window.innerHeight - top - 12;
      el.style.maxHeight = `${Math.max(120, room)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    window.addEventListener("scroll", fit, true);
    return () => {
      window.removeEventListener("resize", fit);
      window.removeEventListener("scroll", fit, true);
    };
  }, [items.length]);

  return (
    <aside ref={box} className="panel live-feed" aria-label="Live feed">
      <p className="mono-label">Live · 1 month</p>
      {items.length === 0 ? <p className="hint">No public spins yet.</p> : null}
      <ol>
        {items.map((item) => (
          <li key={item.id}>
            <span>
              {item.wheel} · {item.face}
            </span>
            <span className="muted">{ago(item.at)}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
