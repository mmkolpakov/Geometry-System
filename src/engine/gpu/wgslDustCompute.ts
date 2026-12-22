/**
 * Non-Authoritative Visual Dust / Belt Particle WGSL Compute Kernel + CPU Parity Reference.
 *
 * Strictly scoped to decorative visual particle populations (asteroid dust, Kuiper debris,
 * ambient nebular dust). Authoritative planetary & N-body integration ALWAYS stays on CPU f64
 * (VSOP87 / Yoshida-4 symplectic) so scientific precision is never affected by f32 GPU drift.
 *
 * Storage layout (16-byte WGSL std430 alignment):
 *   - seeds:     array<vec4<f32>>  -> (aAu, eccentricity, inclinationRad, meanAnomaly0)
 *   - orbits:    array<vec4<f32>>  -> (omegaRadPerYr, nodeRad, argPeriRad, scale)
 *   - positions: array<vec4<f32>>  -> (xEcl, yEcl, zEcl, phase)
 */

import type { WebGpuBufferLike, WebGpuDeviceLike } from "./webgpuGate";

export const DUST_COMPUTE_WORKGROUP_SIZE = 64;
export const DUST_FLOATS_PER_VEC4 = 4;
export const DUST_BYTES_PER_VEC4 = 16;

export const WGSL_DUST_ADVECTION_SHADER = /* wgsl */ `
struct DustUniforms {
  deltaYears: f32,
  count: u32,
  pad0: u32,
  pad1: u32,
};

@group(0) @binding(0) var<uniform> params: DustUniforms;
@group(0) @binding(1) var<storage, read> seeds: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> orbits: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outPositions: array<vec4<f32>>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= params.count) {
    return;
  }

  let s = seeds[i];
  let o = orbits[i];
  let aAu = s.x;
  let e = clamp(s.y, 0.0, 0.92);
  let inc = s.z;
  let m0 = s.w;

  let omega = o.x;
  let node = o.y;
  let argPeri = o.z;

  // 2nd-order eccentric anomaly expansion (matches SolarPlanetBuilder belt solver)
  let M = m0 + params.deltaYears * omega;
  let E = M + e * sin(M) + 0.5 * e * e * sin(2.0 * M);

  let xOrb = aAu * (cos(E) - e);
  let yOrb = aAu * sqrt(max(0.01, 1.0 - e * e)) * sin(E);

  let cosW = cos(argPeri);
  let sinW = sin(argPeri);
  let x1 = xOrb * cosW - yOrb * sinW;
  let y1 = xOrb * sinW + yOrb * cosW;

  let cosI = cos(inc);
  let sinI = sin(inc);
  let y2 = y1 * cosI;
  let zEcl = y1 * sinI;

  let cosO = cos(node);
  let sinO = sin(node);
  let xEcl = x1 * cosO - y2 * sinO;
  let yEcl = x1 * sinO + y2 * cosO;

  outPositions[i] = vec4<f32>(xEcl, yEcl, zEcl, fract(M * 0.15915494));
}
`;

export function computeDustWorkgroupCount(particleCount: number): number {
  const n = Math.max(0, Math.floor(particleCount));
  return Math.ceil(n / DUST_COMPUTE_WORKGROUP_SIZE);
}

/**
 * Deterministic CPU reference implementation matching `WGSL_DUST_ADVECTION_SHADER` bit-for-bit
 * in mathematical structure (used for fallback and unit-test parity verification).
 */
