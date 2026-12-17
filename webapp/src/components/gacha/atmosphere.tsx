import { useEffect, useState } from "react";
import desk from "@/assets/bg-desk.jpg";
import phone from "@/assets/bg-phone.jpg";
import face from "@/assets/face.jpg";
import hubMyra from "@/assets/hub-myra.png";
import enter from "@/assets/enter.webp";
import low from "@/assets/low.webp";
import medium from "@/assets/medium.webp";
import high from "@/assets/high.webp";
import { StainedGlass } from "@/components/gacha/stained-glass";
import { httpsMedia, isVideoMedia, mediaSrc, type WheelBackground } from "@/lib/wheel";

const WHEEL_ART: Record<Exclude<WheelBackground, "">, string> = {
  low,
  medium,
  high,
};

const PRELOAD = [enter, low, medium, high, face, hubMyra, desk, phone];

if (typeof window !== "undefined") {
  for (const src of PRELOAD) {
    const img = new Image();
    img.src = src;
    void img.decode?.().catch(() => undefined);
  }
}

function useReadySrc(src: string) {
  const [shown, setShown] = useState(src);
  if (!src && shown) setShown("");
  useEffect(() => {
    if (!src || src === shown) return;
    let cancelled = false;
    const img = new Image();
    img.src = src;
    const finish = () => {
      if (!cancelled) setShown(src);
    };
    if (img.complete && img.naturalWidth > 0) finish();
    else {
      img.onload = finish;
      img.onerror = finish;
    }
    return () => {
      cancelled = true;
    };
  }, [src, shown]);
  return shown;
}

export function Atmosphere({
  scene,
  wheelBg = "",
  wheelBgUrl = "",
  glass = false,
}: {
  scene: "altar" | "enter" | "hub" | "face" | "wheel";
  wheelBg?: WheelBackground;
  wheelBgUrl?: string;
  glass?: boolean;
}) {
  const sway = scene === "hub" || scene === "enter" || scene === "wheel";
  const mediaUrl = httpsMedia(wheelBgUrl);
  const video = scene === "wheel" && mediaUrl && isVideoMedia(mediaUrl) ? mediaSrc(mediaUrl) : "";
  const wanted =
    video ? "" : scene === "wheel" && mediaUrl ? mediaSrc(mediaUrl) : scene === "enter" ? enter : scene === "wheel" && wheelBg ? WHEEL_ART[wheelBg] : "";
  const shown = useReadySrc(wanted);

  useEffect(() => {
    if (!sway) return;
    const stage = document.querySelector<HTMLElement>(".stage");
    if (!stage) return;
    const onMove = (event: MouseEvent) => {
      const x = event.clientX / window.innerWidth - 0.5;
      const y = event.clientY / window.innerHeight - 0.5;
      stage.style.setProperty("--sway-x", `${(x * 24).toFixed(2)}px`);
      stage.style.setProperty("--sway-y", `${(y * 15).toFixed(2)}px`);
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      stage.style.removeProperty("--sway-x");
      stage.style.removeProperty("--sway-y");
    };
  }, [sway]);

  return (
    <div className="bg-field" aria-hidden="true">
      {glass ? <StainedGlass /> : null}
      {shown ? <img src={shown} alt="" className="bg-photo is-cover" /> : null}
      {video ? (
        <video
          key={video}
          className="bg-photo is-cover"
          src={video}
          autoPlay
          loop
          playsInline
          preload="auto"
          ref={(node) => {
            if (!node) return;
            node.muted = true;
            void node.play().catch(() => undefined);
          }}
        />
      ) : null}
      {!shown && !video && scene === "hub" && !glass ? <img src={hubMyra} alt="" className="bg-photo is-face is-hub-portrait" /> : null}
      {!shown && !video && scene === "face" ? <img src={face} alt="" className="bg-photo is-face" /> : null}
      {!shown && !video && scene === "altar" ? (
        <>
          <img src={phone} alt="" className="bg-photo md:hidden" />
          <img src={desk} alt="" className="bg-photo hidden md:block" />
        </>
      ) : null}
      <div className={scene === "hub" || scene === "face" ? "scrim is-face" : shown || video ? "scrim is-photo" : "scrim"} />
      <div className="crt">
        <div className="crt-scan" />
        <div className="crt-rgb" />
        <div className="crt-roll" />
        <div className="crt-vignette" />
        <div className="crt-flicker" />
        <div className="crt-tear" />
      </div>
    </div>
  );
}
