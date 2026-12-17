import { useState } from "react";
import { FORGE_PASSWORD, unlockForge } from "@/lib/forge-lock";

export function ForgeLock({ onCancel, onUnlocked }: { onCancel: () => void; onUnlocked: () => void }) {
  const [value, setValue] = useState("");
  const [bad, setBad] = useState(false);

  return (
    <section className="gate">
      <p className="mono-label">FORGE</p>
      <h2 className="altar-title mt-4">The forge is sealed</h2>
      <p className="hint">The word stays on this device.</p>
      <form
        className="mt-4 w-full max-w-xs"
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim() !== FORGE_PASSWORD) {
            setBad(true);
            return;
          }
          unlockForge();
          onUnlocked();
        }}
      >
        <input
          className="forge-input"
          type="password"
          autoComplete="current-password"
          value={value}
          aria-label="Forge password"
          onChange={(event) => {
            setValue(event.target.value);
            setBad(false);
          }}
        />
        {bad ? <p className="hint">That is not the word.</p> : null}
        <button type="submit" className="btn btn-gold mt-3 w-full">
          Unlock
        </button>
      </form>
      <button type="button" className="btn btn-text mt-2" onClick={onCancel}>
        Back
      </button>
    </section>
  );
}
