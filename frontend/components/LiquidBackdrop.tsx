"use client";

import { useEffect, useRef } from "react";

interface RibbonConfig {
  yRatio: number;
  amplitude: number;
  frequency: number;
  speed: number;
  phase: number;
  fillAlpha: number;
  strokeAlpha: number;
}

const RIBBONS: RibbonConfig[] = [
  {
    yRatio: 0.28,
    amplitude: 48,
    frequency: 0.0018,
    speed: 0.22,
    phase: 0.0,
    fillAlpha: 0.045,
    strokeAlpha: 0.14,
  },
  {
    yRatio: 0.48,
    amplitude: 64,
    frequency: 0.0014,
    speed: -0.17,
    phase: 2.1,
    fillAlpha: 0.055,
    strokeAlpha: 0.16,
  },
  {
    yRatio: 0.72,
    amplitude: 52,
    frequency: 0.0021,
    speed: 0.14,
    phase: 4.3,
    fillAlpha: 0.04,
    strokeAlpha: 0.11,
  },
];

/**
 * Minimalist monochrome silk-wave backdrop rendered on 2D canvas.
 * Designed to stay calm and understated while giving Liquid Glass cards subtle motion underneath.
 */
export default function LiquidBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    let rafId = 0;
    const startTime = performance.now();

    const draw = (now: number) => {
      const t = prefersReduced ? 1.5 : (now - startTime) * 0.001;

      // Deep obsidian base
      ctx.fillStyle = "#08090C";
      ctx.fillRect(0, 0, width, height);

      // Soft ambient top glow (slowly breathing)
      const glowShiftX = Math.sin(t * 0.18) * width * 0.08;
      const topGlow = ctx.createRadialGradient(
        width * 0.5 + glowShiftX,
        height * 0.12,
        0,
        width * 0.5 + glowShiftX,
        height * 0.12,
        Math.max(width, height) * 0.75
      );
      topGlow.addColorStop(0, "rgba(212, 220, 232, 0.075)");
      topGlow.addColorStop(0.5, "rgba(148, 163, 184, 0.025)");
      topGlow.addColorStop(1, "rgba(8, 9, 12, 0)");
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, width, height);

      // Minimalist flowing silk ribbons + hairline crest highlights
      const step = Math.max(16, Math.floor(width / 48));

      for (const ribbon of RIBBONS) {
        const baseY = height * ribbon.yRatio;
        const points: Array<{ x: number; y: number }> = [];

        for (let x = -step; x <= width + step; x += step) {
          const wave1 = Math.sin(x * ribbon.frequency + t * ribbon.speed + ribbon.phase);
          const wave2 = Math.cos(x * ribbon.frequency * 0.55 - t * ribbon.speed * 0.7 + ribbon.phase);
          const y = baseY + (wave1 * 0.65 + wave2 * 0.35) * ribbon.amplitude;
          points.push({ x, y });
        }

        // Soft translucent fill below the wave
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x, points[i].y);
        }
        ctx.lineTo(width + step, height);
        ctx.lineTo(-step, height);
        ctx.closePath();

        const fillGrad = ctx.createLinearGradient(0, baseY - ribbon.amplitude, 0, baseY + height * 0.38);
        fillGrad.addColorStop(0, `rgba(226, 232, 240, ${ribbon.fillAlpha})`);
        fillGrad.addColorStop(0.45, `rgba(148, 163, 184, ${ribbon.fillAlpha * 0.35})`);
        fillGrad.addColorStop(1, "rgba(8, 9, 12, 0)");
        ctx.fillStyle = fillGrad;
        ctx.fill();

        // Crisp 1px hairline stroke along the crest
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x, points[i].y);
        }
        const strokeGrad = ctx.createLinearGradient(0, 0, width, 0);
        strokeGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
        strokeGrad.addColorStop(0.3, `rgba(228, 228, 231, ${ribbon.strokeAlpha})`);
        strokeGrad.addColorStop(0.7, `rgba(244, 244, 245, ${ribbon.strokeAlpha * 1.15})`);
        strokeGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      if (!prefersReduced && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    };

    const onVisibility = () => {
      if (!document.hidden && !prefersReduced) {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#08090C] select-none"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
