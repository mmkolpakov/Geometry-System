import { useEffect, useRef } from "react";
import type { TomokoMood } from "../../content/tomokoGuide";

export interface TomokoLivePortraitProps {
  speaking?: boolean;
  mood?: TomokoMood;
  size?: "sm" | "lg";
  className?: string;
  ariaLabel?: string;
}

type RGB = readonly [number, number, number];

type Pose = {
  time: number;
  lookX: number;
  lookY: number;
  blink: number;
  speak: number;
  serene: number;
  voice: number;
  rim: Float32Array;
};

type Renderer = {
  draw: (pose: Pose) => void;
  dispose: () => void;
};

const ATLAS_URL = "./images/tomoko-atlas.webp";
const FRAME = 256;
const TAU = Math.PI * 2;

const RIMS: Record<TomokoMood, RGB> = {
  "tea-ceremony": [1.0, 0.72, 0.39],
  warning: [1.0, 0.32, 0.18],
  elegy: [0.46, 0.68, 0.98],
  cosmos: [0.47, 0.86, 1.0],
};

// Pixel-diff calibrated normalized landmarks for public/images/tomoko-atlas.webp
const EYES = [0.472, 0.367, 0.195, 0.092] as const;
const MOUTH = [0.469, 0.545, 0.155, 0.098] as const;
const EXPRESSION = [0.468, 0.445, 0.255, 0.275] as const;

const VERTEX_SHADER = `#version 300 es
precision highp float;
out vec2 vUV;

void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 fragColor;

uniform sampler2D uAtlas;
uniform float uTime;
uniform vec2 uLook;
uniform float uBlink;
uniform float uSpeak;
uniform float uSerene;
uniform float uVoice;
uniform vec3 uRim;
uniform vec4 uEyes;
uniform vec4 uMouth;
uniform vec4 uExpr;

const float TAU = 6.28318530718;

float oval(vec2 p, vec2 center, vec2 radius, float feather) {
  float d = length((p - center) / radius);
  return 1.0 - smoothstep(1.0 - feather, 1.0, d);
}

vec4 frameAt(vec2 uv, vec2 tile) {
  const float inset = 0.5 / 256.0;
  uv = clamp(uv, vec2(inset), vec2(1.0 - inset));
  return texture(uAtlas, (uv + tile) * 0.5);
}

void main() {
  vec2 p = vUV;
  float t = uTime;
  float breath = sin(t * TAU * 0.22);
  float sway = sin(t * TAU * 0.113 + 0.7)
             + 0.32 * sin(t * TAU * 0.271);
  float nod = uVoice * (0.65 * sin(t * TAU * 1.17)
                      + 0.35 * sin(t * TAU * 1.83 + 0.8));

  // Analytic 2.5D depth layers: background, shoulders, skull, face and nose.
  float skull = oval(p, vec2(0.478, 0.395), vec2(0.365, 0.44), 0.35);
  float face = oval(p, vec2(0.472, 0.435), vec2(0.275, 0.33), 0.62);
  float nose = oval(p, vec2(0.466, 0.445), vec2(0.095, 0.125), 0.85);
  float shoulders = oval(p, vec2(0.51, 0.96), vec2(0.62, 0.38), 0.48);
  float chest = shoulders * (1.0 - 0.82 * skull);
  float depth = max(0.43 * shoulders, 0.66 * skull)
              + 0.24 * face + 0.10 * nose;

  // Shared inverse warp keeps every expression atlas frame locked to anatomy.
  vec2 offset = uLook * vec2(0.022, 0.014) * (depth - 0.075);
  offset.x += 0.0034 * sway * skull;
  offset.y += (0.0021 * breath + 0.0040 * nod) * skull;
  offset.y -= 0.0075 * breath * chest;
  offset.x += (p.x - 0.5) * 0.0042 * breath * chest;

  vec2 pivot = p - vec2(0.48, 0.66);
  float roll = skull * (0.006 * sway - 0.010 * uLook.x);
  offset += vec2(-pivot.y, pivot.x) * roll;
  offset.x += (p.x - 0.48) * uLook.x * 0.011 * face;

  vec2 uv = (p - 0.5) * 0.974 + 0.5 - offset;
  float eyes = oval(uv, uEyes.xy, uEyes.zw, 0.42);
  float mouth = oval(uv, uMouth.xy, uMouth.zw, 0.44);
  float expression = oval(uv, uExpr.xy, uExpr.zw, 0.40);

  vec4 color = frameAt(uv, vec2(0.0, 0.0));
  float sereneWeight = uSerene * (1.0 - 0.85 * uSpeak);
  if (sereneWeight > 0.001 && expression > 0.0) {
    color = mix(color, frameAt(uv, vec2(1.0, 1.0)), sereneWeight * expression);
  }
  if (uBlink > 0.001 && eyes > 0.0) {
    color = mix(color, frameAt(uv, vec2(1.0, 0.0)), uBlink * eyes);
  }
  if (uSpeak > 0.001 && mouth > 0.0) {
    color = mix(color, frameAt(uv, vec2(0.0, 1.0)), uSpeak * mouth);
  }

  // Subtle live catchlight shimmer on eyes proportional to gaze shift (masked out during blink)
  float openEyes = 1.0 - uBlink;
  vec2 gShift = uLook * vec2(0.0045, 0.003);
  float glintL = oval(uv, vec2(0.403, 0.363) + gShift, vec2(0.010, 0.009), 0.85);
  float glintR = oval(uv, vec2(0.526, 0.361) + gShift, vec2(0.010, 0.009), 0.85);
  color.rgb += vec3(0.95, 0.94, 0.90) * (glintL + glintR) * 0.11 * openEyes;

  // Grazing-angle mood rim light along head and kimono shoulder silhouette.
  vec2 headN = (uv - vec2(0.48, 0.395)) / vec2(0.355, 0.43);
  vec2 bodyN = (uv - vec2(0.51, 0.96)) / vec2(0.60, 0.36);
  float d = min(length(headN), length(bodyN));
  float nz = sqrt(max(0.0, 1.0 - min(d * d, 1.0)));
  float fresnel = pow(max(0.0, 1.0 - nz), 2.2);
  float silhouette = (1.0 - smoothstep(0.975, 1.055, d))
                   * smoothstep(0.68, 0.97, d);
  float key = 0.48 + 0.52 * smoothstep(0.20, 0.84, uv.x);
  float rim = min(0.65, (0.032 + 0.13 * fresnel) * silhouette * key);
  color.rgb += (1.0 - color.rgb) * uRim * rim;
  fragColor = color;
}`;

