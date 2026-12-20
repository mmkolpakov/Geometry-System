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

in vec2 aPos;

uniform float uTime;
uniform vec2 uLook;
uniform float uVoice;

out vec2 vUV;
out vec2 vScreenUV;
out float vFgMask;
out float vFaceMask;

const float TAU = 6.28318530718;

float oval(vec2 p, vec2 center, vec2 radius, float feather) {
  float d = length((p - center) / max(radius, vec2(0.0001)));
  return 1.0 - smoothstep(1.0 - feather, 1.0, d);
}

void main() {
  vec2 uv = aPos;
  float t = uTime;
  float breath = sin(t * TAU * 0.22);
  float sway = sin(t * TAU * 0.113 + 0.7) + 0.30 * sin(t * TAU * 0.271);
  float nod = uVoice * (0.65 * sin(t * TAU * 1.17) + 0.35 * sin(t * TAU * 1.83 + 0.8));

  // Strict anatomical foreground silhouette: background (shoji walls/lattice) stays 100% rock-solid static!
  float skull = oval(uv, vec2(0.505, 0.362), vec2(0.205, 0.255), 0.30);
  float neck = oval(uv, vec2(0.520, 0.605), vec2(0.105, 0.120), 0.35);
  float face = oval(uv, vec2(0.495, 0.415), vec2(0.165, 0.215), 0.36);
  float nose = oval(uv, vec2(0.488, 0.435), vec2(0.068, 0.105), 0.72);
  float shoulders = oval(uv, vec2(0.515, 0.905), vec2(0.435, 0.265), 0.30);
  float fgMask = clamp(max(max(skull, neck), shoulders), 0.0, 1.0);
  float headRig = smoothstep(0.22, 0.68, skull);
  float chest = shoulders * (1.0 - 0.85 * skull);

  // True 3D depth relief strictly inside foreground Tomoko (z == 0 everywhere on background)
  float z = fgMask * (0.24 * shoulders + 0.38 * skull + 0.24 * face + 0.14 * nose);

  // Real 3D head yaw / pitch / roll around neck pivot (zero background warp!)
  vec3 pivot = vec3(0.48, 0.62, 0.22);
  vec3 q = vec3(uv, z) - pivot;

  float yaw = headRig * clamp(uLook.x * 0.14 + 0.018 * sway, -0.18, 0.18);
  float pitch = headRig * clamp(uLook.y * 0.09 + 0.014 * nod + 0.008 * breath, -0.12, 0.12);
  float roll = headRig * clamp(0.014 * sway - 0.018 * uLook.x, -0.05, 0.05);

  float cy = cos(yaw), sy = sin(yaw);
  q = vec3(cy * q.x + sy * q.z, q.y, -sy * q.x + cy * q.z);
  float cp = cos(pitch), sp = sin(pitch);
  q = vec3(q.x, cp * q.y - sp * q.z, sp * q.y + cp * q.z);
  float cr = cos(roll), sr = sin(roll);
  q = vec3(cr * q.x - sr * q.y, sr * q.x + cr * q.y, q.z);

  vec3 pos3 = q + pivot;
  pos3.y -= 0.007 * breath * chest;
  pos3.x += (uv.x - 0.50) * 0.0045 * breath * chest;

  // Perspective foreshortening applied strictly proportional to fgMask so background edges stay locked at [0, 1]
  float persp = 1.0 / (2.40 - pos3.z * 0.45);
  float perspRef = 1.0 / 2.40;
  vec2 projFg = (pos3.xy - vec2(0.5)) * (persp / perspRef) + vec2(0.5);
  vec2 screenUV = mix(uv, projFg, smoothstep(0.05, 0.35, fgMask));

  vUV = uv;
  vScreenUV = screenUV;
  vFgMask = fgMask;
  vFaceMask = face;
  gl_Position = vec4(screenUV.x * 2.0 - 1.0, 1.0 - screenUV.y * 2.0, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUV;
in vec2 vScreenUV;
in float vFgMask;
in float vFaceMask;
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
  float d = length((p - center) / max(radius, vec2(0.0001)));
  return 1.0 - smoothstep(1.0 - feather, 1.0, d);
}

float gauss(vec2 p, vec2 center, vec2 radius) {
  vec2 q = (p - center) / max(radius, vec2(0.0001));
  return exp(-dot(q, q) * 1.9);
}

vec4 frameAt(vec2 uv, vec2 tile) {
  const float inset = 0.5 / 256.0;
  uv = clamp(uv, vec2(inset), vec2(1.0 - inset));
  return texture(uAtlas, (uv + tile) * 0.5);
}

void main() {
  vec2 uv = vUV;
  float t = uTime;

  // 1. Rock-solid static shoji background sampled at unwarped screen coordinates
  vec4 bgStatic = frameAt(vScreenUV, vec2(0.0, 0.0));

  // 2. Real-time facial rig warps (eyelids, eyebrows, syllabic lip/jaw articulation)
  float eyes = oval(uv, uEyes.xy, uEyes.zw, 0.42);
  float mouth = oval(uv, uMouth.xy, uMouth.zw, 0.44);
  float expression = oval(uv, uExpr.xy, uExpr.zw, 0.40);

  vec2 lidUV = uv;
  float upperLid = smoothstep(0.40, 0.34, uv.y) * smoothstep(0.31, 0.37, uv.y) * eyes;
  lidUV.y -= 0.0055 * uBlink * upperLid;

  vec2 speakUV = uv;
  float jawStretch = 1.0 + 0.045 * uSpeak;
  speakUV.y = uMouth.y + (uv.y - uMouth.y) / jawStretch;
  // Subtle eyebrow micro-lift on vocal emphasis
  float browMask = oval(uv, vec2(0.468, 0.326), vec2(0.165, 0.032), 0.55);
  vec2 baseUV = uv;
  baseUV.y += 0.0038 * uVoice * browMask;

  vec4 fg = frameAt(baseUV, vec2(0.0, 0.0));
  float sereneWeight = uSerene * (1.0 - 0.85 * uSpeak);
  if (sereneWeight > 0.001 && expression > 0.0) {
    fg = mix(fg, frameAt(baseUV, vec2(1.0, 1.0)), sereneWeight * expression);
  }

  // 3. Independent live eyeball/iris gaze tracking + involuntary micro-saccades
  float openEyes = 1.0 - smoothstep(0.25, 0.85, uBlink);
  if (openEyes > 0.02) {
    vec2 saccade = vec2(
      0.0024 * sin(t * 5.7) + 0.0011 * sin(t * 11.9 + 1.4),
      0.0014 * cos(t * 4.3 + 0.5)
    );
    vec2 gaze = clamp(uLook * vec2(0.0075, 0.0045) + saccade, vec2(-0.009, -0.0055), vec2(0.009, 0.0055));
    vec2 lCenter = vec2(0.403, 0.363);
    vec2 rCenter = vec2(0.526, 0.361);
    float lIris = oval(uv, lCenter, vec2(0.023, 0.019), 0.38);
    float rIris = oval(uv, rCenter, vec2(0.023, 0.019), 0.38);
    if (lIris > 0.005) {
      fg = mix(fg, frameAt(uv - gaze * lIris, vec2(0.0, 0.0)), lIris * openEyes * 0.88);
    }
    if (rIris > 0.005) {
      fg = mix(fg, frameAt(uv - gaze * rIris, vec2(0.0, 0.0)), rIris * openEyes * 0.88);
    }
    // Live moving cornea catchlights
    float glintL = gauss(uv, lCenter + gaze * 0.65 + vec2(-0.004, -0.003), vec2(0.0065, 0.0055));
    float glintR = gauss(uv, rCenter + gaze * 0.65 + vec2(-0.004, -0.003), vec2(0.0065, 0.0055));
    fg.rgb += vec3(0.96, 0.95, 0.92) * (glintL + glintR) * 0.16 * openEyes;
  }

  if (uBlink > 0.001 && eyes > 0.0) {
    fg = mix(fg, frameAt(lidUV, vec2(1.0, 0.0)), uBlink * eyes);
  }
  if (uSpeak > 0.001 && mouth > 0.0) {
    fg = mix(fg, frameAt(speakUV, vec2(0.0, 1.0)), uSpeak * mouth);
  }

  // Composite animated foreground cleanly over rock-solid static background (zero oval halo seam)
  float fgBlend = smoothstep(0.14, 0.52, vFgMask);
  vec4 color = mix(bgStatic, fg, fgBlend);

  // Subtle living warm tea-house dust motes drifting across the static shoji background
  float bgOnly = 1.0 - fgBlend;
  vec2 m0 = vec2(0.14 + 0.02 * sin(t * 0.7), fract(0.90 - t * 0.022));
  vec2 m1 = vec2(0.86 + 0.018 * cos(t * 0.6 + 1.3), fract(0.75 - t * 0.017));
  float dust = max(gauss(vScreenUV, m0, vec2(0.009)), gauss(vScreenUV, m1, vec2(0.007))) * bgOnly;
  color.rgb += vec3(1.0, 0.84, 0.56) * dust * 0.14;

  // Soft mood key tint strictly on Tomoko's own figure (never draws a glowing oval in empty background air)
  float keySide = smoothstep(0.26, 0.78, uv.x) * fgBlend;
  color.rgb += (1.0 - color.rgb) * uRim * (0.022 * keySide);
  fragColor = color;
}`;

function buildGridGeometry(gl: WebGL2RenderingContext, segs = 40) {
  const verts = new Float32Array((segs + 1) * (segs + 1) * 2);
  let vo = 0;
  for (let y = 0; y <= segs; y++) {
    const v = y / segs;
    for (let x = 0; x <= segs; x++) {
      verts[vo++] = x / segs;
      verts[vo++] = v;
    }
  }
  const indices = new Uint16Array(segs * segs * 6);
  let io = 0;
  const row = segs + 1;
  for (let y = 0; y < segs; y++) {
    for (let x = 0; x < segs; x++) {
      const a = y * row + x;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices[io++] = a;
      indices[io++] = c;
      indices[io++] = b;
      indices[io++] = b;
      indices[io++] = c;
      indices[io++] = d;
    }
  }
  const vbo = gl.createBuffer();
  const ibo = gl.createBuffer();
  if (!vbo || !ibo) {
    if (vbo) gl.deleteBuffer(vbo);
    if (ibo) gl.deleteBuffer(ibo);
    throw new Error("Grid buffer allocation failed");
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return { vbo, ibo, indexCount: indices.length };
}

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
  let vbo: WebGLBuffer | null = null;
  let ibo: WebGLBuffer | null = null;
  let vao: WebGLVertexArrayObject | null = null;

  function dispose() {
    for (const shader of shaders) gl?.deleteShader(shader);
    shaders.length = 0;
    if (vao) gl?.deleteVertexArray(vao);
    if (vbo) gl?.deleteBuffer(vbo);
    if (ibo) gl?.deleteBuffer(ibo);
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

    const grid = buildGridGeometry(gl, 40);
    vbo = grid.vbo;
    ibo = grid.ibo;
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    const posLoc = gl.getAttribLocation(program, "aPos");
    if (posLoc >= 0) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    }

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
        gl.bindVertexArray(vao);
        gl.drawElements(gl.TRIANGLES, grid.indexCount, gl.UNSIGNED_SHORT, 0);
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
      // Static background + pure facial expression overlays (background stays 100% still in 2D fallback)
      ctx.clearRect(0, 0, n, n);
      ctx.globalAlpha = 1;
      ctx.drawImage(image, 0, 0, FRAME, FRAME, 0, 0, n, n);
      overlay(smile, pose.serene * (1 - 0.85 * pose.speak));
      overlay(eyes, pose.blink);
      overlay(lips, pose.speak);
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
