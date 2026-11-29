"use client";

/**
 * Ambient monochrome Liquid Glass backdrop:
 * - GPU-only drifting silver/ash light fields refracting behind glass surfaces
 * - Ultra-subtle flowing silk iso-contours
 * - Fine film-grain overlay to eliminate gradient banding on dark OLED screens
 */
export default function LiquidBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Top-left drifting cool silver light */}
      <div
        className="liquid-orb-a absolute -left-[15%] -top-[18%] h-[420px] w-[420px] sm:h-[580px] sm:w-[580px] rounded-full will-change-transform"
        style={{
          background:
            "radial-gradient(circle at 45% 45%, rgba(244, 244, 245, 0.085) 0%, rgba(161, 161, 170, 0.035) 42%, transparent 72%)",
        }}
      />

      {/* Right-center drifting caustic pearl sheen */}
      <div
        className="liquid-orb-b absolute -right-[18%] top-[18%] h-[380px] w-[380px] sm:h-[540px] sm:w-[540px] rounded-full will-change-transform"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(228, 228, 231, 0.07) 0%, rgba(113, 113, 122, 0.03) 45%, transparent 72%)",
        }}
      />

      {/* Bottom drifting platinum highlight passing behind BottomNav & cards */}
      <div
        className="liquid-orb-c absolute -bottom-[20%] left-[12%] h-[360px] w-[460px] sm:h-[500px] sm:w-[660px] rounded-full will-change-transform"
        style={{
          background:
            "radial-gradient(ellipse at 50% 50%, rgba(255, 255, 255, 0.07) 0%, rgba(161, 161, 170, 0.03) 46%, transparent 74%)",
        }}
      />

      {/* Subtle flowing silk contour lines */}
      <svg
        className="liquid-wave absolute -left-[8%] top-[12%] h-[78vh] w-[116%] opacity-[0.045] will-change-transform"
        viewBox="0 0 1200 600"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M-60 220 C 240 120, 480 340, 780 210 C 980 125, 1120 200, 1260 150"
          stroke="url(#liquidSilkStroke)"
          strokeWidth="1.2"
        />
        <path
          d="M-60 320 C 260 410, 540 180, 840 310 C 1030 390, 1140 270, 1260 300"
          stroke="url(#liquidSilkStroke)"
          strokeWidth="1"
        />
        <path
          d="M-60 440 C 300 350, 590 500, 900 390 C 1060 335, 1160 410, 1260 385"
          stroke="url(#liquidSilkStroke)"
          strokeWidth="0.9"
        />
        <defs>
          <linearGradient id="liquidSilkStroke" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
            <stop offset="30%" stopColor="#F4F4F5" stopOpacity="0.8" />
            <stop offset="70%" stopColor="#D4D4D8" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>

      {/* Velvety micro-grain texture overlay */}
      <div
        className="absolute inset-0 opacity-[0.03] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