function createWebGLRenderer(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
): Renderer | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
  });
  if (!gl || gl.isContextLost()) return null;

  const program = gl.createProgram();
  const texture = gl.createTexture();
  const shaders: WebGLShader[] = [];

  function dispose() {
    for (const shader of shaders) gl?.deleteShader(shader);
    shaders.length = 0;
    gl?.deleteTexture(texture);
    gl?.deleteProgram(program);
  }

  if (!program || !texture) {
    dispose();
    return null;
  }

  try {
    const sources: [number, string][] = [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
    ];
    for (const [type, source] of sources) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Shader allocation failed");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error("Shader compilation failed");
      }
      gl.attachShader(program, shader);
    }

    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error("Portrait program linking failed");
    }
    for (const shader of shaders) {
      gl.detachShader(program, shader);
      gl.deleteShader(shader);
    }
    shaders.length = 0;

    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

    if (gl.getError() !== gl.NO_ERROR) throw new Error("Atlas upload failed");

    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const time = uniform("uTime");
    const look = uniform("uLook");
    const blink = uniform("uBlink");
    const speak = uniform("uSpeak");
    const serene = uniform("uSerene");
    const voice = uniform("uVoice");
    const rim = uniform("uRim");

    gl.uniform1i(uniform("uAtlas"), 0);
    gl.uniform4f(uniform("uEyes"), ...EYES);
    gl.uniform4f(uniform("uMouth"), ...MOUTH);
    gl.uniform4f(uniform("uExpr"), ...EXPRESSION);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    return {
      draw(pose) {
        gl.uniform1f(time, pose.time);
        gl.uniform2f(look, pose.lookX, pose.lookY);
        gl.uniform1f(blink, pose.blink);
        gl.uniform1f(speak, pose.speak);
        gl.uniform1f(serene, pose.serene);
        gl.uniform1f(voice, pose.voice);
        gl.uniform3fv(rim, pose.rim);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose,
    };
  } catch {
    dispose();
    return null;
  }
}

