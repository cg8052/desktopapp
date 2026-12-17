import { useEffect, useRef } from "react";
import wineLight from "@/assets/wine-light.png";

const NODES = 48;

export function Wine() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nodes = Array.from({ length: NODES }, () => ({ y: 0, vy: 0 }));
    const light = new Image();
    light.src = wineLight;
    const pointer = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.7, vx: 0, vy: 0 };
    let frame = 0;
    let running = true;
    let ready = false;

    const onMove = (event: MouseEvent) => {
      pointer.vx = event.clientX - pointer.x;
      pointer.vy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
    };
    window.addEventListener("mousemove", onMove);

    const rest = (i: number, height: number, time: number) => {
      const n = i / (NODES - 1);
      const idle = reduce ? 0 : Math.sin(time * 0.35 + n * 3.2) * height * 0.012;
      const swell = Math.sin(n * Math.PI) * height * 0.028;
      return height * 0.57 + swell + idle;
    };

    const draw = (time: number) => {
      if (!running) return;
      frame = requestAnimationFrame(draw);
      const width = window.innerWidth;
      const height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ready = false;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (!ready) {
        for (let i = 0; i < NODES; i++) nodes[i].y = rest(i, height, time / 1000);
        ready = true;
      }

      const sway = Math.max(-8, Math.min(8, pointer.vy));
      for (let i = 0; i < NODES; i++) {
        const node = nodes[i];
        const x = (i / (NODES - 1)) * width;
        const target = rest(i, height, time / 1000);
        const dx = (x - pointer.x) / width;
        const near = Math.exp(-(dx * dx) * 8);
        node.vy += sway * 0.012 * near;
        node.vy += (target - node.y) * 0.018;
        const left = nodes[i - 1]?.y ?? node.y;
        const right = nodes[i + 1]?.y ?? node.y;
        node.vy += ((left + right) / 2 - node.y) * 0.03;
        node.vy *= 0.94;
        node.y += node.vy;
      }
      pointer.vx *= 0.85;
      pointer.vy *= 0.85;

      const yAt = (i: number) => nodes[i].y;
      const surfacePath = () => {
        ctx.moveTo(0, yAt(0));
        for (let i = 1; i < NODES; i++) {
          const x = (i / (NODES - 1)) * width;
          const px = ((i - 1) / (NODES - 1)) * width;
          ctx.quadraticCurveTo(px, yAt(i - 1), (px + x) / 2, (yAt(i - 1) + yAt(i)) / 2);
        }
        ctx.lineTo(width, yAt(NODES - 1));
      };

      ctx.beginPath();
      surfacePath();
      ctx.lineTo(width, height + 40);
      ctx.lineTo(0, height + 40);
      ctx.closePath();
      const surface = Math.min(...nodes.map((node) => node.y));
      const body = ctx.createLinearGradient(0, surface, 0, height);
      body.addColorStop(0, "rgba(120, 18, 36, 0.42)");
      body.addColorStop(0.18, "rgba(72, 8, 22, 0.58)");
      body.addColorStop(0.5, "rgba(32, 3, 10, 0.74)");
      body.addColorStop(1, "rgba(6, 0, 2, 0.88)");
      ctx.fillStyle = body;
      ctx.fill();

      ctx.save();
      ctx.clip();
      if (light.complete && light.naturalWidth) {
        const drift = reduce ? 0 : Math.sin(time / 6000) * 30;
        ctx.globalAlpha = 0.28;
        ctx.drawImage(light, -80 + drift, surface - 30, width + 160, height - surface + 80);
        ctx.globalAlpha = 1;
      }
      const depth = ctx.createLinearGradient(0, surface, 0, height);
      depth.addColorStop(0, "rgba(0, 0, 0, 0)");
      depth.addColorStop(0.45, "rgba(8, 0, 2, 0.18)");
      depth.addColorStop(1, "rgba(0, 0, 0, 0.45)");
      ctx.fillStyle = depth;
      ctx.fillRect(0, surface, width, height - surface + 40);
      const along = Math.max(0, Math.min(NODES - 1, (pointer.x / width) * (NODES - 1)));
      const left = Math.floor(along);
      const mix = along - left;
      const surfaceAt = nodes[left].y * (1 - mix) + nodes[Math.min(NODES - 1, left + 1)].y * mix;
      if (pointer.y > surfaceAt) {
        const pulse = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time / 318));
        ctx.globalCompositeOperation = "screen";
        const glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 130);
        glow.addColorStop(0, `rgba(255, 46, 52, ${0.42 * pulse})`);
        glow.addColorStop(0.38, `rgba(176, 16, 32, ${0.2 * pulse})`);
        glow.addColorStop(1, "rgba(120, 0, 12, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 130, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.beginPath();
      surfacePath();
      ctx.strokeStyle = "rgba(255, 220, 214, 0.28)";
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();
    };

    frame = requestAnimationFrame(draw);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return <canvas ref={ref} className="wine-glass" aria-hidden="true" />;
}
