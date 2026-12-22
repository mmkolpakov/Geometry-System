import { describe, expect, it, vi } from "vitest";
import { parseObservatoryQuery } from "../../state/observatoryStore";
import engineSrc from "../ObservatoryEngine.ts?raw";
import {
  createInitialWebGpuSnapshot,
  probeWebGpuCapability,
  type NavigatorGpuLike,
  type WebGpuAdapterLike,
  type WebGpuDeviceLike,
} from "./webgpuGate";
import {
  computeDustWorkgroupCount,
  createWgslDustComputeRunner,
  DUST_BYTES_PER_VEC4,
  DUST_COMPUTE_WORKGROUP_SIZE,
  stepDustPopulationCpu,
  WGSL_DUST_ADVECTION_SHADER,
} from "./wgslDustCompute";

function makeHealthyMockGpu(overrides?: {
  adapter?: Partial<WebGpuAdapterLike>;
  device?: Partial<WebGpuDeviceLike>;
  lostPromise?: Promise<{ reason?: string; message?: string }>;
}): { gpu: NavigatorGpuLike; destroyed: () => boolean } {
  let isDestroyed = false;
  const device: WebGpuDeviceLike = {
    limits: {
      maxComputeWorkgroupStorageSize: 32 * 1024,
      maxStorageBufferBindingSize: 128 * 1024 * 1024,
      maxComputeInvocationsPerWorkgroup: 256,
    },
    ...(overrides?.lostPromise ? { lost: overrides.lostPromise } : {}),
    createShaderModule: () => ({
      getCompilationInfo: async () => ({ messages: [] }),
    }),
    createBuffer: () => ({ destroy: vi.fn() }),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: () => ({
        setPipeline: vi.fn(),
        setBindGroup: vi.fn(),
        dispatchWorkgroups: vi.fn(),
        end: vi.fn(),
      }),
      copyBufferToBuffer: vi.fn(),
      finish: () => ({}),
    }),
    queue: {
      writeBuffer: vi.fn(),
      submit: vi.fn(),
    },
    destroy: () => {
      isDestroyed = true;
    },
    ...overrides?.device,
  };

  const adapter: WebGpuAdapterLike = {
    isFallbackAdapter: false,
    info: { vendor: "nvidia", architecture: "ada-lovelace", device: "rtx-4090" },
    ...(device.limits ? { limits: device.limits } : {}),
    requestDevice: async () => device,
    ...overrides?.adapter,
  };

  return {
    gpu: { requestAdapter: async () => adapter },
    destroyed: () => isDestroyed,
  };
}

