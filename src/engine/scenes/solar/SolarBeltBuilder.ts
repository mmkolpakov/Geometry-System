import * as THREE from "three";
import { COMET_SPECS, HILDA_SEMI_MAJOR_AU, MINOR_BODY_SPECS, PLUTINO_SEMI_MAJOR_AU, sampleMainBeltSemiMajorAu } from "../../../domain/systems";
import { hashIndex } from "../../../domain/random";
import { COMET_TAIL_FRAGMENT, COMET_TAIL_VERTEX } from "../../shaders/planetAtmoRings";
import { solarScalePoint, solarScaleRadius } from "./solarConfig";
import { GLSL_SAFE_MATH } from "../../shaders/common";
import { SYSTEM_BODIES, systemTrails, plutoTrailAu } from "../../../domain/systems";

export interface SolarBuilderInternals { [key: string]: any }
const COMET_ORBIT_STEPS = 256;

export function buildCometTailBatch(builder: SolarBuilderInternals, ionGeo: THREE.BufferGeometry, dustGeo: THREE.BufferGeometry): boolean {
    const baseMat = new THREE.ShaderMaterial({
      vertexShader: COMET_TAIL_VERTEX,
      fragmentShader: COMET_TAIL_FRAGMENT,
      uniforms: {
        uTime: builder.ctx.uGlobalTime,
        uColor: { value: new THREE.Color("#6fb7ff") },
        uOpacity: { value: 0.16 },
        uStreakFreq: { value: 5.5 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const patchedVertex = baseMat.vertexShader
      .replace(
        "varying vec2 vUv;",
        "attribute vec3 aColor;\nattribute float aOpacity;\nattribute float aStreak;\nvarying vec2 vUv;\nvarying vec3 vColor;\nvarying float vOpacity;\nvarying float vStreak;",
      )
      .replace("vUv = uv;", "vUv = uv;\n    vColor = aColor;\n    vOpacity = aOpacity;\n    vStreak = aStreak;");
    const patchedFragment = baseMat.fragmentShader
      .replace("uniform vec3 uColor;", "varying vec3 vColor;")
      .replace("uniform float uOpacity;", "varying float vOpacity;")
      .replace("uniform float uStreakFreq;", "varying float vStreak;")
      .replace(/uColor/g, "vColor")
      .replace(/uOpacity/g, "vOpacity")
      .replace(/uStreakFreq/g, "vStreak");
    if (
      !patchedVertex.includes("vOpacity = aOpacity;") ||
      !patchedFragment.includes("varying vec3 vColor;") ||
      !patchedFragment.includes("varying float vOpacity;") ||
      !patchedFragment.includes("varying float vStreak;") ||
      patchedFragment.includes("uColor") ||
      patchedFragment.includes("uOpacity") ||
      patchedFragment.includes("uStreakFreq")
    ) {
      baseMat.dispose();
      return false;
    }

    builder.cometTailTemplates = [
      {
        pos: new Float32Array((ionGeo.attributes.position as THREE.BufferAttribute).array),
        nor: new Float32Array((ionGeo.attributes.normal as THREE.BufferAttribute).array),
        vertCount: ionGeo.attributes.position.count,
        color: new THREE.Color("#6fb7ff"),
        streak: 5.5,
      },
      {
        pos: new Float32Array((dustGeo.attributes.position as THREE.BufferAttribute).array),
        nor: new Float32Array((dustGeo.attributes.normal as THREE.BufferAttribute).array),
        vertCount: dustGeo.attributes.position.count,
        color: new THREE.Color("#e8c9a0"),
        streak: 2.8,
      },
    ];

    builder.cometTailLayout = [];
    const indexArr: number[] = [];
    let vertTotal = 0;
    for (let i = 0; i < COMET_SPECS.length; i++) {
      for (let t = 0; t < 2; t++) {
        const tpl = builder.cometTailTemplates[t];
        const srcIndex = (t === 0 ? ionGeo : dustGeo).index;
        builder.cometTailLayout.push({ templateIndex: t, vertStart: vertTotal, vertCount: tpl.vertCount });
        if (srcIndex) {
          for (let k = 0; k < srcIndex.count; k++) indexArr.push(srcIndex.getX(k) + vertTotal);
        }
        vertTotal += tpl.vertCount;
      }
    }

    const uv = new Float32Array(vertTotal * 2);
    const col = new Float32Array(vertTotal * 3);
    const streak = new Float32Array(vertTotal);
    for (const slot of builder.cometTailLayout) {
      const tpl = builder.cometTailTemplates[slot.templateIndex];
      const srcUv = (slot.templateIndex === 0 ? ionGeo : dustGeo).attributes.uv as THREE.BufferAttribute;
      for (let v = 0; v < slot.vertCount; v++) {
        const o = slot.vertStart + v;
        uv[o * 2] = srcUv.getX(v);
        uv[o * 2 + 1] = srcUv.getY(v);
        col[o * 3] = tpl.color.r;
        col[o * 3 + 1] = tpl.color.g;
        col[o * 3 + 2] = tpl.color.b;
        streak[o] = tpl.streak;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(vertTotal * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(vertTotal * 3), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aOpacity", new THREE.BufferAttribute(new Float32Array(vertTotal), 1));
    geo.setAttribute("aStreak", new THREE.BufferAttribute(streak, 1));
    geo.setIndex(indexArr);

    baseMat.vertexShader = patchedVertex;
    baseMat.fragmentShader = patchedFragment;
    delete baseMat.uniforms.uColor;
    delete baseMat.uniforms.uOpacity;
    delete baseMat.uniforms.uStreakFreq;
    baseMat.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, baseMat);
    mesh.frustumCulled = false;
    builder.group.add(mesh);
    builder.cometTailBatch = mesh;
    return true;
  }

  /** Re-bakes every comet tail's world-space vertices/normals/opacity into the batched mesh. */
export function syncCometTailBatch(builder: SolarBuilderInternals): void {
    const batch = builder.cometTailBatch;
    if (!batch) return;
    const posAttr = batch.geometry.getAttribute("position") as THREE.BufferAttribute;
    const norAttr = batch.geometry.getAttribute("normal") as THREE.BufferAttribute;
    const opaAttr = batch.geometry.getAttribute("aOpacity") as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const nor = norAttr.array as Float32Array;
    const opa = opaAttr.array as Float32Array;
    const v = builder.tmpTailVec;
    for (const slot of builder.cometTailSlots) {
      const tpl = builder.cometTailTemplates[slot.templateIndex];
      // world = T(root.position) * S(root.scale) * R(carrier.quaternion) * S(carrier.scale)
      builder.tmpTailMat.compose(builder.tmpTailOrigin, slot.carrier.quaternion, slot.carrier.scale);
      builder.tmpTailMat2
        .makeScale(slot.root.scale.x, slot.root.scale.y, slot.root.scale.z)
        .setPosition(slot.root.position)
        .multiply(builder.tmpTailMat);
      builder.tmpTailNrm.getNormalMatrix(builder.tmpTailMat2);
      const opacity = (slot.carrier.userData.tailOpacity as number) ?? 0.16;
      for (let i = 0; i < tpl.vertCount; i++) {
        const src = i * 3;
        const dst = (slot.vertStart + i) * 3;
        v.set(tpl.pos[src], tpl.pos[src + 1], tpl.pos[src + 2]).applyMatrix4(builder.tmpTailMat2);
        pos[dst] = v.x;
        pos[dst + 1] = v.y;
        pos[dst + 2] = v.z;
        v.set(tpl.nor[src], tpl.nor[src + 1], tpl.nor[src + 2])
          .applyMatrix3(builder.tmpTailNrm)
          .normalize();
        nor[dst] = v.x;
        nor[dst + 1] = v.y;
        nor[dst + 2] = v.z;
        opa[slot.vertStart + i] = opacity;
      }
    }
    posAttr.needsUpdate = true;
    norAttr.needsUpdate = true;
    opaAttr.needsUpdate = true;
  }

export function buildCeresAndBelts(builder: SolarBuilderInternals): void {
    const { assets } = builder.ctx;
    builder.ceresMesh = new THREE.Mesh(
      assets.sphereLow,
      new THREE.MeshStandardMaterial({
        map: assets.mercuryTex,
        bumpMap: assets.rockyBumpTex,
        bumpScale: 0.02,
        roughness: 0.92,
      }),
    );
    builder.ceresMesh.scale.setScalar(0.052);
    builder.ceresMesh.userData = { bodyId: "ceres", baseRadius: 0.052 };
    builder.group.add(builder.ceresMesh);
    builder.targets.set("ceres", {
      object: builder.ceresMesh,
      flyDist: (physical: boolean) => (physical ? 0.024 : 0.42),
      bias: "default",
    });

    const beltGeo = new THREE.IcosahedronGeometry(1, 1);
    const bPos = beltGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const vz = bPos.getZ(i);
      const crater = 0.84 + 0.26 * Math.sin(vx * 5.2 + vy * 6.7) * Math.cos(vz * 4.9) + 0.1 * Math.sin(vz * 11.3);
      bPos.setXYZ(i, vx * crater * 1.15, vy * crater * 0.68, vz * crater * 0.92);
    }
    beltGeo.computeVertexNormals();

    for (const spec of MINOR_BODY_SPECS) {
      const m = new THREE.Mesh(
        beltGeo,
        new THREE.MeshStandardMaterial({
          color: spec.id === "vesta" ? "#b0a496" : "#808a94",
          bumpMap: assets.rockyBumpTex,
          bumpScale: 0.024,
          roughness: 0.92,
        }),
      );
      m.scale.setScalar(spec.id === "vesta" ? 0.036 : 0.034);
      m.userData = { bodyId: spec.id, baseRadius: 0.035 };
      builder.group.add(m);
      builder.minorBodyMeshes.set(spec.id, m);
      builder.targets.set(spec.id, {
        object: m,
        flyDist: (physical: boolean) => (physical ? 0.024 : 0.34),
        bias: "default",
      });
    }

    // 1. Main Asteroid Belt (1200 bodies on true 3D inclined elliptical Keplerian orbits respecting 4:1..2:1 Kirkwood gaps)
    const mainCount = 1200;
    const main = builder.createBelt(beltGeo, mainCount, 0.92, 0.10);
    const colTmp = new THREE.Color();
    for (let i = 0; i < mainCount; i++) {
      const h1 = hashIndex(i + 7, 1);
      const h2 = hashIndex(i + 7, 2);
      const h3 = hashIndex(i + 7, 3);
      const h4 = hashIndex(i + 7, 4);
      const h5 = hashIndex(i + 7, 5);
      const aAu = sampleMainBeltSemiMajorAu(h1);
      // Authentic Main Belt eccentricity (Rayleigh-like 0.02..0.20) & inclination (0..15 deg)
      const e = 0.02 + 0.18 * h4 * h4;
      const incRad = (0.015 + 0.245 * h3 * h3) * (i % 2 === 0 ? 1 : -1);
      main.elements.setXYZW(i, aAu, e, incRad, h5 * Math.PI * 2);
      main.motion.setXYZW(i, hashIndex(i + 7, 6) * Math.PI * 2,
        h2 * Math.PI * 2, (Math.PI * 2) / Math.pow(aAu, 1.5), 0.0028 + (i % 6) * 0.0008);
      // Spectral zoning: inner belt S-type silicate -> outer belt C-type carbonaceous + M-type metallic
      const outerMix = THREE.MathUtils.smoothstep(aAu, 2.35, 3.05);
      const ochre = 0.74 + h1 * 0.16;
      const amber = 0.56 + h1 * 0.13;
      const dust = 0.36 + h1 * 0.11;
      if (i % 12 === 0) {
        colTmp.setRGB(ochre * 1.02, amber * 1.02, dust * 0.98);
      } else if (h4 > outerMix) {
        colTmp.setRGB(ochre, amber, dust);
      } else {
        colTmp.setRGB(ochre * 0.82, amber * 0.82, dust * 0.84);
      }
      main.mesh.setColorAt(i, colTmp);
    }
    if (main.mesh.instanceColor) {
      main.mesh.instanceColor.needsUpdate = true;
    }
    builder.group.add(main.mesh);

    // 2. Hilda 3:2 Resonance Triangle (180 bodies at a ≈ 3.97 AU, corotating around Jupiter lambda + 2πk/3)
    const hildaCount = 180;
    builder.hildaBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#b69878", roughness: 0.90, metalness: 0.06 }),
      hildaCount,
    );
    builder.hildaBeltMesh.frustumCulled = false;
    for (let i = 0; i < hildaCount; i++) {
      const h1 = hashIndex(i + 251, 1);
      const h2 = hashIndex(i + 251, 2);
      const h3 = hashIndex(i + 251, 3);
      const vertexAngle = (i % 3) * ((Math.PI * 2) / 3);
      const relAngle = vertexAngle + (h1 + h2 - 1.0) * 0.42;
      const radialTri = HILDA_SEMI_MAJOR_AU * (1 - 0.16 * Math.cos(3 * relAngle)) + (h1 - 0.5) * 0.14;
      builder.hildaSeeds.push({
        aAu: radialTri,
        relAngle,
        yOff: (h3 - 0.5) * 0.34,
        scale: 0.0030 + (i % 5) * 0.0008,
      });
    }
    builder.group.add(builder.hildaBeltMesh);

    // 3. Jupiter Trojans at L4 (+60 deg) & L5 (-60 deg) Lagrange clouds (a ≈ 5.204 AU)
    const trojanCount = 260;
    builder.trojanBeltMesh = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshStandardMaterial({ color: "#9c8d7a", roughness: 0.9, metalness: 0.06 }),
      trojanCount,
    );
    builder.trojanBeltMesh.frustumCulled = false;
    for (let i = 0; i < trojanCount; i++) {
      const h1 = hashIndex(i + 401, 1);
      const h2 = hashIndex(i + 401, 2);
      const h3 = hashIndex(i + 401, 3);
      const branch = i % 2 === 0 ? Math.PI / 3 : -Math.PI / 3;
      const lSpread = (h1 + h2 - 1.0) * 0.28;
      builder.trojanSeeds.push({
        aAu: 5.204 + (h2 - 0.5) * 0.30,
        lAngleOffset: branch + lSpread,
        libAmp: 0.08 + hashIndex(i + 401, 4) * 0.11,
        libPhase: hashIndex(i + 401, 5) * Math.PI * 2,
        yOff: (h3 - 0.5) * 0.38,
        scale: 0.011 + (i % 5) * 0.003,
      });
    }
    builder.group.add(builder.trojanBeltMesh);

    // 4. Structured 3-Zone Kuiper Belt: 25% Plutinos (39.4 AU), 55% Classical Cubewanos (42-47.8 AU), 20% Scattered Disk (48-70 AU)
    const kuiperCount = 620;
    const kuiper = builder.createBelt(beltGeo, kuiperCount, 0.65, 0.08);
    for (let i = 0; i < kuiperCount; i++) {
      const h1 = hashIndex(i + 101, 11);
      const h2 = hashIndex(i + 101, 12);
      const h3 = hashIndex(i + 101, 13);
      let aAu: number;
      let yAmp = 0.68;
      if (i < 155) {
        aAu = PLUTINO_SEMI_MAJOR_AU + (h1 - 0.5) * 1.4;
        yAmp = 0.95;
        colTmp.setRGB(0.62, 0.78, 0.92);
      } else if (i < 496) {
        aAu = Math.sqrt(42.0 * 42.0 + h1 * (47.8 * 47.8 - 42.0 * 42.0));
        yAmp = 0.45;
        colTmp.setRGB(0.56, 0.72, 0.88);
      } else {
        aAu = 48.0 + h1 * 22.0;
        yAmp = 1.45;
        colTmp.setRGB(0.76, 0.68, 0.62);
      }
      const h4 = hashIndex(i + 101, 14);
      const h5 = hashIndex(i + 101, 15);
      const eK = i < 155 ? 0.12 + h4 * 0.16 : i < 496 ? 0.02 + h4 * 0.08 : 0.18 + h4 * 0.24;
      const incK = (yAmp * 0.18) * (0.2 + 0.8 * h3) * (i % 2 === 0 ? 1 : -1);
      kuiper.elements.setXYZW(i, aAu, eK, incK, h5 * Math.PI * 2);
      kuiper.motion.setXYZW(i, hashIndex(i + 101, 16) * Math.PI * 2,
        h2 * Math.PI * 2, (Math.PI * 2) / Math.pow(aAu, 1.5), 0.0040 + (i % 5) * 0.0011);
      kuiper.mesh.setColorAt(i, colTmp);
    }
    if (kuiper.mesh.instanceColor) {
      kuiper.mesh.instanceColor.needsUpdate = true;
    }
    builder.group.add(kuiper.mesh);

    // Real Eccentric Comets (flaring outward from coma root y=0 toward tail tip y=1)
    const ionTailGeo = new THREE.CylinderGeometry(0.022, 0.004, 1.0, 12, 1, true);
    ionTailGeo.translate(0, 0.5, 0);
    const dustTailGeo = new THREE.CylinderGeometry(0.042, 0.006, 0.80, 12, 1, true);
    dustTailGeo.translate(0, 0.40, 0);
    const tailsBatched = builder.buildCometTailBatch(ionTailGeo, dustTailGeo);

    for (const spec of COMET_SPECS) {
      const root = new THREE.Group();
      root.userData = { bodyId: spec.id };

      const coma = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: assets.coronaTex,
          color: new THREE.Color(0.52, 0.96, 1.45),
          transparent: true,
          opacity: 0.36,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      coma.scale.setScalar(0.09);

      // Batched tails render from ONE mesh: lightweight Object3D transform carriers hold only
      // quaternion/scale/tailOpacity, so the 8 per-comet ShaderMaterial meshes are never allocated.
      let ionTail: THREE.Object3D;
      let dustTail: THREE.Object3D;
      if (tailsBatched) {
        ionTail = new THREE.Object3D();
        dustTail = new THREE.Object3D();
      } else {
        ionTail = new THREE.Mesh(
          ionTailGeo,
          new THREE.ShaderMaterial({
            vertexShader: COMET_TAIL_VERTEX,
            fragmentShader: COMET_TAIL_FRAGMENT,
            uniforms: {
              uTime: builder.ctx.uGlobalTime,
              uColor: { value: new THREE.Color("#6fb7ff") },
              uOpacity: { value: 0.16 },
              uStreakFreq: { value: 5.5 },
            },
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        dustTail = new THREE.Mesh(
          dustTailGeo,
          new THREE.ShaderMaterial({
            vertexShader: COMET_TAIL_VERTEX,
            fragmentShader: COMET_TAIL_FRAGMENT,
            uniforms: {
              uTime: builder.ctx.uGlobalTime,
              uColor: { value: new THREE.Color("#e8c9a0") },
              uOpacity: { value: 0.11 },
              uStreakFreq: { value: 2.8 },
            },
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
      }
      root.add(coma);
      if (tailsBatched) {
        // Tails are drawn by the single batched mesh; the carriers stay as pure transform holders
        for (const [carrier, templateIndex] of [
          [ionTail, 0],
          [dustTail, 1],
        ] as const) {
          const layout = builder.cometTailLayout[builder.cometTailSlots.length];
          builder.cometTailSlots.push({
            carrier,
            root,
            templateIndex,
            vertStart: layout?.vertStart ?? 0,
          });
        }
      } else {
        root.add(ionTail, dustTail);
      }
      builder.group.add(root);
      // Carriers quack like the legacy tail meshes for every consumer (quaternion/scale/userData;
      // `.material instanceof ShaderMaterial` guards simply skip on Object3D).
      builder.cometGroups.set(spec.id, {
        root,
        ionTail: ionTail as THREE.Mesh,
        dustTail: dustTail as THREE.Mesh,
        coma,
        spec,
      });
      builder.targets.set(spec.id, {
        object: root,
      flyDist: (physical: boolean) => (physical ? 0.045 : 0.65),
        bias: "default",
      });

    }

    // One instanced draw for all comet nuclei (identical geometry + HDR emissive colour)
    const nuclei = new THREE.InstancedMesh(
      beltGeo,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.42, 1.65) }),
      COMET_SPECS.length,
    );
    nuclei.frustumCulled = false;
    nuclei.userData = { instancedBodyIds: COMET_SPECS.map((s) => s.id) };
    // Park every instance at zero scale until the first updatePositions() places the comets
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < COMET_SPECS.length; i++) nuclei.setMatrixAt(i, zero);
    nuclei.instanceMatrix.needsUpdate = true;
    builder.group.add(nuclei);
    builder.cometNuclei = nuclei;

    // One batched draw for all comet orbit loops (shared vertex-coloured material)
    const cometSegs = COMET_ORBIT_STEPS;
    const cometGeo = new THREE.BufferGeometry();
    cometGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(COMET_SPECS.length * cometSegs * 2 * 3), 3),
    );
    cometGeo.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(COMET_SPECS.length * cometSegs * 2 * 3), 3),
    );
    const cometBatch = new THREE.LineSegments(
      cometGeo,
      new THREE.LineBasicMaterial({
        color: 0xffffff,
        vertexColors: true,
        transparent: true,
        opacity: 0.15,
      }),
    );
    cometBatch.frustumCulled = false;
    cometBatch.visible = builder.secondaryOrbitsVisible;
    builder.group.add(cometBatch);
    builder.cometOrbitBatch = cometBatch;
  }


export function createBelt(builder: SolarBuilderInternals, template: THREE.BufferGeometry, count: number, roughness: number, metalness: number) {
    const geometry = template.clone();
    const elements = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const motion = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    geometry.setAttribute("aOrb1", elements);
    geometry.setAttribute("aOrb2", motion);
    const material = new THREE.MeshStandardMaterial({ roughness, metalness });
    material.customProgramCacheKey = () => "solar-kepler-belt";
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, builder.beltUniforms);
      shader.vertexShader = /* glsl */ `
        attribute vec4 aOrb1; // semi-major axis, eccentricity, inclination, ascending node
        attribute vec4 aOrb2; // argument of periapsis, initial anomaly, mean motion, scale
        uniform float uDeltaYr;
        uniform float uPhysical;
        uniform vec4 uScaleLaw;
        const vec3 beltAspect = vec3(1.0, 0.72, 1.15);
        mat2 beltRotation(float angle) {
          float c = cos(angle), s = sin(angle);
          return mat2(c, s, -s, c);
        }
        vec3 beltCenter() {
          float e = aOrb1.y;
          float M = aOrb2.y + uDeltaYr * aOrb2.z;
          float E = M + e * sin(M) + 0.5 * e * e * sin(2.0 * M);
          vec2 orbit = aOrb1.x * vec2(cos(E) - e, sqrt(max(0.01, 1.0 - e * e)) * sin(E));
          vec2 peri = beltRotation(aOrb2.x) * orbit;
          vec2 ecl = beltRotation(aOrb1.w) * vec2(peri.x, peri.y * cos(aOrb1.z));
          // solarScalePoint: Y up, negative ecliptic Y along scene Z.
          vec3 pointAu = vec3(ecl.x, peri.y * sin(aOrb1.z), -ecl.y);
          float r = length(pointAu);
          if (r <= 1e-6) return vec3(0.0);
          float radius = uPhysical > 0.5 ? r * uScaleLaw.x
            : uScaleLaw.y + uScaleLaw.z * log(1.0 + r * uScaleLaw.w);
          return pointAu * (radius / r);
        }
      ` + shader.vertexShader
        .replace("#include <beginnormal_vertex>", /* glsl */ `
          #include <beginnormal_vertex>
          mat2 beltSpin = beltRotation(uDeltaYr * 0.4 + aOrb2.y);
          objectNormal /= beltAspect;
          objectNormal.yz = beltSpin * objectNormal.yz;
        `)
        .replace("#include <begin_vertex>", /* glsl */ `
          #include <begin_vertex>
          transformed *= beltAspect * aOrb2.w * (uPhysical > 0.5 ? 0.22 : 1.0);
          transformed.yz = beltSpin * transformed.yz;
          transformed += beltCenter();
        `);
    };
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false; // orbital centers are not in the CPU bounding sphere
    return { mesh, elements, motion };
  }

