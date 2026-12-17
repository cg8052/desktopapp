import { useState } from "react";
import emblem from "@/assets/emblem.jpg";
import type { Wheel, WheelSource } from "@/lib/wheel";

export function Gate({
  wheel,
  source,
  sealError,
  onEnter,
  onForge,
}: {
  wheel: Wheel;
  source: WheelSource;
  sealError: boolean;
  onEnter: () => void;
  onForge: () => void;
}) {
  const [checked, setChecked] = useState(false);

  return (
    <section className="gate">
      <p className="mono-label">18+ / MDNI</p>
      <p className="hint">Minors do not interact.</p>
      <img src={emblem} alt="" className="emblem mt-4" />
      <h1 className="gate-title">
        <span className="block">Myra’s</span>
        <span className="block">Hub</span>
      </h1>
      {source === "sealed" ? (
        <p className="mono-label mt-4">Sealed · {wheel.title}</p>
      ) : (
        <p className="dedication">{wheel.dedication}</p>
      )}
      <p className="signoff">{source === "sealed" ? wheel.signoff : "Enter. The wheel is waiting inside."}</p>
      {sealError ? <p className="hint mt-3">That seal could not be read. This is the low stakes wheel.</p> : null}
      <label className="check-row">
        <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
        <span>I am 18 or older. This is a voluntary tribute, not a purchase.</span>
      </label>
      <button type="button" className="btn btn-gold btn-lg mt-5 w-full max-w-xs" disabled={!checked} onClick={onEnter}>
        Enter
      </button>
      {!checked ? <p className="hint">Confirm you are 18+ to enter.</p> : null}
      <button type="button" className="btn btn-text mt-2" disabled={!checked} onClick={onForge}>
        {source === "sealed" ? "Forge your own" : "Forge a wheel"}
      </button>
    </section>
  );
}
