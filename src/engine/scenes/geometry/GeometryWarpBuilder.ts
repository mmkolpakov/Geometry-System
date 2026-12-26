import * as THREE from "three";
import { warpExpansionField } from "../../../domain/sagaPhysics";
import { PALETTE } from "../../palette";
import { WARP_METRIC_FRAGMENT, WARP_METRIC_VERTEX, createWaveShellMaterial } from "../../shaders";
import { buildCurvatureStarship } from "../../spacecraftModels";
import type { EngineContext } from "../../types";

export class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private solidMesh: THREE.Mesh;
  private shipGroup = new THREE.Group();
  private warpShellMat: THREE.ShaderMaterial;
  private warpPhase = 0;
  private necTorus: THREE.Mesh;
  private deathLineGroup: THREE.Group;
  private deathLineMat: THREE.ShaderMaterial;
  private fieldRingsMat: THREE.MeshBasicMaterial[];
  private drivePlumeMat: THREE.ShaderMaterial;
  private lastKey = "";
  private cContract = new THREE.Color(PALETTE.cyan);
  private cFlat = new THREE.Color("#1f2f47");
  private cExpand = new THREE.Color(PALETTE.amber);
  private cTmp = new THREE.Color();

  constructor(ctx: EngineContext) {
    const geo = new THREE.PlaneGeometry(6.4, 6.4, 112, 112);
    geo.rotateX(-Math.PI / 2);
    geo.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3),
    );

    // Unified single-pass warp metric sheet: slope shading + York heatmap + analytical grid + fwidth height contours (-25,088 tris, -1 DC)
    this.solidMesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vVertColor;
          void main() {
            vVertColor = color;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;
          varying vec3 vVertColor;
          void main() {
            float r = length(vWorldPos.xz);
            float radialFade = 1.0 - smoothstep(2.05, 3.15, r);
            if (radialFade <= 0.004) discard;

            vec3 fN = cross(dFdx(vWorldPos), dFdy(vWorldPos));
            vec3 n = length(fN) > 1e-6 ? normalize(fN) : normalize(vWorldNormal);
            float ndl = 0.42 + 0.58 * abs(dot(n, normalize(vec3(0.45, 0.85, 0.35))));
            vec3 base = vVertColor * ndl;

            vec2 minorCoord = vWorldPos.xz * 2.5;
            vec2 majorCoord = vWorldPos.xz * 0.5;
            vec2 minorD = abs(fract(minorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(minorCoord));
            vec2 majorD = abs(fract(majorCoord - 0.5) - 0.5) / max(vec2(0.0005), fwidth(majorCoord));
            float minorLine = 1.0 - min(smoothstep(0.0, 1.25, minorD.x), smoothstep(0.0, 1.25, minorD.y));
            float majorLine = 1.0 - min(smoothstep(0.0, 1.35, majorD.x), smoothstep(0.0, 1.35, majorD.y));

            float hCoord = vWorldPos.y * 5.2 + 0.5;
            float hFw = max(0.0005, fwidth(hCoord));
            float hDist = abs(fract(hCoord - 0.5) - 0.5) / hFw;
            float contour = (1.0 - smoothstep(0.0, 1.3, hDist))
              * (1.0 - smoothstep(0.32, 0.72, hFw))
              * smoothstep(0.06, 0.22, abs(vWorldPos.y));

            vec3 gridTint = mix(vec3(0.45, 0.82, 1.15), vVertColor * 1.45 + vec3(0.20, 0.35, 0.52), 0.55);
            vec3 col = min(base + gridTint * (minorLine * 0.14 + majorLine * 0.36 + contour * 0.48), vec3(1.65));
            float alpha = clamp((0.68 + majorLine * 0.18 + contour * 0.22) * radialFade, 0.0, 0.90);
            gl_FragColor = vec4(col, alpha);
          }
        `,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.group.add(this.solidMesh);

    const built = buildCurvatureStarship(ctx.assets);
    this.fieldRingsMat = built.coilMaterials;
    this.drivePlumeMat = built.plumeMaterial;
    this.shipGroup.add(built.ship);

    this.warpShellMat = new THREE.ShaderMaterial({
      vertexShader: WARP_METRIC_VERTEX,
      fragmentShader: WARP_METRIC_FRAGMENT,
      uniforms: {
        uTime: ctx.uGlobalTime,
        uWarpPhase: { value: 0 },
        uBeta: { value: 0.65 },
        uFtlViolation: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
    });
    const warpShell = new THREE.Mesh(
      new THREE.SphereGeometry(0.96, 96, 64),
      this.warpShellMat,
    );
    warpShell.scale.set(1.36, 0.88, 0.88);
    this.shipGroup.add(warpShell);

    // Alcubierre exotic negative-energy belt shown exclusively for superluminal v >= c
    this.necTorus = new THREE.Mesh(
      new THREE.TorusGeometry(0.88, 0.015, 12, 72),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.42, 0.34, 0.48),
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.necTorus.rotation.y = Math.PI / 2;
    this.shipGroup.add(this.necTorus);

    // Book III optical reduced-c Black Domain / Death Line TIR light-trap wake anchored flush into Halo's aft curvature ring
    this.deathLineGroup = new THREE.Group();
    const voidGeo = new THREE.CylinderGeometry(0.022, 0.115, 1.28, 32, 1, true);
    voidGeo.rotateZ(Math.PI / 2);
    voidGeo.translate(-0.64, 0, 0);
    this.deathLineMat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uBeta;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormal), normalize(vViewDir))), 0.0, 1.0);
          // Feathered reduced-c Black Domain envelope: eliminates hard violet cone silhouette rim
          float edgeFeather = smoothstep(0.02, 0.36, ndv);
          float tirEdge = pow(1.0 - ndv, 2.8) * edgeFeather;
          float axialIn = smoothstep(0.0, 0.18, vUv.y);
          float axialOut = 1.0 - smoothstep(0.32, 1.0, vUv.y);
          float axial = axialIn * axialOut;
          float ripple = 0.78 + 0.22 * sin(vUv.y * 28.0 - uTime * (4.4 + uBeta * 2.4) + vUv.x * 12.566);
          // Pitch-black reduced-c interior (light-trapping black-domain trail)
          vec3 coreVoid = vec3(0.002, 0.004, 0.010);
          // Delicate chromatic TIR grazing dispersion: cyan-indigo -> deep violet
          vec3 dispCyan = vec3(0.20, 0.82, 1.18);
          vec3 dispViolet = vec3(0.34, 0.22, 0.86);
          vec3 causticEdge = mix(dispCyan, dispViolet, smoothstep(0.10, 0.85, vUv.y));
          vec3 col = mix(coreVoid, causticEdge * ripple * (0.95 + 0.30 * clamp(uBeta, 0.0, 1.5)), tirEdge * 1.15);
          float alpha = axial * edgeFeather * (0.54 * (1.0 - tirEdge * 0.45) + 0.46 * tirEdge);
          if (alpha < 0.006) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
        }
      `,
      uniforms: { uTime: { value: 0 }, uBeta: { value: 0.65 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const voidWake = new THREE.Mesh(voidGeo, this.deathLineMat);
    const rimGeo = new THREE.CylinderGeometry(0.028, 0.145, 1.24, 28, 1, true);
    rimGeo.rotateZ(Math.PI / 2);
    rimGeo.translate(-0.62, 0, 0);
    const voidRim = new THREE.Mesh(
      rimGeo,
      createWaveShellMaterial(new THREE.Color(0.24, 0.64, 1.08), 0.10),
    );
    this.deathLineGroup.add(voidWake, voidRim);
    // Seated flush into Halo's aft curvature-ring wake (zero gap behind fusion plume)
    this.deathLineGroup.position.set(-0.78, 0, 0);
    this.shipGroup.add(this.deathLineGroup);

    const rimKey = new THREE.PointLight("#8ad8ff", 1.85, 5.5);
    rimKey.position.set(1.2, 1.4, 1.6);
    const sternBounce = new THREE.PointLight("#ffb86c", 1.1, 4.5);
    sternBounce.position.set(-1.4, 0.5, -1.2);
    this.shipGroup.add(rimKey, sternBounce);

    this.shipGroup.position.y = 0.65;
    this.group.add(this.shipGroup);
  }

  update(beta: number, elapsed: number, dt: number): void {
    this.shipGroup.position.y = 0.65 + Math.sin(elapsed * 2.0) * 0.035;
    const isFtl = Math.abs(beta) >= 1;
    this.warpPhase += dt * (0.4 + Math.abs(beta));
    this.warpShellMat.uniforms.uBeta.value = beta;
    this.warpShellMat.uniforms.uWarpPhase.value = this.warpPhase;
    this.warpShellMat.uniforms.uFtlViolation.value = isFtl ? 1.0 : 0.0;
    this.necTorus.visible = isFtl;
    this.deathLineGroup.visible = Math.abs(beta) > 0.12;
    if (this.deathLineGroup.visible) {
      this.deathLineGroup.scale.set(0.55 + Math.min(1.8, Math.abs(beta) * 1.45), 1, 1);
      this.deathLineMat.uniforms.uTime.value = elapsed;
      this.deathLineMat.uniforms.uBeta.value = Math.abs(beta);
    }
    this.drivePlumeMat.uniforms.uTime.value = elapsed;

    const key = beta.toFixed(2);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const geo = this.solidMesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const theta = warpExpansionField(x, z, 1.15, 2.8, beta);
      const y = 1.25 * Math.tanh((theta * 0.42) / 1.25);
      pos.setY(i, y);
      if (y < 0) {
        this.cTmp.copy(this.cFlat).lerp(this.cContract, Math.min(1, -y * 1.35));
      } else {
        this.cTmp.copy(this.cFlat).lerp(this.cExpand, Math.min(1, y * 1.35));
      }
      col.setXYZ(i, this.cTmp.r, this.cTmp.g, this.cTmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    if (!isFtl) {
      (this.drivePlumeMat.uniforms.uCoreColor.value as THREE.Color).setRGB(0.55, 1.25, 1.75);
      for (const m of this.fieldRingsMat) m.color.setRGB(0.58, 1.18, 1.48);
    } else {
      (this.drivePlumeMat.uniforms.uCoreColor.value as THREE.Color).setRGB(1.65, 0.72, 0.32);
      for (const m of this.fieldRingsMat) m.color.setRGB(1.55, 0.68, 0.32);
    }
  }
}

