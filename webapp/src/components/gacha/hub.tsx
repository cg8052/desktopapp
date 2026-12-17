import { useEffect, useState, type MouseEvent } from "react";
import { ArrowUpRight, Crown, Volume2, VolumeX } from "lucide-react";
import { onSound, setSoundPref, wantsSound } from "@/lib/sound";
import { VolumeSlider } from "@/components/gacha/volume";
import { Wine } from "@/components/gacha/wine";
import { WISHLIST, type Wheel, type WheelSource } from "@/lib/wheel";
import hubMyra from "@/assets/hub-myra.png";

export function Hub({
  wheel,
  source,
  onWheel,
  onSlots,
  onLegal,
}: {
  wheel: Wheel;
  source: WheelSource;
  onWheel: () => void;
  onSlots: () => void;
  onLegal: (page: "privacy" | "terms") => void;
}) {
  const sealed = source === "sealed";
  const [sound, setSound] = useState(false);

  useEffect(() => {
    setSound(wantsSound());
    return onSound(setSound);
  }, []);

  useEffect(() => {
    const cursor = document.createElement("span");
    cursor.className = "hub-cursor";
    cursor.setAttribute("aria-hidden", "true");
    document.body.appendChild(cursor);
    const onMove = (event: globalThis.MouseEvent) => {
      cursor.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0) translate(-50%, -50%)`;
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      cursor.remove();
    };
  }, []);

  function trackGlow(event: MouseEvent<HTMLElement>) {
    const root = event.currentTarget;
    root.classList.add("is-glow");
    root.querySelectorAll<HTMLElement>("a, button").forEach((card) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--glow-x", `${event.clientX - rect.left}px`);
      card.style.setProperty("--glow-y", `${event.clientY - rect.top}px`);
    });
  }

  return (
    <section
      className="hub"
      onMouseMove={trackGlow}
      onMouseLeave={(event) => event.currentTarget.classList.remove("is-glow")}
    >
      <Wine />
      <img src={hubMyra} alt="" className="bg-photo is-face is-hub-portrait" />
      <div className="portrait-light" aria-hidden="true" />
      <header className="hub-intro">
        <h1>Welcome, Loser</h1>
      </header>

      <a className="hub-throne" href={WISHLIST} target="_blank" rel="noreferrer noopener">
        <span className="hub-crown" aria-hidden="true">
          <Crown className="icon" />
        </span>
        <span>
          <span className="hub-rank">Throne</span>
          <span className="hub-card-title">Wishlist</span>
          <span className="hub-card-desc">Tribute your goddess.</span>
        </span>
        <ArrowUpRight className="icon hub-arrow" />
      </a>

      <div className="hub-links">
        <a className="hub-link" href="https://x.com/WorshipMyra_?s=20" target="_blank" rel="noreferrer noopener">
          <span className="hub-link-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="icon">
              <path
                fill="currentColor"
                d="M18.2 2H21l-6.5 7.4L22 22h-6.8l-4.7-6.2L5.7 22H3l7-8L2 2h7l4.3 5.7L18.2 2Zm-1.2 18h1.9L7.1 3.9H5.1L17 20Z"
              />
            </svg>
          </span>
          <span className="hub-link-name">Twitter / X</span>
        </a>
        <a className="hub-link" href="https://t.co/up7uKq83b0" target="_blank" rel="noreferrer noopener">
          <span className="hub-link-mark is-discord" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="icon">
              <path
                fill="currentColor"
                d="M19.3 5.2A17 17 0 0 0 15 4l-.4.8a15 15 0 0 1 3.7 1.4 14 14 0 0 0-13.6 0A15 15 0 0 1 8.4 4L8 4a17 17 0 0 0-4.3 1.2C1.2 8.7.4 12.1.6 15.5A17.2 17.2 0 0 0 6 18l.8-1.1a11 11 0 0 1-1.6-.8l.4-.3c3.2 1.5 6.6 1.5 9.8 0l.4.3c-.5.3-1 .6-1.6.8l.8 1.1a17.2 17.2 0 0 0 5.4-2.5c.5-4-.8-7.4-2.1-10.3ZM8.8 13.7c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.9.9 1.8 2-.8 2-1.8 2Zm6.4 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.9.9 1.8 2-.8 2-1.8 2Z"
              />
            </svg>
          </span>
          <span className="hub-link-name">Discord</span>
        </a>
      </div>

      <button type="button" className="hub-dest hub-dest-wheel" onClick={onWheel}>
        <span className="hub-dest-glow" aria-hidden="true" />
        <span>
          <span className="hub-dest-title">{sealed ? "Sealed" : "The wheel"}</span>
          <span className="hub-card-desc">{sealed ? wheel.title : "Risk it · spin it"}</span>
        </span>
        {sealed ? <span className="hub-stamp">Sent</span> : null}
        <span className="hub-dest-go" aria-hidden="true">
          <svg className="hub-go-arrow" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.8 16.8c3.2-2.4 6.2-6 8.6-9.2" />
            <path d="M11.4 8.2 16.2 7.1 14.6 11.8" />
          </svg>
        </span>
      </button>

      <button type="button" className="hub-dest hub-dest-wheel hub-dest-slots" onClick={onSlots}>
        <span className="hub-dest-glow" aria-hidden="true" />
        <span>
          <span className="hub-dest-title">The slots</span>
          <span className="hub-card-desc">Pray · pull the lever</span>
        </span>
        <span className="hub-dest-go" aria-hidden="true">
          <svg className="hub-go-arrow" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6.8 16.8c3.2-2.4 6.2-6 8.6-9.2" />
            <path d="M11.4 8.2 16.2 7.1 14.6 11.8" />
          </svg>
        </span>
      </button>

      <footer className="hub-foot">
        <span className="hub-age">18+</span>
        <button
          type="button"
          className={`hub-sound${sound ? " is-on" : ""}`}
          aria-pressed={sound}
          aria-label={sound ? "Sound on" : "Sound off"}
          onClick={() => {
            const next = !sound;
            setSound(next);
            setSoundPref(next);
          }}
        >
          {sound ? <Volume2 className="icon" /> : <VolumeX className="icon" />}
        </button>
        <VolumeSlider />
        <nav className="hub-legal" aria-label="Legal">
          <button type="button" onClick={() => onLegal("privacy")}>
            Privacy
          </button>
          <button type="button" onClick={() => onLegal("terms")}>
            Terms
          </button>
        </nav>
      </footer>
    </section>
  );
}
