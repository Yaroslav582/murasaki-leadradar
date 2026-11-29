import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#09090B",
        surface: "#111215",
        elevated: "#181A1F",
        brand: {
          300: "#E4E4E7",
          400: "#D4D4D8",
          500: "#F4F4F5",
          600: "#FFFFFF",
          700: "#A1A1AA",
        },
        ink: {
          primary: "#F4F4F5",
          secondary: "#A1A1AA",
          muted: "#71717A",
          950: "#09090B",
          900: "#111215",
          800: "#181A1F",
          700: "#24262D",
        },
        status: {
          active: "#10B981",
          warning: "#D97706",
          error: "#EF4444",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        glow: "0 1px 0 0 rgba(255, 255, 255, 0.06)",
        surface: "inset 0 1px 0 0 rgba(255, 255, 255, 0.04)",
        card: "0 8px 24px -8px rgba(0, 0, 0, 0.55)",
      },
      keyframes: {
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        slideUp: {
          from: { opacity: "0", transform: "translateY(16px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        slideLeft: {
          from: { opacity: "0", transform: "translateX(32px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        fadeIn: "fadeIn .25s ease-out",
        slideUp: "slideUp .35s ease-out",
        slideLeft: "slideLeft .3s ease-out",
        shimmer: "shimmer 1.6s infinite",
      },
    },
  },
  plugins: [],
};

export default config;
