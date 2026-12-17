import { useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { PrizeWheel } from "@/components/gacha/machine";
import {
  FATE_WHEEL,
  HIGH_STAKES_WHEEL,
  LOW_STAKES_WHEEL,
  MEDIUM_STAKES_WHEEL,
  blankSlice,
  cloneWheel,
  devoteeLink,
  loadLibrary,
  saveToLibrary,
  sliceArcs,
  sliceFace,
  wheelError,
  withSpinLimit,
  limitSpins,
  deleteSaved,
  decodeWheel,
  type SavedWheel,
  type Slice,
  type Wheel,
} from "@/lib/wheel";

export function Forge({
  draft,
  onChange,
  onBack,
  onPlay,
}: {
  draft: Wheel;
  onChange: (wheel: Wheel) => void;
  onBack: () => void;
  onPlay: (wheel: Wheel) => void;
}) {
  const [library, setLibrary] = useState<SavedWheel[]>(() => loadLibrary());
  const [note, setNote] = useState("");
  const [link, setLink] = useState("");
  const error = wheelError(draft);

  function patch(partial: Partial<Wheel>) {
    onChange(limitSpins({ ...draft, ...partial }));
  }

  function patchSlice(id: string, partial: Partial<Slice>) {
    onChange({
      ...draft,
      slices: draft.slices.map((slice) => (slice.id === id ? { ...slice, ...partial, label: partial.text ?? slice.label } : slice)),
    });
  }

  return (
    <section className="forge">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="altar-title">Seal a wheel</h2>
        <button type="button" className="btn btn-text" onClick={onBack}>
          Back
        </button>
      </div>
      <div className="forge-layout">
        <aside className="forge-preview">
          <p className="mono-label">Preview</p>
          <PrizeWheel
            slices={draft.slices}
            rotation={-(sliceArcs(draft.slices)[0]?.mid ?? 0)}
            animate={false}
            spinning={false}
            winnerId={null}
          />
          <label className="once-toggle">
            <input
              type="checkbox"
              checked={draft.spinLimit}
              onChange={(event) => {
                if (!event.target.checked) patch({ spinLimit: false });
                else patch(withSpinLimit(draft, draft.spins || 6));
              }}
            />
            <span>Spin limit</span>
          </label>
          <label className="once-toggle">
            <input type="checkbox" checked={draft.consume} onChange={(event) => patch({ consume: event.target.checked })} />
            <span>Remove when hit</span>
          </label>
          {draft.spinLimit ? <p className="hint">Starts with {draft.spins} spins.</p> : null}
        </aside>
        <div>
          <label className="field">
            <span>Wheel title</span>
            <input value={draft.title} onChange={(event) => patch({ title: event.target.value })} />
          </label>
          <label className="field">
            <span>Background</span>
            <select value={draft.background} onChange={(event) => patch({ background: event.target.value as Wheel["background"] })}>
              <option value="">None</option>
              <option value="low">Low stakes</option>
              <option value="medium">Medium stakes</option>
              <option value="high">High stakes</option>
            </select>
          </label>
          <label className="field">
            <span>Background link</span>
            <input
              value={draft.backgroundUrl}
              placeholder="https://… picture, mp4, or webm"
              onChange={(event) => patch({ backgroundUrl: event.target.value })}
            />
          </label>
          <p className="hint">A direct image or video link. Video plays on a loop. This replaces the preset picture.</p>
          <div className="item-list">
            {draft.slices.map((slice, index) => (
              <div key={slice.id} className="item-block">
                <div className="item-row">
                  <input
                    value={slice.text}
                    aria-label={`Item ${index + 1}`}
                    onChange={(event) => patchSlice(slice.id, { text: event.target.value })}
                  />
                  <input
                    className="weight"
                    type="number"
                    min={1}
                    max={999}
                    value={slice.weight}
                    aria-label="Chance"
                    onChange={(event) => patchSlice(slice.id, { weight: Number(event.target.value) || 1 })}
                  />
                  <label className="once-toggle" title="Remove once hit">
                    <input
                      type="checkbox"
                      checked={slice.once}
                      onChange={(event) => patchSlice(slice.id, { once: event.target.checked })}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-text"
                    aria-label="Remove item"
                    disabled={draft.slices.length <= 2}
                    onClick={() => patch({ slices: draft.slices.filter((item) => item.id !== slice.id) })}
                  >
                    <Trash2 className="icon" />
                  </button>
                </div>
                <details className="item-drop">
                  <summary>Description</summary>
                  <input
                    value={slice.flavor}
                    aria-label={`Description for item ${index + 1}`}
                    placeholder="Optional. Shown when this item is hit."
                    onChange={(event) => patchSlice(slice.id, { flavor: event.target.value })}
                  />
                </details>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-ghost mt-2"
            disabled={draft.slices.length >= 20}
            onClick={() => patch({ slices: [...draft.slices, blankSlice()] })}
          >
            <Plus className="icon" /> Add item
          </button>
          {error ? <p className="hint">{error}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-gold"
              disabled={Boolean(error)}
              onClick={() => {
                const href = devoteeLink(draft);
                setLink(href);
                void navigator.clipboard.writeText(href).then(() => setNote("Devotee link copied."));
              }}
            >
              <Copy className="icon" /> Copy devotee link
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={Boolean(error)}
              onClick={() => {
                saveToLibrary(draft);
                setLibrary(loadLibrary());
                setNote("Saved on this device.");
              }}
            >
              Save on this device
            </button>
            <button type="button" className="btn btn-text" onClick={() => onChange(cloneWheel(LOW_STAKES_WHEEL))}>
              Low stakes
            </button>
            <button type="button" className="btn btn-text" onClick={() => onChange(cloneWheel(MEDIUM_STAKES_WHEEL))}>
              Medium stakes
            </button>
            <button type="button" className="btn btn-text" onClick={() => onChange(cloneWheel(HIGH_STAKES_WHEEL))}>
              High stakes
            </button>
            <button type="button" className="btn btn-text" onClick={() => onChange(cloneWheel(FATE_WHEEL))}>
              Reward / punishment
            </button>
            <button type="button" className="btn btn-gold" disabled={Boolean(error)} onClick={() => onPlay(draft)}>
              Play this wheel
            </button>
          </div>
          {note ? <p className="hint mt-2">{note}</p> : null}
          {link ? <textarea className="forge-input mt-2" readOnly value={link} rows={3} /> : null}
          {library.length > 0 ? (
            <div className="panel mt-4">
              <p className="mono-label">Saved wheels</p>
              <ul className="saved-list">
                {library.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="btn btn-text"
                      onClick={() => {
                        const next = decodeWheel(item.token);
                        if (next) onChange(next);
                      }}
                    >
                      {item.name}
                    </button>
                    <button
                      type="button"
                      className="btn btn-text"
                      onClick={() => {
                        deleteSaved(item.id);
                        setLibrary(loadLibrary());
                      }}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