export function stepDustPopulationCpu(
  seeds: Float32Array,
  orbits: Float32Array,
  deltaYears: number,
  outPositions: Float32Array,
): void {
  const count = Math.min(
    Math.floor(seeds.length / DUST_FLOATS_PER_VEC4),
    Math.floor(orbits.length / DUST_FLOATS_PER_VEC4),
    Math.floor(outPositions.length / DUST_FLOATS_PER_VEC4),
  );
  for (let i = 0; i < count; i++) {
    const o4 = i * 4;
    const aAu = seeds[o4];
    const e = Math.max(0, Math.min(0.92, seeds[o4 + 1]));
    const inc = seeds[o4 + 2];
    const m0 = seeds[o4 + 3];

    const omega = orbits[o4];
    const node = orbits[o4 + 1];
    const argPeri = orbits[o4 + 2];

    const M = m0 + deltaYears * omega;
    const E = M + e * Math.sin(M) + 0.5 * e * e * Math.sin(2 * M);

    const xOrb = aAu * (Math.cos(E) - e);
    const yOrb = aAu * Math.sqrt(Math.max(0.01, 1 - e * e)) * Math.sin(E);

    const cosW = Math.cos(argPeri);
    const sinW = Math.sin(argPeri);
    const x1 = xOrb * cosW - yOrb * sinW;
    const y1 = xOrb * sinW + yOrb * cosW;

    const cosI = Math.cos(inc);
    const sinI = Math.sin(inc);
    const y2 = y1 * cosI;
    const zEcl = y1 * sinI;

    const cosO = Math.cos(node);
    const sinO = Math.sin(node);
    const xEcl = x1 * cosO - y2 * sinO;
    const yEcl = x1 * sinO + y2 * cosO;

    const turns = M * 0.15915494;
    outPositions[o4] = xEcl;
    outPositions[o4 + 1] = yEcl;
    outPositions[o4 + 2] = zEcl;
    outPositions[o4 + 3] = turns - Math.floor(turns);
  }
}

// WebGPU GPUBufferUsage & GPUMapMode flag constants (W3C WebGPU spec, avoids global WebGPU dependency)
const GPU_USAGE_MAP_READ = 0x0001;
const GPU_USAGE_COPY_SRC = 0x0004;
const GPU_USAGE_COPY_DST = 0x0008;
const GPU_USAGE_UNIFORM = 0x0040;
const GPU_USAGE_STORAGE = 0x0080;
const GPU_MAP_MODE_READ = 0x0001;

export interface WgslDustComputeRunner {
  readonly count: number;
  dispatch(deltaYears: number): boolean;
  /** Dispatch compute pass and asynchronously copy positions into `outPositions` via a reusable MAP_READ staging buffer. */
  dispatchAndReadback(deltaYears: number, outPositions: Float32Array): Promise<boolean>;
  dispose(): void;
}

/**
 * Create a live WebGPU compute runner on a validated hardware `GPUDevice`.
 * Returns `null` cleanly if the device lacks full compute/buffer APIs.
 */
