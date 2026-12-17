import { useEffect, useRef, useState } from "react";
import { Atmosphere } from "@/components/gacha/atmosphere";
import { Boot } from "@/components/gacha/boot";
import { Forge } from "@/components/gacha/forge";
import { ForgeLock } from "@/components/gacha/forge-lock";
import { Gate } from "@/components/gacha/gate";
import { Hub } from "@/components/gacha/hub";
import { Legal } from "@/components/gacha/legal";
import { Machine } from "@/components/gacha/machine";
import { Slots } from "@/components/gacha/slots";
import { forgeStatus } from "@/lib/forge-lock";
import { armCasino, playHubMusic, stopMusic } from "@/lib/sound";
import {
  LOW_STAKES_WHEEL,
  clearHash,
  cloneWheel,
  decodeWheel,
  limitSpins,
  menuWheel,
  readToken,
  signature,
  withSpinLimit,
  writeHash,
  type MenuWheelId,
  type Wheel,
  type WheelSource,
} from "@/lib/wheel";

type Screen = "boot" | "gate" | "hub" | "play" | "slots" | "forge" | "lock" | "legal";

export function GachaApp() {
  const [screen, setScreen] = useState<Screen>("boot");
  const [wheel, setWheel] = useState<Wheel>(LOW_STAKES_WHEEL);
  const [source, setSource] = useState<WheelSource>("default");
  const [draft, setDraft] = useState<Wheel>(LOW_STAKES_WHEEL);
  const [sealError, setSealError] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [presetId, setPresetId] = useState<MenuWheelId>("low");
  const [spinOn, setSpinOn] = useState(false);
  const [consumeOn, setConsumeOn] = useState(false);
  const [spins, setSpins] = useState(5);
  const [legalPage, setLegalPage] = useState<"privacy" | "terms">("privacy");
  const origin = useRef<"gate" | "hub" | "play">("gate");

  useEffect(() => {
    const token = readToken();
    if (!token) return;
    const sealed = decodeWheel(token);
    if (!sealed) {
      setSealError(true);
      return;
    }
    setWheel(sealed);
    setSource("sealed");
  }, []);

  useEffect(() => {
    void forgeStatus().then((result) => {
      if (result.unlocked) setUnlocked(true);
    });
  }, []);

  function showPreset(id: MenuWheelId, limit: boolean, count: number) {
    const base = cloneWheel(menuWheel(id));
    setPresetId(id);
    setSpinOn(limit);
    setSpins(count);
    const built = limit ? withSpinLimit(base, count) : { ...base, spinLimit: false };
    const next = limitSpins({ ...built, consume: consumeOn });
    setSpins(next.spins);
    setWheel(next);
    setSource("default");
    setSealError(false);
    clearHash();
  }

  function rollStart(): number {
    return 1 + Math.floor(Math.random() * 8) + 2;
  }

  function openForge(from: "gate" | "hub" | "play") {
    origin.current = from;
    if (!unlocked) {
      setScreen("lock");
      return;
    }
    setDraft(cloneWheel(source === "sealed" ? LOW_STAKES_WHEEL : wheel));
    setScreen("forge");
  }

  const art = screen === "forge" ? draft : wheel;
  const scene =
    screen === "hub" || screen === "legal"
      ? "hub"
      : screen === "gate"
        ? "enter"
        : (screen === "play" || screen === "forge") && (art.background || art.backgroundUrl)
          ? "wheel"
          : screen === "play"
            ? "face"
            : "altar";

  return (
    <div className={`stage${screen === "hub" || screen === "legal" ? " is-hub" : ""}${screen === "hub" ? " is-wine" : ""}${screen === "gate" ? " is-enter" : ""}${screen === "play" ? " is-wheel" : ""}`}>
      <Atmosphere scene={scene} wheelBg={art.background} wheelBgUrl={art.backgroundUrl} glass={screen === "hub"} />
      <main className="sheet">
        {screen === "boot" ? <Boot onDone={() => setScreen((current) => (current === "boot" ? "gate" : current))} /> : null}
        {screen === "gate" ? (
          <Gate
            wheel={wheel}
            source={source}
            sealError={sealError}
            onEnter={() => {
              armCasino();
              setScreen("hub");
            }}
            onForge={() => openForge("gate")}
          />
        ) : null}
        {screen === "hub" ? (
          <Hub
            wheel={wheel}
            source={source}
            onWheel={() => {
              armCasino();
              setScreen("play");
            }}
            onSlots={() => {
              stopMusic();
              setScreen("slots");
            }}
            onLegal={(page) => {
              setLegalPage(page);
              setScreen("legal");
            }}
          />
        ) : null}
        {screen === "legal" ? (
          <Legal page={legalPage} onBack={() => setScreen("hub")} onSwitch={setLegalPage} />
        ) : null}
        {screen === "slots" ? (
          <Slots
            onHub={() => {
              playHubMusic();
              setScreen("hub");
            }}
          />
        ) : null}
        {screen === "play" ? (
          <Machine
            key={signature(wheel)}
            wheel={wheel}
            source={source}
            onForge={() => openForge("play")}
            onHub={() => setScreen("hub")}
            presetId={presetId}
            spinOn={spinOn}
            spins={spins}
            onPreset={(id) => showPreset(id, spinOn, spinOn ? spins : 5)}
            onSpin={(on) => showPreset(presetId, on, on ? rollStart() : spins)}
            onReroll={() => showPreset(presetId, true, rollStart())}
            onConsume={(on) => {
              setConsumeOn(on);
              const next = limitSpins({ ...wheel, consume: on });
              setSpins(next.spins);
              setWheel(next);
            }}
          />
        ) : null}
        {screen === "lock" ? (
          <ForgeLock
            onCancel={() => setScreen(origin.current)}
            onUnlocked={() => {
              setUnlocked(true);
              setDraft(cloneWheel(source === "sealed" ? LOW_STAKES_WHEEL : wheel));
              setScreen("forge");
            }}
          />
        ) : null}
        {screen === "forge" && unlocked ? (
          <Forge
            draft={draft}
            onChange={setDraft}
            onBack={() => setScreen(origin.current)}
            onPlay={(next) => {
              armCasino();
              writeHash(next);
              setWheel(next);
              setSource("sealed");
              setScreen("play");
            }}
          />
        ) : null}
      </main>
    </div>
  );
}