export function layoutTrojans(builder: SolarBuilderInternals, physical: boolean, jupAngle: number, deltaYr = 0): void {
    const scaleFactor = physical ? 0.22 : 1.0;
    const d = builder.dummy;
    // Authentic ~148-yr libration cycle around Jupiter L4/L5 Lagrange equilibria
    const libOmega = (Math.PI * 2) / 148;
    if (builder.trojanBeltMesh && builder.trojanSeeds.length > 0) {
      for (let i = 0; i < builder.trojanSeeds.length; i++) {
        const s = builder.trojanSeeds[i];
        const lib = s.libAmp * Math.sin(deltaYr * libOmega + s.libPhase);
        const rVis = solarScaleRadius(s.aAu + lib * 0.22, physical);
        const a = jupAngle + s.lAngleOffset + lib;
        d.position.set(Math.cos(a) * rVis, s.yOff * scaleFactor, -Math.sin(a) * rVis);
        d.rotation.set(i * 0.4, a, i * 0.25);
        d.scale.set(s.scale * scaleFactor, s.scale * 0.76 * scaleFactor, s.scale * 1.1 * scaleFactor);
        d.updateMatrix();
        builder.trojanBeltMesh.setMatrixAt(i, d.matrix);
      }
      builder.trojanBeltMesh.instanceMatrix.needsUpdate = true;
    }
    if (builder.hildaBeltMesh && builder.hildaSeeds.length > 0) {
      for (let i = 0; i < builder.hildaSeeds.length; i++) {
        const s = builder.hildaSeeds[i];
        const rVis = solarScaleRadius(s.aAu, physical);
        const a = jupAngle + s.relAngle;
        d.position.set(Math.cos(a) * rVis, s.yOff * scaleFactor, -Math.sin(a) * rVis);
        d.rotation.set(i * 0.35, a, i * 0.2);
        d.scale.set(s.scale * scaleFactor, s.scale * 0.74 * scaleFactor, s.scale * 1.12 * scaleFactor);
        d.updateMatrix();
        builder.hildaBeltMesh.setMatrixAt(i, d.matrix);
      }
      builder.hildaBeltMesh.instanceMatrix.needsUpdate = true;
    }
  }


