/**
 * Strict 6-Step Progressive WebGPU Capability Gate (v34.0.0).
 *
 * Canonical rendering remains Three.js WebGL2 (100% deterministic across Safari, Firefox,
 * mobile, WebXR, and SwiftShader CI). WebGPU compute acceleration is enabled ONLY when all
 * 6 hardware, limit, and WGSL compilation gates pass; any failure or `device.lost` event
 * falls back cleanly to WebGL2/CPU with explicit diagnostic telemetry.
 */

export type GpuBackendPreference = "webgl2" | "auto" | "webgpu";

export const GPU_BACKEND_PREFS = ["webgl2", "auto", "webgpu"] as const;

export type WebGpuGateStatus = "idle" | "probing" | "ready" | "fallback";

export interface WebGpuGateSnapshot {
  status: WebGpuGateStatus;
  preference: GpuBackendPreference;
  computeReady: boolean;
  reason: string;
  adapterInfo: string | null;
  workgroupSize: number;
  maxStorageBufferMb: number;
  failedStep: number | null;
}

/** Minimal structural WebGPU types (avoids external @webgpu/types dependency). */
export interface WebGpuAdapterInfoLike {
  vendor?: string;
  architecture?: string;
  device?: string;
  description?: string;
}

export interface WebGpuLimitsLike {
  maxComputeWorkgroupStorageSize?: number;
  maxStorageBufferBindingSize?: number;
  maxComputeInvocationsPerWorkgroup?: number;
  maxComputeWorkgroupSizeX?: number;
}

export interface WebGpuCompilationMessageLike {
  type?: "error" | "warning" | "info";
  message?: string;
}

export interface WebGpuShaderModuleLike {
  getCompilationInfo?: () => Promise<{ messages?: readonly WebGpuCompilationMessageLike[] }>;
}

export interface WebGpuBufferLike {
  destroy(): void;
  mapAsync?(mode: number): Promise<void>;
  getMappedRange?(): ArrayBuffer;
  unmap?(): void;
}

export interface WebGpuDeviceLike {
  readonly limits?: WebGpuLimitsLike;
  readonly lost?: Promise<{ reason?: string; message?: string }>;
  createShaderModule(desc: { code: string }): WebGpuShaderModuleLike;
  createBuffer?(desc: { size: number; usage: number; mappedAtCreation?: boolean }): WebGpuBufferLike;
  createComputePipeline?(desc: unknown): unknown;
  createBindGroup?(desc: unknown): unknown;
  createCommandEncoder?(): {
    beginComputePass(): {
      setPipeline(p: unknown): void;
      setBindGroup(idx: number, bg: unknown): void;
      dispatchWorkgroups(x: number, y?: number, z?: number): void;
      end(): void;
    };
    copyBufferToBuffer(src: WebGpuBufferLike, srcOff: number, dst: WebGpuBufferLike, dstOff: number, size: number): void;
    finish(): unknown;
  };
  queue?: {
    writeBuffer(buf: WebGpuBufferLike, offset: number, data: ArrayBufferView | ArrayBuffer): void;
    submit(cmds: unknown[]): void;
  };
  destroy(): void;
}

export interface WebGpuAdapterLike {
  readonly isFallbackAdapter?: boolean;
  readonly info?: WebGpuAdapterInfoLike;
  readonly limits?: WebGpuLimitsLike;
  requestAdapterInfo?: () => Promise<WebGpuAdapterInfoLike>;
  requestDevice(desc?: unknown): Promise<WebGpuDeviceLike | null>;
}

export interface NavigatorGpuLike {
  requestAdapter(opts?: { powerPreference?: "high-performance" | "low-power" }): Promise<WebGpuAdapterLike | null>;
}

export interface WebGpuProbeOptions {
  preference: GpuBackendPreference;
  testMode: boolean;
  isSoftwareRenderer: boolean;
  gpu?: NavigatorGpuLike | null;
  onDeviceLost?: (reason: string) => void;
}

export interface WebGpuProbeResult {
  snapshot: WebGpuGateSnapshot;
  device: WebGpuDeviceLike | null;
}

const SOFTWARE_ADAPTER_RE = /swiftshader|llvmpipe|softpipe|warp|microsoft basic render|cpu/i;

const MIN_WORKGROUP_STORAGE_BYTES = 16 * 1024;
const MIN_STORAGE_BINDING_BYTES = 16 * 1024 * 1024;
const MIN_INVOCATIONS_PER_WORKGROUP = 256;

