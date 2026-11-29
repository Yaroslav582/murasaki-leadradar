"use client";

import { useEffect, useRef } from "react";

interface BokehParticle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
}

/**
 * Noticeable, fluid Liquid Mercury / Silk Wave backdrop rendered on a low-res
 * upscaled canvas so the frosted glass UI panels visibly refract moving highlights
 * at silky 60fps with minimal CPU/battery usage.
 */
export default function LiquidBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let rafId = 0;
    let width = 480;
    let height = 800;

    const resize = () => {
      // Keep internal buffer compact (~0.45x CSS pixels) — smooth blur & zero lag
      const w = Math.max(320, Math.min(760, Math.floor(window.innerWidth * 0.55)));
      const h = Math.max(420, Math.min(900, Math.floor(window.innerHeight * 0.55)));
      width = w;
      height = h;
      canvas.width = w;
      canvas.height = h;
    };

    resize();
    window.addEventListener("resize", resize);

    const particles: BokehParticle[] = Array.from({ length: 22 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 8 + (i % 5) * 9,
      vx: ((i % 2 === 0 ? 1 : -1) * (0.00012 + (i % 4) * 0.00004)),
      vy: -(0.00015 + (i % 3) * 0.00006),
      alpha: 0.08 + (i % 4) * 0.055,
      phase: i * 0.7,
    }));

    const drawRibbon = (
      t: number,
      baseYRatio: number,
      amp: number,
      freq: number,
      speed: number,
      thickness: number,
      topColor: string,
      midColor: string,
      crestColor: string,
    ) => {
      const baseY = height * baseYRatio;
      const steps = 28;

      ctx.beginPath();
      const topPts: Array<[number, number]> = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * width;
        const wave1 = Math.sin(u * Math.PI * freq + t * speed) * amp;
        const wave2 = Math.cos(u * Math.PI * (freq * 1.7) - t * speed * 0.65) * (amp * 0.45);
        const tilt = (u - 0.5) * height * 0.16;
        const y = baseY + wave1 + wave2 - tilt;
        topPts.push([x, y]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      for (let i = steps; i >= 0; i--) {
        const [x, y] = topPts[i];
        const u = i / steps;
        const swell = Math.sin(u * Math.PI * 2 + t * speed * 1.2) * (thickness * 0.28);
        ctx.lineTo(x, y + thickness + swell);
      }
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, baseY - amp - 20, 0, baseY + amp + thickness + 40);
      grad.addColorStop(0, topColor);
      grad.addColorStop(0.35, midColor);
      grad.addColorStop(1, "rgba(10, 12, 16, 0)");
      ctx.fillStyle = grad;
      ctx.fill();

      // Specular silk crest highlight along top edge of wave
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const [x, y] = topPts[i];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = crestColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };

    const drawGlowSpot = (cx: number, cy: number, radius: number, inner: string, mid: string) => {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      g.addColorStop(0, inner);
      g.addColorStop(0.45, mid);
      g.addColorStop(1, "rgba(7, 8, 11, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    };

    const start = performance.now();

    const render = (now: number) => {
      const t = (now - start) * 0.001;

      // Deep obsidian base
      ctx.fillStyle = "#07080B";
      ctx.fillRect(0, 0, width, height);

      // Luminous drifting liquid light blooms (silver, cool steel-ice, warm pearl)
      ctx.globalCompositeOperation = "screen";

      drawGlowSpot(
        width * (0.25 + Math.sin(t * 0.28) * 0.22),
        height * (0.22 + Math.cos(t * 0.22) * 0.14),
        Math.max(width, height) * 0.55,
        "rgba(226, 234, 248, 0.22)",
        "rgba(148, 168, 200, 0.09)"
      );

      drawGlowSpot(
        width * (0.78 + Math.cos(t * 0.24) * 0.18),
        height * (0.48 + Math.sin(t * 0.31) * 0.2),
        Math.max(width, height) * 0.52,
        "rgba(244, 244, 246, 0.20)",
        "rgba(161, 168, 184, 0.08)"
      );

      drawGlowSpot(
        width * (0.42 + Math.sin(t * 0.19 + 1.8) * 0.26),
        height * (0.82 + Math.cos(t * 0.27) * 0.12),
        Math.max(width, height) * 0.48,
        "rgba(218, 228, 242, 0.24)",
        "rgba(130, 148, 178, 0.09)"
      );

      // Flowing liquid mercury / silk ribbons with bright specular crests
      drawRibbon(
        t,
        0.24,
        height * 0.075,
        1.5,
        0.52,
        height * 0.24,
        "rgba(235, 242, 255, 0.22)",
        "rgba(165, 180, 205, 0.10)",
        "rgba(255, 255, 255, 0.36)"
      );

      drawRibbon(
        t + 2.4,
        0.48,
        height * 0.09,
        1.25,
        -0.42,
        height * 0.26,
        "rgba(245, 246, 250, 0.20)",
        "rgba(180, 188, 205, 0.09)",
        "rgba(255, 255, 255, 0.32)"
      );

      drawRibbon(
        t + 4.8,
        0.74,
        height * 0.08,
        1.7,
        0.46,
        height * 0.28,
        "rgba(220, 232, 248, 0.22)",
        "rgba(140, 160, 190, 0.09)",
        "rgba(245, 248, 255, 0.34)"
      );

      // Floating luminous bokeh prisms
      for (const p of particles) {
        if (!prefersReduced) {
          p.x = (p.x + p.vx + 1) % 1;
          p.y = (p.y + p.vy + 1) % 1;
        }
        const px = p.x * width;
        const py = p.y * height;
        const pulse = 0.72 + 0.28 * Math.sin(t * 0.9 + p.phase);
        const a = p.alpha * pulse;
        const g = ctx.createRadialGradient(px, py, 0, px, py, p.r);
        g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
        g.addColorStop(0.55, `rgba(220, 232, 248, ${a * 0.45})`);
        g.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = "source-over";

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        className="h-full w-full object-cover"
      />
      {/* Soft top/bottom vignette to preserve text crispness while keeping center rich */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, transparent 35%, rgba(5, 6, 9, 0.42) 100%)",
        }}
      />
    </div>
  );
}
