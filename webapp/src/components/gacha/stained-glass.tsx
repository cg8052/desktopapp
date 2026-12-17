import { useEffect, useRef } from "react";
import glass from "@/assets/stained-glass.jpg";

function Dust() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const specks = Array.from({ length: 64 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.7 + 0.35,
      speed: Math.random() * 0.00011 + 0.00004,
      drift: (Math.random() - 0.5) * 0.00008,
      alpha: Math.random() * 0.45 + 0.2,
      phase: Math.random() * Math.PI * 2,
    }));
    let running = true;
    let frame = 0;

    const draw = (time: number) => {
      if (!running) return;
      frame = requestAnimationFrame(draw);
      const width = window.innerWidth;
      const height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (const speck of specks) {
        if (!reduce) {
          speck.y -= speck.speed;
          speck.x += speck.drift + Math.sin(time / 4200 + speck.phase) * 0.00012;
          if (speck.y < -0.03) speck.y = 1.03;
          if (speck.x < -0.03) speck.x = 1.03;
          if (speck.x > 1.03) speck.x = -0.03;
        }
        const alpha = speck.alpha * (0.55 + 0.45 * Math.sin(time / 1800 + speck.phase));
        ctx.fillStyle = `rgba(255, 226, 186, ${alpha})`;
        ctx.beginPath();
        ctx.arc(speck.x * width, speck.y * height, speck.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    frame = requestAnimationFrame(draw);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
    };
  }, []);

  return <canvas ref={ref} className="stained-dust" />;
}

export function StainedGlass() {
  return (
    <div className="stained-wall" aria-hidden="true">
      <img src={glass} alt="" className="stained-pane is-left" />
      <img src={glass} alt="" className="stained-pane" />
      <img src={glass} alt="" className="stained-pane is-right" />
      <div className="stained-glow" />
      <Dust />
    </div>
  );
}