export function createWgslDustComputeRunner(
  device: WebGpuDeviceLike,
  seeds: Float32Array,
  orbits: Float32Array,
): WgslDustComputeRunner | null {
  if (
    !device.createBuffer ||
    !device.createComputePipeline ||
    !device.createBindGroup ||
    !device.createCommandEncoder ||
    !device.queue
  ) {
    return null;
  }
  const count = Math.min(
    Math.floor(seeds.length / DUST_FLOATS_PER_VEC4),
    Math.floor(orbits.length / DUST_FLOATS_PER_VEC4),
  );
  if (count <= 0) return null;

  const byteLen = count * DUST_BYTES_PER_VEC4;
  const buffers: WebGpuBufferLike[] = [];
  const destroyAllocated = () => {
    for (const b of buffers) b.destroy();
    buffers.length = 0;
  };

  let uniformBuf: WebGpuBufferLike;
  let outBuf: WebGpuBufferLike;
  let stagingBuf: WebGpuBufferLike | null = null;
  let pipeline: { getBindGroupLayout?: (index: number) => unknown };
  let bindGroup: unknown;

  try {
    uniformBuf = device.createBuffer({
      size: 16,
      usage: GPU_USAGE_UNIFORM | GPU_USAGE_COPY_DST,
    });
    buffers.push(uniformBuf);

    const seedBuf = device.createBuffer({
      size: byteLen,
      usage: GPU_USAGE_STORAGE | GPU_USAGE_COPY_DST,
    });
    buffers.push(seedBuf);

    const orbitBuf = device.createBuffer({
      size: byteLen,
      usage: GPU_USAGE_STORAGE | GPU_USAGE_COPY_DST,
    });
    buffers.push(orbitBuf);

    outBuf = device.createBuffer({
      size: byteLen,
      usage: GPU_USAGE_STORAGE | GPU_USAGE_COPY_SRC,
    });
    buffers.push(outBuf);

    device.queue.writeBuffer(seedBuf, 0, seeds.subarray(0, count * 4));
    device.queue.writeBuffer(orbitBuf, 0, orbits.subarray(0, count * 4));

    const shaderModule = device.createShaderModule({ code: WGSL_DUST_ADVECTION_SHADER });
    pipeline = device.createComputePipeline({
      layout: "auto",
      compute: { module: shaderModule, entryPoint: "main" },
    }) as { getBindGroupLayout?: (index: number) => unknown };

    if (typeof pipeline?.getBindGroupLayout !== "function") {
      destroyAllocated();
      return null;
    }

    bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuf } },
        { binding: 1, resource: { buffer: seedBuf } },
        { binding: 2, resource: { buffer: orbitBuf } },
        { binding: 3, resource: { buffer: outBuf } },
      ],
    });
  } catch {
    destroyAllocated();
    return null;
  }

  const uniformData = new ArrayBuffer(16);
  const uniformF32 = new Float32Array(uniformData);
  const uniformU32 = new Uint32Array(uniformData);
  uniformU32[1] = count;

  let disposed = false;
  let readbackInFlight = false;
  const workgroups = computeDustWorkgroupCount(count);

  return {
    count,
    dispatch(deltaYears: number): boolean {
      if (disposed || !Number.isFinite(deltaYears) || !device.queue || !device.createCommandEncoder) {
        return false;
      }
      uniformF32[0] = deltaYears;
      device.queue.writeBuffer(uniformBuf, 0, uniformData);
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(workgroups);
      pass.end();
      device.queue.submit([enc.finish()]);
      return true;
    },
    async dispatchAndReadback(deltaYears: number, outPositions: Float32Array): Promise<boolean> {
      if (
        disposed ||
        readbackInFlight ||
        !Number.isFinite(deltaYears) ||
        outPositions.length < count * DUST_FLOATS_PER_VEC4 ||
        !device.queue ||
        !device.createCommandEncoder ||
        !device.createBuffer
      ) {
        return false;
      }
      if (!stagingBuf) {
        try {
          stagingBuf = device.createBuffer({
            size: byteLen,
            usage: GPU_USAGE_MAP_READ | GPU_USAGE_COPY_DST,
          });
          buffers.push(stagingBuf);
        } catch {
          return false;
        }
      }
      if (
        typeof stagingBuf.mapAsync !== "function" ||
        typeof stagingBuf.getMappedRange !== "function" ||
        typeof stagingBuf.unmap !== "function"
      ) {
        return false;
      }
      readbackInFlight = true;
      let mapped = false;
      try {
        uniformF32[0] = deltaYears;
        device.queue.writeBuffer(uniformBuf, 0, uniformData);
        const enc = device.createCommandEncoder();
        const pass = enc.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bindGroup);
        pass.dispatchWorkgroups(workgroups);
        pass.end();
        enc.copyBufferToBuffer(outBuf, 0, stagingBuf, 0, byteLen);
        device.queue.submit([enc.finish()]);

        await stagingBuf.mapAsync(GPU_MAP_MODE_READ);
        mapped = true;
        if (disposed) return false;
        const mappedSlice = new Float32Array(stagingBuf.getMappedRange(), 0, count * DUST_FLOATS_PER_VEC4);
        outPositions.set(mappedSlice);
        return true;
      } catch {
        return false;
      } finally {
        if (mapped && !disposed) {
          try {
            stagingBuf.unmap();
          } catch {
            // Buffer may already be destroyed if device lost mid-readback
          }
        }
        readbackInFlight = false;
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stagingBuf = null;
      destroyAllocated();
    },
  };
}
