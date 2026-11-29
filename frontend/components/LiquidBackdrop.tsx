"use client";

import { useEffect, useRef } from "react";

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

/**
 * Domain-warped FBM liquid chrome / obsidian mercury fragment shader.
 * Computes surface normals via finite differences to produce crisp specular
 * ridges and soft Fresnel reflections beneath the frosted Liquid Glass UI.
 */
const FRAGMENT_SHADER = `
  precision highp float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec2 u_pointer;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);

    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = rot * p * 2.02 + vec2(13.7, 7.3);
      a *= 0.5;
    }
    return v;
  }

  float liquidHeight(vec2 uv, float t) {
    vec2 warp1 = vec2(
      fbm(uv * 1.35 + vec2(t * 0.14, -t * 0.11)),
      fbm(uv * 1.35 + vec2(-t * 0.12, t * 0.16) + vec2(5.2, 1.3))
    );

    vec2 warp2 = vec2(
      fbm(uv * 1.85 + 2.2 * warp1 + vec2(t * 0.09, t * 0.07) + vec2(1.7, 9.2)),
      fbm(uv * 1.85 + 2.2 * warp1 + vec2(-t * 0.08, t * 0.11) + vec2(8.3, 2.8))
    );

    float h = fbm(uv * 1.55 + 2.35 * warp2 - vec2(t * 0.06, -t * 0.05));
    float ripple = sin(uv.x * 3.1 - t * 0.55 + warp1.y * 4.2) *
                   cos(uv.y * 2.7 + t * 0.42 + warp2.x * 3.8);
    return h * 0.82 + ripple * 0.18;
  }

  void main() {
    vec2 aspect = vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);
    vec2 uv = (gl_FragCoord.xy / u_resolution.xy - 0.5) * aspect * 1.45;

    // Gentle pointer parallax
    uv += (u_pointer - 0.5) * 0.16 * aspect;

    float t = u_time * 0.65;
    float eps = 0.008;

    float h = liquidHeight(uv, t);
    float hx = liquidHeight(uv + vec2(eps, 0.0), t);
    float hy = liquidHeight(uv + vec2(0.0, eps), t);

    vec3 normal = normalize(vec3((h - hx) / eps, (h - hy) / eps, 1.35));
    vec3 viewDir = normalize(vec3(0.0, 0.0, 1.0));

    // Dual studio key + rim lights for metallic chrome contrast
    vec3 light1 = normalize(vec3(0.55, 0.72, 0.68));
    vec3 light2 = normalize(vec3(-0.75, -0.45, 0.55));

    float diff1 = max(dot(normal, light1), 0.0);
    float diff2 = max(dot(normal, light2), 0.0);

    vec3 half1 = normalize(light1 + viewDir);
    vec3 half2 = normalize(light2 + viewDir);
    float spec1 = pow(max(dot(normal, half1), 0.0), 26.0);
    float spec2 = pow(max(dot(normal, half2), 0.0), 16.0);

    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.6);

    // Monochrome obsidian + cool steel + silver highlights
    vec3 obsidian = vec3(0.028, 0.032, 0.044);
    vec3 graphite = vec3(0.095, 0.112, 0.145);
    vec3 steel = vec3(0.24, 0.275, 0.34);
    vec3 silver = vec3(0.84, 0.87, 0.92);

    float ridge = smoothstep(0.22, 0.82, h);
    vec3 col = mix(obsidian, graphite, ridge);
    col = mix(col, steel, diff1 * 0.65 + diff2 * 0.32);

    // Specular chrome reflections on wave crests
    col += silver * spec1 * 0.72;
    col += vec3(0.62, 0.68, 0.78) * spec2 * 0.35;
    col += vec3(0.45, 0.50, 0.58) * fresnel * 0.38;

    // Subtle film-like vignette to frame the UI
    vec2 screenUv = gl_FragCoord.xy / u_resolution.xy;
    float dist = length(screenUv - 0.5);
    float vignette = smoothstep(0.95, 0.22, dist);
    col *= mix(0.48, 1.0, vignette);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Full-screen WebGL liquid chrome / obsidian mercury backdrop with 2D canvas fallback.
 */
export default function LiquidBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const pointer = { x: 0.5, y: 0.5, targetX: 0.5, targetY: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      if (window.innerWidth > 0 && window.innerHeight > 0) {
        pointer.targetX = e.clientX / window.innerWidth;
        pointer.targetY = 1.0 - e.clientY / window.innerHeight;
      }
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);

      if (vs && fs) {
        const program = gl.createProgram();
        if (program) {
          gl.attachShader(program, vs);
          gl.attachShader(program, fs);
          gl.linkProgram(program);

          if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
            gl.useProgram(program);

            const buffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(
              gl.ARRAY_BUFFER,
              new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
              gl.STATIC_DRAW
            );

            const posLoc = gl.getAttribLocation(program, "a_position");
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            const resLoc = gl.getUniformLocation(program, "u_resolution");
            const timeLoc = gl.getUniformLocation(program, "u_time");
            const ptrLoc = gl.getUniformLocation(program, "u_pointer");

            const resize = () => {
              const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
              const w = Math.max(1, Math.floor(window.innerWidth * dpr));
              const h = Math.max(1, Math.floor(window.innerHeight * dpr));
              if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
              }
              gl.viewport(0, 0, w, h);
            };
            resize();
            window.addEventListener("resize", resize);

            let rafId = 0;
            const startTime = performance.now();

            const render = (now: number) => {
              pointer.x += (pointer.targetX - pointer.x) * 0.05;
              pointer.y += (pointer.targetY - pointer.y) * 0.05;

              const elapsed = prefersReduced ? 4.2 : (now - startTime) * 0.001 + 4.2;
              gl.uniform2f(resLoc, canvas.width, canvas.height);
              gl.uniform1f(timeLoc, elapsed);
              gl.uniform2f(ptrLoc, pointer.x, pointer.y);
              gl.drawArrays(gl.TRIANGLES, 0, 6);

              if (!prefersReduced && !document.hidden) {
                rafId = requestAnimationFrame(render);
              }
            };

            const onVisibility = () => {
              if (!document.hidden && !prefersReduced) {
                cancelAnimationFrame(rafId);
                rafId = requestAnimationFrame(render);
              }
            };
            document.addEventListener("visibilitychange", onVisibility);

            rafId = requestAnimationFrame(render);

            return () => {
              cancelAnimationFrame(rafId);
              window.removeEventListener("resize", resize);
              window.removeEventListener("pointermove", onPointerMove);
              document.removeEventListener("visibilitychange", onVisibility);
              gl.deleteBuffer(buffer);
              gl.deleteProgram(program);
              gl.deleteShader(vs);
              gl.deleteShader(fs);
            };
          }
          gl.deleteProgram(program);
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    }

    // Graceful 2D canvas fallback if WebGL is unavailable
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      window.removeEventListener("pointermove", onPointerMove);
      return;
    }

    const resize2d = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize2d();
    window.addEventListener("resize", resize2d);

    let raf2d = 0;
    const draw2d = (now: number) => {
      const t = prefersReduced ? 0 : now * 0.0004;
      const { width: w, height: h } = canvas;
      ctx.fillStyle = "#07080B";
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 4; i++) {
        const yBase = h * (0.22 + i * 0.18);
        ctx.beginPath();
        ctx.moveTo(0, yBase);
        for (let x = 0; x <= w; x += 24) {
          const y =
            yBase +
            Math.sin(x * 0.004 + t + i * 1.4) * 55 +
            Math.cos(x * 0.002 - t * 0.8 + i) * 35;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, yBase - 80, 0, h);
        grad.addColorStop(0, `rgba(210, 220, 235, ${0.12 - i * 0.015})`);
        grad.addColorStop(0.3, "rgba(38, 44, 58, 0.25)");
        grad.addColorStop(1, "rgba(7, 8, 11, 0.85)");
        ctx.fillStyle = grad;
        ctx.fill();
      }

      if (!prefersReduced) {
        raf2d = requestAnimationFrame(draw2d);
      }
    };
    raf2d = requestAnimationFrame(draw2d);

    return () => {
      cancelAnimationFrame(raf2d);
      window.removeEventListener("resize", resize2d);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#07080B] select-none"
    >
      <canvas ref={canvasRef} className="h-full w-full block" />
      {/* Subtle contrast veil so frosted Liquid Glass text stays crisp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(7, 8, 11, 0.08) 0%, rgba(7, 8, 11, 0.28) 60%, rgba(5, 6, 9, 0.52) 100%)",
        }}
      />
    </div>
  );
}
