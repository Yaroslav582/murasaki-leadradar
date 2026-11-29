"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Full-screen Veo ambient video backdrop positioned beneath the Liquid Glass UI.
 * Handles iOS/Telegram Mini App muted autoplay quirks cleanly with a graceful fallback.
 */
export default function LiquidBackdrop() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;

    if (prefersReduced) {
      video.pause();
      return;
    }

    const tryPlay = () => {
      video.muted = true;
      const p = video.play();
      if (p && typeof p.catch === "function") {
        p.catch(() => {});
      }
    };

    tryPlay();

    // Fallback for iOS Low Power Mode / strict WebView: resume on first interaction
    const onFirstTouch = () => {
      if (video.paused) tryPlay();
    };
    window.addEventListener("touchstart", onFirstTouch, { once: true, passive: true });
    window.addEventListener("pointerdown", onFirstTouch, { once: true, passive: true });

    return () => {
      window.removeEventListener("touchstart", onFirstTouch);
      window.removeEventListener("pointerdown", onFirstTouch);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#07080B] select-none"
    >
      <video
        ref={videoRef}
        src="/liquid-bg.mp4"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        onCanPlay={() => setReady(true)}
        onPlaying={() => setReady(true)}
        className={`h-full w-full object-cover transition-opacity duration-700 ${
          ready ? "opacity-85" : "opacity-0"
        }`}
      />

      {/* Subtle contrast veil + vignette so frosted Liquid Glass text stays legible */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(7, 8, 11, 0.14) 0%, rgba(7, 8, 11, 0.34) 55%, rgba(5, 6, 9, 0.62) 100%)",
        }}
      />
    </div>
  );
}