const WGSL_SMOKE_SHADER = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> outBuf: array<vec4<f32>>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx < arrayLength(&outBuf)) {
    outBuf[idx] = vec4<f32>(f32(idx), 0.0, 0.0, 1.0);
  }
}
`;

export function createInitialWebGpuSnapshot(
  preference: GpuBackendPreference,
): WebGpuGateSnapshot {
  return {
    status: preference === "webgl2" ? "fallback" : "idle",
    preference,
    computeReady: false,
    reason: preference === "webgl2" ? "explicit-webgl2" : "not-probed",
    adapterInfo: null,
    workgroupSize: 64,
    maxStorageBufferMb: 0,
    failedStep: null,
  };
}

function formatAdapterInfo(info: WebGpuAdapterInfoLike | undefined | null): string | null {
  if (!info) return null;
  const parts = [info.vendor, info.architecture, info.device, info.description]
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : null;
}

/**
 * Execute the 6-step progressive WebGPU capability gate:
 *  Step 1: Policy & API presence (`navigator.gpu`, non-testMode, non-explicit-webgl2).
 *  Step 2: Software WebGL guard (strictly rejects headless SwiftShader / LLVMpipe).
 *  Step 3: High-performance adapter acquisition.
 *  Step 4: Non-fallback hardware adapter verification.
 *  Step 5: Compute workgroup & storage buffer limits check.
 *  Step 6: `GPUDevice` acquisition + WGSL compute shader compilation smoke test + `device.lost` hook.
 */
export async function probeWebGpuCapability(
  opts: WebGpuProbeOptions,
): Promise<WebGpuProbeResult> {
  const fail = (step: number, reason: string, adapterInfo: string | null = null): WebGpuProbeResult => ({
    device: null,
    snapshot: {
      status: "fallback",
      preference: opts.preference,
      computeReady: false,
      reason,
      adapterInfo,
      workgroupSize: 64,
      maxStorageBufferMb: 0,
      failedStep: step,
    },
  });

  // Step 1: Explicit preference, deterministic testMode & navigator.gpu presence
  if (opts.preference === "webgl2") {
    return fail(1, "explicit-webgl2");
  }
  if (opts.testMode) {
    return fail(1, "deterministic-test-mode");
  }
  const gpu =
    opts.gpu !== undefined
      ? opts.gpu
      : typeof navigator !== "undefined"
        ? ((navigator as unknown as { gpu?: NavigatorGpuLike }).gpu ?? null)
        : null;
  if (!gpu || typeof gpu.requestAdapter !== "function") {
    return fail(1, "navigator-gpu-unavailable");
  }

  // Step 2: Reject software renderer environments cleanly (SwiftShader / LLVMpipe)
  if (opts.isSoftwareRenderer) {
    return fail(2, "software-webgl-renderer");
  }

  // Step 3: Acquire high-performance WebGPU adapter
  let adapter: WebGpuAdapterLike | null = null;
  try {
    adapter = await gpu.requestAdapter({ powerPreference: "high-performance" });
  } catch {
    return fail(3, "adapter-request-threw");
  }
  if (!adapter) {
    return fail(3, "no-webgpu-adapter");
  }

  // Step 4: Verify genuine hardware adapter (reject fallback / software adapters)
  let info: WebGpuAdapterInfoLike | undefined = adapter.info;
  if (!info && typeof adapter.requestAdapterInfo === "function") {
    try {
      info = await adapter.requestAdapterInfo();
    } catch {
      info = undefined;
    }
  }
  const adapterLabel = formatAdapterInfo(info);
  if (adapter.isFallbackAdapter === true) {
    return fail(4, "fallback-software-adapter", adapterLabel);
  }
  if (adapterLabel && SOFTWARE_ADAPTER_RE.test(adapterLabel)) {
    return fail(4, "software-adapter-vendor", adapterLabel);
  }

  // Step 5: Compute workgroup & storage buffer limits check
  const limits = adapter.limits ?? {};
  const wgStorage = limits.maxComputeWorkgroupStorageSize ?? 0;
  const maxStorage = limits.maxStorageBufferBindingSize ?? 0;
  const maxInvoc = limits.maxComputeInvocationsPerWorkgroup ?? 0;
  if (
    wgStorage < MIN_WORKGROUP_STORAGE_BYTES ||
    maxStorage < MIN_STORAGE_BINDING_BYTES ||
    maxInvoc < MIN_INVOCATIONS_PER_WORKGROUP
  ) {
    return fail(5, "insufficient-compute-limits", adapterLabel);
  }

  // Step 6: Request GPUDevice & verify WGSL compute module compiles with zero errors
  let device: WebGpuDeviceLike | null = null;
  try {
    device = await adapter.requestDevice();
  } catch {
    return fail(6, "device-request-threw", adapterLabel);
  }
  if (!device) {
    return fail(6, "no-webgpu-device", adapterLabel);
  }

  // Re-verify granted device limits (a requested device may expose stricter defaults than its adapter)
  if (device.limits) {
    const devWgStorage = device.limits.maxComputeWorkgroupStorageSize ?? wgStorage;
    const devMaxStorage = device.limits.maxStorageBufferBindingSize ?? maxStorage;
    const devMaxInvoc = device.limits.maxComputeInvocationsPerWorkgroup ?? maxInvoc;
    if (
      devWgStorage < MIN_WORKGROUP_STORAGE_BYTES ||
      devMaxStorage < MIN_STORAGE_BINDING_BYTES ||
      devMaxInvoc < MIN_INVOCATIONS_PER_WORKGROUP
    ) {
      device.destroy();
      return fail(6, "insufficient-device-limits", adapterLabel);
    }
  }

  try {
    const mod = device.createShaderModule({ code: WGSL_SMOKE_SHADER });
    if (typeof mod.getCompilationInfo === "function") {
      const comp = await mod.getCompilationInfo();
      const errMsg = comp.messages?.find((m) => m.type === "error");
      if (errMsg) {
        device.destroy();
        return fail(6, `wgsl-compile-error:${errMsg.message ?? "unknown"}`, adapterLabel);
      }
    }
  } catch {
    device.destroy();
    return fail(6, "wgsl-smoke-threw", adapterLabel);
  }

  if (device.lost && typeof device.lost.then === "function") {
    void device.lost
      .then((lostInfo) => {
        opts.onDeviceLost?.(lostInfo?.reason ?? "device-lost");
      })
      .catch(() => {});
  }

  const devStorage = device.limits?.maxStorageBufferBindingSize ?? maxStorage;
  return {
    device,
    snapshot: {
      status: "ready",
      preference: opts.preference,
      computeReady: true,
      reason: "webgpu-compute-ready",
      adapterInfo: adapterLabel ?? "hardware-webgpu",
      workgroupSize: 64,
      maxStorageBufferMb: Math.round(devStorage / (1024 * 1024)),
      failedStep: null,
    },
  };
}