describe("v34.0.0 Progressive WebGPU 6-Step Capability Gate & WGSL Dust Compute", () => {
  it("enforces all 6 capability gates and falls back cleanly on software/limit/WGSL errors", async () => {
    expect(createInitialWebGpuSnapshot("webgl2").reason).toBe("explicit-webgl2");

    // Step 1: explicit webgl2 & deterministic testMode
    const r1 = await probeWebGpuCapability({
      preference: "webgl2",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: makeHealthyMockGpu().gpu,
    });
    expect(r1.snapshot.computeReady).toBe(false);
    expect(r1.snapshot.failedStep).toBe(1);

    const r1Test = await probeWebGpuCapability({
      preference: "auto",
      testMode: true,
      isSoftwareRenderer: false,
      gpu: makeHealthyMockGpu().gpu,
    });
    expect(r1Test.snapshot.reason).toBe("deterministic-test-mode");

    // Step 2: software WebGL renderer blocked in both auto and explicit webgpu modes
    const r2 = await probeWebGpuCapability({
      preference: "auto",
      testMode: false,
      isSoftwareRenderer: true,
      gpu: makeHealthyMockGpu().gpu,
    });
    expect(r2.snapshot.failedStep).toBe(2);

    const r2Explicit = await probeWebGpuCapability({
      preference: "webgpu",
      testMode: false,
      isSoftwareRenderer: true,
      gpu: makeHealthyMockGpu().gpu,
    });
    expect(r2Explicit.snapshot.failedStep).toBe(2);

    // Step 3: missing adapter
    const r3 = await probeWebGpuCapability({
      preference: "auto",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: { requestAdapter: async () => null },
    });
    expect(r3.snapshot.failedStep).toBe(3);

    // Step 4: fallback / SwiftShader adapter rejected
    const r4 = await probeWebGpuCapability({
      preference: "webgpu",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: makeHealthyMockGpu({ adapter: { isFallbackAdapter: true } }).gpu,
    });
    expect(r4.snapshot.failedStep).toBe(4);

    const r4Vendor = await probeWebGpuCapability({
      preference: "webgpu",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: makeHealthyMockGpu({ adapter: { info: { vendor: "google", description: "SwiftShader" } } }).gpu,
    });
    expect(r4Vendor.snapshot.failedStep).toBe(4);

    // Step 5: insufficient compute limits
    const r5 = await probeWebGpuCapability({
      preference: "auto",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: makeHealthyMockGpu({
        adapter: {
          limits: {
            maxComputeWorkgroupStorageSize: 4096,
            maxStorageBufferBindingSize: 1024,
            maxComputeInvocationsPerWorkgroup: 64,
          },
        },
      }).gpu,
    });
    expect(r5.snapshot.failedStep).toBe(5);

    // Step 6: WGSL compilation error destroys device cleanly & falls back
    const badWgsl = makeHealthyMockGpu({
      device: {
        createShaderModule: () => ({
          getCompilationInfo: async () => ({
            messages: [{ type: "error", message: "syntax error" }],
          }),
        }),
      },
    });
    const r6 = await probeWebGpuCapability({
      preference: "auto",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: badWgsl.gpu,
    });
    expect(r6.snapshot.failedStep).toBe(6);
    expect(r6.device).toBeNull();
    expect(badWgsl.destroyed()).toBe(true);
  });

  it("passes all 6 gates on hardware WebGPU, dispatches WGSL dust compute, and handles device.lost", async () => {
    let resolveLost!: (info: { reason?: string }) => void;
    const lostPromise = new Promise<{ reason?: string }>((res) => {
      resolveLost = res;
    });
    const onLost = vi.fn();
    const mock = makeHealthyMockGpu({ lostPromise });

    const res = await probeWebGpuCapability({
      preference: "auto",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: mock.gpu,
      onDeviceLost: onLost,
    });
    expect(res.snapshot.status).toBe("ready");
    expect(res.snapshot.computeReady).toBe(true);
    expect(res.snapshot.failedStep).toBeNull();
    expect(res.snapshot.adapterInfo).toContain("nvidia");
    expect(res.snapshot.maxStorageBufferMb).toBe(128);
    expect(res.device).not.toBeNull();

    // Live compute runner dispatches and disposes cleanly
    const count = 130;
    const seeds = new Float32Array(count * 4);
    const orbits = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = 2.2 + (i % 10) * 0.1;
      seeds[i * 4 + 1] = 0.08;
      seeds[i * 4 + 2] = 0.05;
      seeds[i * 4 + 3] = i * 0.2;
      orbits[i * 4] = 1.4;
    }
    const runner = createWgslDustComputeRunner(res.device!, seeds, orbits);
    expect(runner).not.toBeNull();
    expect(runner!.count).toBe(count);
    expect(runner!.dispatch(1.25)).toBe(true);
    expect(runner!.dispatch(Number.NaN)).toBe(false);
    runner!.dispose();
    expect(runner!.dispatch(2.0)).toBe(false);

    // Verify device.lost callback triggers cleanly
    resolveLost({ reason: "destroyed" });
    await Promise.resolve();
    expect(onLost).toHaveBeenCalledWith("destroyed");

    // Verify granted device limits are re-checked at Step 6 and undersized devices are destroyed
    const tightDevMock = makeHealthyMockGpu({
      adapter: {
        limits: {
          maxComputeWorkgroupStorageSize: 32 * 1024,
          maxStorageBufferBindingSize: 128 * 1024 * 1024,
          maxComputeInvocationsPerWorkgroup: 256,
        },
      },
      device: {
        limits: {
          maxComputeWorkgroupStorageSize: 8 * 1024,
          maxStorageBufferBindingSize: 128 * 1024 * 1024,
          maxComputeInvocationsPerWorkgroup: 256,
        },
      },
    });
    const r6Tight = await probeWebGpuCapability({
      preference: "auto",
      testMode: false,
      isSoftwareRenderer: false,
      gpu: tightDevMock.gpu,
    });
    expect(r6Tight.snapshot.failedStep).toBe(6);
    expect(r6Tight.snapshot.reason).toBe("insufficient-device-limits");
    expect(tightDevMock.destroyed()).toBe(true);

    // Verify dispatchAndReadback copies mapped floats, blocks re-entrancy, and unmaps/destroys cleanly
    const payload = new Float32Array(count * 4);
    payload[0] = 2.5;
    payload[1] = -1.25;
    payload[2] = 0.35;
    payload[3] = 0.75;
    let mapResolve!: () => void;
    const unmapSpy = vi.fn();
    const destroyStagingSpy = vi.fn();
    const copySpy = vi.fn();
    const readbackDevice: WebGpuDeviceLike = {
      ...res.device!,
      createBuffer: (desc) => {
        if ((desc.usage & 0x0001) !== 0) {
          return {
            destroy: destroyStagingSpy,
            mapAsync: () =>
              new Promise<void>((resolve) => {
                mapResolve = resolve;
              }),
            getMappedRange: () => payload.buffer,
            unmap: unmapSpy,
          };
        }
        return { destroy: vi.fn() };
      },
      createCommandEncoder: () => ({
        beginComputePass: () => ({
          setPipeline: vi.fn(),
          setBindGroup: vi.fn(),
          dispatchWorkgroups: vi.fn(),
          end: vi.fn(),
        }),
        copyBufferToBuffer: copySpy,
        finish: () => ({}),
      }),
    };
    const rbRunner = createWgslDustComputeRunner(readbackDevice, seeds, orbits)!;
    const outArr = new Float32Array(count * 4);
    const p1 = rbRunner.dispatchAndReadback(0.5, outArr);
    // Concurrent call while staging buffer is mapped/in-flight returns false safely
    expect(await rbRunner.dispatchAndReadback(0.6, outArr)).toBe(false);
    mapResolve();
    expect(await p1).toBe(true);
    expect(copySpy).toHaveBeenCalledTimes(1);
    expect(unmapSpy).toHaveBeenCalledTimes(1);
    expect(outArr[0]).toBeCloseTo(2.5, 5);
    expect(outArr[1]).toBeCloseTo(-1.25, 5);
    rbRunner.dispose();
    expect(destroyStagingSpy).toHaveBeenCalledTimes(1);

    // Verify allocated GPU buffers are destroyed cleanly if compute pipeline setup throws
    const destroyedBuffers: number[] = [];
    let bufCounter = 0;
    const throwingDevice: WebGpuDeviceLike = {
      ...res.device!,
      createBuffer: () => {
        const id = ++bufCounter;
        return { destroy: () => destroyedBuffers.push(id) };
      },
      createComputePipeline: () => {
        throw new Error("pipeline compile failed");
      },
    };
    expect(createWgslDustComputeRunner(throwingDevice, seeds, orbits)).toBeNull();
    expect(destroyedBuffers).toEqual([1, 2, 3, 4]);
  });

  it("verifies WGSL alignment contracts and deterministic CPU Kepler dust parity", () => {
    expect(DUST_BYTES_PER_VEC4).toBe(16);
    expect(DUST_COMPUTE_WORKGROUP_SIZE).toBe(64);
    expect(computeDustWorkgroupCount(0)).toBe(0);
    expect(computeDustWorkgroupCount(1)).toBe(1);
    expect(computeDustWorkgroupCount(64)).toBe(1);
    expect(computeDustWorkgroupCount(65)).toBe(2);
    expect(WGSL_DUST_ADVECTION_SHADER).toContain("@compute @workgroup_size(64)");
    expect(WGSL_DUST_ADVECTION_SHADER).toContain("array<vec4<f32>>");

    // Circular equatorial orbit (a=2.5 AU, e=0, i=0, omega=2*pi rad/yr) returns to start after 1 yr
    const seeds = new Float32Array([2.5, 0.0, 0.0, 0.0, 3.0, 0.12, 0.15, 0.5]);
    const orbits = new Float32Array([Math.PI * 2, 0.0, 0.0, 1.0, 1.2, 0.4, 0.7, 1.0]);
    const out0 = new Float32Array(8);
    const out1 = new Float32Array(8);
    stepDustPopulationCpu(seeds, orbits, 0.0, out0);
    stepDustPopulationCpu(seeds, orbits, 1.0, out1);

    expect(out0[0]).toBeCloseTo(2.5, 5);
    expect(out0[1]).toBeCloseTo(0.0, 5);
    expect(out0[2]).toBeCloseTo(0.0, 5);
    expect(out1[0]).toBeCloseTo(2.5, 4);
    expect(Math.abs(out1[1])).toBeLessThan(1e-4);

    // Eccentric inclined particle stays within [a*(1-e), a*(1+e)]
    const rEcc = Math.hypot(out1[4], out1[5], out1[6]);
    expect(rEcc).toBeGreaterThanOrEqual(3.0 * (1 - 0.12) - 1e-3);
    expect(rEcc).toBeLessThanOrEqual(3.0 * (1 + 0.12) + 1e-3);
    expect(out1[7]).toBeGreaterThanOrEqual(0);
    expect(out1[7]).toBeLessThan(1);
  });

  it("parses ?gpu= preference cleanly without prototype leaks and wires ObservatoryEngine lifecycle", () => {
    expect(parseObservatoryQuery("?gpu=webgl2").gpuBackendPreference).toBe("webgl2");
    expect(parseObservatoryQuery("?gpu=auto").gpuBackendPreference).toBe("auto");
    expect(parseObservatoryQuery("?gpu=webgpu").gpuBackendPreference).toBe("webgpu");
    expect(parseObservatoryQuery("?gpu=constructor").gpuBackendPreference).toBeUndefined();
    expect(parseObservatoryQuery("?gpu=invalid").gpuBackendPreference).toBeUndefined();

    expect(engineSrc).toContain("probeWebGpuCapability(");
    expect(engineSrc).toContain("this.webgpuDevice.destroy()");
    expect(engineSrc).toContain("webgpuGate: this.webgpuGateSnapshot");
    expect(engineSrc).not.toContain('from "three/webgpu"');
  });
});