export function rebuildSolarOrbitBatch(builder: SolarBuilderInternals, physical: boolean): void {
    const pTmp = new THREE.Vector3();
    const entries: {
      id: string;
      points: THREE.Vector3[];
      color: THREE.Color;
      opacity: number;
    }[] = [];
    for (const trail of systemTrails("solar")) {
      const pts = trail.points.map((p) =>
        solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
      );
      if (pts.length > 1) pts[pts.length - 1].copy(pts[0]);
      const body = SYSTEM_BODIES.solar.find((b) => b.id === trail.id);
      entries.push({
        id: trail.id,
        points: pts,
        color: new THREE.Color(body?.color ?? "#8ca4c8"),
        opacity: trail.id === "earth" ? 0.22 : 0.09,
      });
    }
    const plutoPts = plutoTrailAu().map((p) =>
      solarScalePoint(p.x, p.y, p.z, physical, pTmp).clone(),
    );
    if (plutoPts.length > 1) plutoPts[plutoPts.length - 1].copy(plutoPts[0]);
    entries.push({
      id: "pluto",
      points: plutoPts,
      color: new THREE.Color("#c5a98b"),
      opacity: 0.15,
    });

    let segTotal = 0;
    for (const e of entries) segTotal += Math.max(0, e.points.length - 1);
    const vertTotal = segTotal * 2;
    const pos = new Float32Array(vertTotal * 3);
    const col = new Float32Array(vertTotal * 3);
    const opa = new Float32Array(vertTotal);
    const lineIdx = new Float32Array(vertTotal);
    builder.solarOrbitHeadIndex.clear();
    builder.solarOrbitHeads = entries.map(() => new THREE.Vector3());

    let v = 0;
    entries.forEach((e, li) => {
      builder.solarOrbitHeadIndex.set(e.id, li);
      for (let i = 0; i < e.points.length - 1; i++) {
        const a = e.points[i];
        const b = e.points[i + 1];
        const w = v * 3;
        pos[w] = a.x;
        pos[w + 1] = a.y;
        pos[w + 2] = a.z;
        pos[w + 3] = b.x;
        pos[w + 4] = b.y;
        pos[w + 5] = b.z;
        col[w] = e.color.r;
        col[w + 1] = e.color.g;
        col[w + 2] = e.color.b;
        col[w + 3] = e.color.r;
        col[w + 4] = e.color.g;
        col[w + 5] = e.color.b;
        opa[v] = e.opacity;
        opa[v + 1] = e.opacity;
        lineIdx[v] = li;
        lineIdx[v + 1] = li;
        v += 2;
      }
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aOpacity", new THREE.BufferAttribute(opa, 1));
    geo.setAttribute("aLine", new THREE.BufferAttribute(lineIdx, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aOpacity;
        attribute float aLine;
        uniform vec3 uHeads[${entries.length}];
        varying vec3 vLocalPos;
        varying vec3 vColor;
        varying float vOpacity;
        varying vec3 vHeadPos;
        varying float vViewDist;
        void main() {
          vLocalPos = position;
          vColor = aColor;
          vOpacity = aOpacity;
          vHeadPos = uHeads[int(aLine + 0.5)];
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewDist = length(mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uGlobalFade;
        varying vec3 vLocalPos;
        varying vec3 vColor;
        varying float vOpacity;
        varying vec3 vHeadPos;
        varying float vViewDist;

        ${GLSL_SAFE_MATH}

        void main() {
          float phaseGain = 1.0;
          if (dot(vHeadPos, vHeadPos) > 1e-6) {
            vec3 h = safeNormalize(vHeadPos, vec3(1.0, 0.0, 0.0));
            vec3 p = safeNormalize(vLocalPos, vec3(1.0, 0.0, 0.0));
            float d = dot(p, h);
            float side = h.x * p.z - h.z * p.x;
            // Bright leading 3D orbital arc + soft trailing tail (works across inclined orbits)
            phaseGain = 0.28 + 0.72 * smoothstep(-0.92, 0.96, d) + 0.16 * max(0.0, side);
          }
          float depthGain = mix(1.12, 0.56, smoothstep(8.0, 58.0, vViewDist));
          float alpha = clamp(vOpacity * phaseGain * depthGain, 0.04, 0.92) * uGlobalFade;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      uniforms: {
        uHeads: { value: builder.solarOrbitHeads },
        uGlobalFade: { value: builder.orbitOpacityFactor ?? 1.0 },
      },
      transparent: true,
      depthWrite: false,
    });

    if (builder.solarOrbitBatch) {
      builder.group.remove(builder.solarOrbitBatch);
      builder.solarOrbitBatch.geometry.dispose();
      (builder.solarOrbitBatch.material as THREE.Material).dispose();
    }
    const batch = new THREE.LineSegments(geo, mat);
    batch.frustumCulled = false;
    batch.visible = builder.orbitsVisible;
    builder.group.add(batch);
    builder.solarOrbitBatch = batch;
  }

