/**
 * Extracted QCD Nuclear Pasta 3D subsystem for Act 04 (DropletQCDScene).
 * Builds Gnocchi, Spaghetti, Lasagna, Anti-Lasagna, Uniform Core, neutron gas & femtometer chamber.
 */

import * as THREE from "three";
import { hashIndex } from "../../../domain/random";
import {
  evaluateNuclearPasta,
  type NuclearPastaPhase,
} from "../../../domain/sagaPhysics";
import type { EngineContext } from "../../types";
import { NUCLEAR_PASTA_FRAGMENT, NUCLEAR_PASTA_VERTEX } from "../../shaders";

export interface NuclearPastaModule {
  group: THREE.Group;
  shaders: THREE.ShaderMaterial[];
  neutronGas: THREE.Points;
  update(dt: number, elapsed: number, logDensity: number): void;
  dispose(ctx: EngineContext): void;
}

export function createNuclearPastaModule(
  assets: EngineContext["assets"],
): NuclearPastaModule {
  const group = new THREE.Group();
  const shaders: THREE.ShaderMaterial[] = [];

  const createPastaShader = (coreHex: string, edgeHex: string): THREE.ShaderMaterial => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: NUCLEAR_PASTA_VERTEX,
      fragmentShader: NUCLEAR_PASTA_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(coreHex) },
        uEdgeColor: { value: new THREE.Color(edgeHex) },
        uTime: { value: 0 },
      },
    });
    shaders.push(mat);
    return mat;
  };

  const buildGnocchi = (): THREE.Group => {
    const g = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(0.24, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const warp = 1 + 0.08 * Math.sin(x * 16 + y * 11) * Math.cos(z * 14);
      pos.setXYZ(i, x * warp, y * warp, z * warp);
    }
    geo.computeVertexNormals();

    const mat = createPastaShader("#d69a4b", "#ffd79c");
    const inst = new THREE.InstancedMesh(geo, mat, 27);
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const x of [-0.84, 0, 0.84]) {
      for (const y of [-0.84, 0, 0.84]) {
        for (const z of [-0.84, 0, 0.84]) {
          dummy.position.set(
            x + Math.sin(idx * 2.1) * 0.06,
            y + Math.cos(idx * 1.7) * 0.06,
            z + Math.sin(idx * 3.3) * 0.06,
          );
          dummy.rotation.set(idx * 0.5, idx * 0.8, 0);
          dummy.scale.set(1 + (idx % 3) * 0.06, 0.94 + ((idx + 1) % 3) * 0.06, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    g.add(inst);
    return g;
  };

  const buildSpaghetti = (): THREE.Group => {
    const g = new THREE.Group();
    const mat = createPastaShader("#c87c45", "#f6bd7c");
    const capGeo = new THREE.SphereGeometry(0.175, 12, 10);
    for (const x of [-0.82, 0, 0.82]) {
      for (const z of [-0.82, 0, 0.82]) {
        const pts: THREE.Vector3[] = [];
        const phase = x * 1.9 + z * 2.7;
        for (let k = 0; k <= 12; k++) {
          const y = -1.14 + (k / 12) * 2.28;
          pts.push(
            new THREE.Vector3(
              x + Math.sin(y * 2.3 + phase) * 0.09,
              y,
              z + Math.cos(y * 2.1 - phase) * 0.09,
            ),
          );
        }
        g.add(
          new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.175, 14, false),
            mat,
          ),
        );
        const capBot = new THREE.Mesh(capGeo, mat);
        capBot.position.copy(pts[0]);
        const capTop = new THREE.Mesh(capGeo, mat);
        capTop.position.copy(pts[pts.length - 1]);
        g.add(capBot, capTop);
      }
    }
    return g;
  };

  const buildLasagna = (): THREE.Group => {
    const g = new THREE.Group();
    const mat = createPastaShader("#4695b8", "#9ce3f7");
    for (let idx = 0; idx < 4; idx++) {
      const yBase = [-0.95, -0.32, 0.32, 0.95][idx];
      const geo = new THREE.BoxGeometry(2.55, 0.16, 2.55, 18, 2, 18);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        pos.setY(i, y + Math.sin(x * 2.4 + idx) * Math.cos(z * 2.2 - idx) * 0.055);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.position.y = yBase;
      g.add(m);
    }
    return g;
  };

  const buildAntiLasagna = (): THREE.Group => {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    const half = 1.12;
    shape.moveTo(-half, -half);
    shape.lineTo(half, -half);
    shape.lineTo(half, half);
    shape.lineTo(-half, half);
    shape.closePath();

    for (const hx of [-0.56, 0.56]) {
      for (const hy of [-0.56, 0.56]) {
        const hole = new THREE.Path();
        hole.absarc(hx, hy, 0.31, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }

    const slabGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 16,
    });
    slabGeo.rotateX(Math.PI / 2);
    slabGeo.translate(0, 0.08, 0);

    const mat = createPastaShader("#5b84c7", "#a5c8ff");
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(slabGeo, mat);
      m.position.y = [-0.74, 0, 0.74][i];
      m.rotation.y = i * 0.22;
      g.add(m);
    }
    return g;
  };

  const buildUniformCore = (): THREE.Group => {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(
      new THREE.BoxGeometry(2.44, 2.44, 2.44),
      new THREE.MeshStandardMaterial({
        color: "#6ea4e0",
        emissive: "#234a82",
        emissiveIntensity: 0.42,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        roughness: 0.18,
      }),
    );
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.95, 3),
      createPastaShader("#8ec0f7", "#d8ecff"),
    );
    g.add(inner, outer);
    return g;
  };

  const pastaMeshes: Record<NuclearPastaPhase, THREE.Group> = {
    gnocchi: buildGnocchi(),
    spaghetti: buildSpaghetti(),
    lasagna: buildLasagna(),
    "anti-lasagna": buildAntiLasagna(),
    "uniform-core": buildUniformCore(),
  };
  for (const g of Object.values(pastaMeshes)) {
    g.visible = false;
    group.add(g);
  }

  const gasCount = 320;
  const gasPos = new Float32Array(gasCount * 3);
  for (let i = 0; i < gasCount; i++) {
    gasPos[3 * i] = (hashIndex(i, 1) - 0.5) * 2.5;
    gasPos[3 * i + 1] = (hashIndex(i, 2) - 0.5) * 2.5;
    gasPos[3 * i + 2] = (hashIndex(i, 3) - 0.5) * 2.5;
  }
  const gasGeo = new THREE.BufferGeometry();
  gasGeo.setAttribute("position", new THREE.BufferAttribute(gasPos, 3));
  const neutronGas = new THREE.Points(
    gasGeo,
    new THREE.PointsMaterial({
      color: "#7ec6e6",
      map: assets.coronaTex,
      size: 0.14,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(neutronGas);

  // Femtometer 10 fm laboratory void chamber: occludes distant macro stars & Milky Way behind QCD nuclear pasta
  const pastaVoidSphere = new THREE.Mesh(
    new THREE.SphereGeometry(18, 24, 16),
    new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          float elev = clamp(1.0 - abs(vDir.y), 0.0, 1.0);
          vec3 zenith = vec3(0.003, 0.006, 0.013);
          vec3 equator = vec3(0.008, 0.017, 0.036);
          vec3 col = mix(zenith, equator, pow(elev, 1.6));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      depthWrite: true,
    }),
  );
  const tempCellBox = new THREE.BoxGeometry(2.75, 2.75, 2.75);
  const pastaCellFrame = new THREE.LineSegments(
    new THREE.EdgesGeometry(tempCellBox),
    new THREE.LineBasicMaterial({ color: "#4f7fa8", transparent: true, opacity: 0.22 }),
  );
  tempCellBox.dispose();
  group.scale.setScalar(0.76);
  group.add(pastaVoidSphere, pastaCellFrame);

  let lastPhase: NuclearPastaPhase | "" = "";

  return {
    group,
    shaders,
    neutronGas,
    update(dt: number, elapsed: number, logDensity: number): void {
      for (const sm of shaders) {
        sm.uniforms.uTime.value = elapsed;
      }
      const st = evaluateNuclearPasta(logDensity);
      if (st.phase !== lastPhase) {
        for (const [k, g] of Object.entries(pastaMeshes)) {
          g.visible = k === st.phase;
        }
        lastPhase = st.phase;
      }
      group.rotation.y += dt * 0.2;
      group.rotation.x = 0.22;
      neutronGas.rotation.y = -elapsed * 0.12;
    },
    dispose(ctx: EngineContext): void {
      ctx.disposeTree(group);
    },
  };
}