function createCanvasRenderer(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  reduced: boolean,
): Renderer | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const n = canvas.width;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (reduced) {
    return {
      draw() {
        ctx.clearRect(0, 0, n, n);
        ctx.drawImage(image, 0, 0, FRAME, FRAME, 0, 0, n, n);
      },
      dispose() {},
    };
  }

  function layer(
    column: number,
    row: number,
    roi: readonly [number, number, number, number],
  ) {
    const buffer = document.createElement("canvas");
    buffer.width = buffer.height = FRAME;
    const c = buffer.getContext("2d");
    if (!c) return null;
    c.drawImage(image, column * FRAME, row * FRAME, FRAME, FRAME, 0, 0, FRAME, FRAME);
    c.globalCompositeOperation = "destination-in";
    c.translate(roi[0] * FRAME, roi[1] * FRAME);
    c.scale(roi[2] * FRAME, roi[3] * FRAME);
    const mask = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    mask.addColorStop(0, "white");
    mask.addColorStop(0.58, "white");
    mask.addColorStop(0.80, "rgba(255,255,255,0.5)");
    mask.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = mask;
    c.fillRect(-10, -10, 20, 20);
    return buffer;
  }

  const eyes = layer(1, 0, EYES);
  const lips = layer(0, 1, MOUTH);
  const smile = layer(1, 1, EXPRESSION);

  function overlay(buffer: HTMLCanvasElement | null, alpha: number) {
    if (!buffer || alpha < 0.001 || !ctx) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(buffer, 0, 0, n, n);
  }

  return {
    draw(pose) {
      const t = pose.time;
      const breath = Math.sin(t * TAU * 0.22);
      const sway = Math.sin(t * TAU * 0.113 + 0.7);
      const nod = pose.voice * Math.sin(t * TAU * 1.17);
      const dx = n * (0.010 * pose.lookX + 0.003 * sway);
      const dy = n * (0.007 * pose.lookY + 0.003 * breath + 0.003 * nod);

      ctx.clearRect(0, 0, n, n);
      ctx.save();
      ctx.translate(n / 2 + dx, n / 2 + dy);
      ctx.rotate(0.005 * sway - 0.008 * pose.lookX);
      ctx.scale(1.036, 1.036 + 0.004 * breath);
      ctx.translate(-n / 2, -n / 2);
      ctx.globalAlpha = 1;
      ctx.drawImage(image, 0, 0, FRAME, FRAME, 0, 0, n, n);
      overlay(smile, pose.serene);
      overlay(eyes, pose.blink);
      overlay(lips, pose.speak);
      ctx.restore();
    },
    dispose() {
      for (const buffer of [eyes, lips, smile]) {
        if (buffer) buffer.width = buffer.height = 0;
      }
    },
  };
}

function smoothstep(a: number, b: number, x: number): number {
  const f = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return f * f * (3 - 2 * f);
}

function damp(value: number, target: number, rate: number, dt: number): number {
  return value + (target - value) * (1 - Math.exp(-rate * dt));
}

function createBlinkController() {
  const interval = () => 3.2 + Math.random() * 3.2;
  let next = 1.6 + Math.random() * 2.0;
  let duration = 0.16 + Math.random() * 0.055;
  let second = false;

  return (time: number): number => {
    if (time < next) return 0;
    const phase = (time - next) / duration;
    if (phase >= 1) {
      second = !second && Math.random() < 0.14;
      next = time + (second ? 0.095 + Math.random() * 0.10 : interval());
      duration = (second ? 0.135 : 0.165) + Math.random() * 0.055;
      return 0;
    }
    return smoothstep(0, 0.32, phase) * (1 - smoothstep(0.43, 1, phase));
  };
}

