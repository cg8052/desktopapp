import { useEffect, useState } from "react";
import { getVolume, onVolume, setVolume } from "@/lib/sound";

export function VolumeSlider() {
  const [level, setLevel] = useState(42);

  useEffect(() => {
    setLevel(Math.round(getVolume() * 100));
    return onVolume((value) => setLevel(Math.round(value * 100)));
  }, []);

  return (
    <label className="vol">
      <input
        type="range"
        min={0}
        max={100}
        value={level}
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={level}
        style={{
          background: `linear-gradient(90deg, var(--vol-fill) ${level}%, var(--vol-track) ${level}%)`,
        }}
        onChange={(event) => setVolume(Number(event.target.value) / 100)}
      />
    </label>
  );
}