export function TomokoLivePortrait({
  speaking = false,
  mood = "tea-ceremony",
  size = "lg",
  className = "",
  ariaLabel = "Tomoko",
}: TomokoLivePortraitProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const live = useRef({ speaking, mood });
  const pixels = size === "sm" ? 40 : 84;

  useEffect(() => {
    live.current = { speaking, mood };
  }, [speaking, mood]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const image = new Image();
    const blinkAt = createBlinkController();
    const phase = Math.random() * TAU;
    const pose: Pose = {
      time: 0,
      lookX: 0,
      lookY: 0,
      blink: 0,
      speak: 0,
      serene: 0,
      voice: 0,
      rim: new Float32Array(RIMS[live.current.mood]),
    };

    let renderer: Renderer | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let disposed = false;
    let loaded = false;
    let visible = typeof IntersectionObserver === "undefined";
    let frameId: number | null = null;
    let previous: number | null = null;
    let targetX = 0;
    let targetY = 0;
    let pointerAt = -Infinity;
    let speechTime = 0;
    let wasSpeaking = false;
    let forceCanvas = false;

    function stop() {
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      previous = null;
    }

    function canAnimate() {
      return (
        !disposed &&
        loaded &&
        visible &&
        !document.hidden &&
        !motion.matches &&
        renderer !== null
      );
    }

    function tick(now: number) {
      frameId = null;
      if (!canAnimate()) return;

      const dt = previous === null ? 1 / 60 : Math.min(0.05, (now - previous) / 1000);
      previous = now;
      pose.time += dt;
      const t = pose.time;
      const current = live.current;

      const idleMs = now - pointerAt;
      if (idleMs > 2600) targetX = targetY = 0;
      const zenIdle = !current.speaking && idleMs > 10_000 ? 1 : 0;
      const wanderScale = zenIdle ? 0.65 : 1.0;
      const wanderX = 0.055 * wanderScale * Math.sin(t * 0.73 + phase);
      const wanderY = 0.030 * wanderScale * Math.sin(t * 0.47 + phase);
      pose.lookX = damp(pose.lookX, targetX * 0.95 + wanderX, 6.5, dt);
      pose.lookY = damp(pose.lookY, targetY * 0.95 + wanderY, 6.0, dt);
      pose.blink = blinkAt(t);

      if (current.speaking && !wasSpeaking) speechTime = 0;
      wasSpeaking = current.speaking;
      if (current.speaking) speechTime += dt;

      pose.voice = damp(pose.voice, current.speaking ? 1 : 0, 10, dt);
      const s = speechTime;
      const syllable = TAU * 3.75 * s + 0.52 * Math.sin(TAU * 0.83 * s);
      const articulation =
        0.48 +
        0.34 * Math.sin(syllable - 1.1) +
        0.16 * Math.sin(syllable * 2 + 0.7) +
        0.10 * Math.sin(TAU * 6.23 * s + 0.3);
      const phrase =
        0.38 +
        0.62 *
          smoothstep(
            -0.95,
            0.1,
            Math.sin(TAU * 0.69 * s + 0.45) + 0.24 * Math.sin(TAU * 1.31 * s),
          );
      const opening = current.speaking
        ? smoothstep(0.04, 0.88, articulation) * phrase
        : 0;
      pose.speak = damp(pose.speak, opening, opening > pose.speak ? 34 : 43, dt);

      const calm = current.mood === "tea-ceremony" || current.mood === "cosmos";
      const smileTarget = calm
        ? (zenIdle ? 0.52 : 0.42) +
          0.14 * Math.sin(t * 0.59 + phase) +
          0.07 * Math.sin(t * 0.97 + 0.4)
        : current.mood === "elegy"
          ? 0.16
          : 0.04;
      pose.serene = damp(pose.serene, smileTarget, 2.2, dt);

      const targetRim = RIMS[current.mood];
      const rimBoost = zenIdle ? 1.14 : 1.0;
      for (let i = 0; i < 3; i++) {
        pose.rim[i] = damp(pose.rim[i], Math.min(1.0, targetRim[i] * rimBoost), 3.5, dt);
      }

      renderer?.draw(pose);
      frameId = requestAnimationFrame(tick);
    }

    function schedule() {
      if (canAnimate() && frameId === null) {
        frameId = requestAnimationFrame(tick);
      } else if (loaded && renderer && motion.matches) {
        renderer.draw(pose);
      }
    }

    function mountCanvas() {
      if (disposed || !loaded || !host) return;
      stop();
      renderer?.dispose();
      renderer = null;
      canvas?.remove();

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextCanvas = document.createElement("canvas");
      nextCanvas.width = Math.max(64, Math.round(pixels * dpr));
      nextCanvas.height = Math.max(64, Math.round(pixels * dpr));
      nextCanvas.style.width = "100%";
      nextCanvas.style.height = "100%";
      nextCanvas.style.display = "block";
      nextCanvas.setAttribute("aria-hidden", "true");
      host.appendChild(nextCanvas);
      canvas = nextCanvas;

      const reduced = motion.matches;
      if (!reduced && !forceCanvas) {
        renderer = createWebGLRenderer(nextCanvas, image);
      }
      if (!renderer) {
        forceCanvas = true;
        renderer = createCanvasRenderer(nextCanvas, image, reduced);
      }
      renderer?.draw(pose);
      schedule();
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      forceCanvas = true;
      mountCanvas();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!host) return;
      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / Math.max(240, window.innerWidth * 0.35)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / Math.max(200, window.innerHeight * 0.35)));
      targetX = dx;
      targetY = dy;
      pointerAt = performance.now();
    };

    const onVisChange = () => {
      if (document.hidden) stop();
      else schedule();
    };

    const onMotionChange = () => {
      mountCanvas();
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        (entries) => {
          visible = Boolean(entries[0]?.isIntersecting);
          if (visible) schedule();
          else stop();
        },
        { threshold: 0.05 },
      );
      io.observe(host);
    }

    image.decoding = "async";
    image.onload = () => {
      if (disposed) return;
      loaded = true;
      mountCanvas();
      canvas?.addEventListener("webglcontextlost", onContextLost);
    };
    image.src = ATLAS_URL;

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisChange);
    motion.addEventListener?.("change", onMotionChange);

    return () => {
      disposed = true;
      stop();
      io?.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisChange);
      motion.removeEventListener?.("change", onMotionChange);
      canvas?.removeEventListener("webglcontextlost", onContextLost);
      renderer?.dispose();
      canvas?.remove();
    };
  }, [pixels]);

  return (
    <span
      ref={hostRef}
      role="img"
      aria-label={ariaLabel}
      data-testid={size === "lg" ? "tomoko-live-portrait" : "tomoko-mini-portrait"}
      style={{ width: pixels, height: pixels }}
      className={`relative inline-block shrink-0 overflow-hidden bg-surface ${className}`}
    />
  );
}
