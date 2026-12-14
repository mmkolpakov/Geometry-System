/**
 * Modular 3D scientific scenes for Kontur v3.0 (Acts 04, 06, 07-Warp, 09, 10):
 *  - DropletQCDScene: Mirror-chrome teardrop + interactive 3D QCD Nuclear Pasta phases
 *  - PhotoidTimeScene: Relativistic photoid impactor + Lorentz-contracted wave cone + stellar response
 *  - WarpMetricOverlay: Real Alcubierre / Bobrick-Martire-Fuchs (2024) expansion-contraction grid
 *  - PocketUniverseScene: Morris-Thorne wormhole embedding + Mini-Universe 647
 *  - RedemptionCCCScene: Parametric Calabi-Yau quintic (z1^5 + z2^5 = 1) + Penrose CCC aeon rings
 */

import * as THREE from "three";
import {
  calabiYauQuinticPoint,
  computePhotoidImpact,
  evaluateNuclearPasta,
  morrisThorneEmbeddingZ,
  warpExpansionField,
  type NuclearPastaPhase,
} from "../domain/sagaPhysics";

export class DropletQCDScene {
  readonly group = new THREE.Group();
  private exteriorGroup = new THREE.Group();
  private pastaGroup = new THREE.Group();
  private dropletMesh: THREE.Mesh;
  private pastaMeshes: Record<NuclearPastaPhase, THREE.Group>;
  private lastPhase: NuclearPastaPhase | "" = "";

  constructor() {
    // 1) Mirror-chrome teardrop (LatheGeometry exact smooth droplet profile)
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI;
      // Smooth teardrop: rounded nose at y = -1.1, tapered tail at y = +1.45
      const r = Math.sin(t) * Math.pow(Math.sin(t * 0.5), 0.72) * 0.85;
      const y = -Math.cos(t) * 1.28 + 0.15;
      pts.push(new THREE.Vector2(Math.max(0.001, r), y));
    }
    const dropGeo = new THREE.LatheGeometry(pts, 64);
    dropGeo.rotateZ(-Math.PI / 2); // Orient nose toward +X
    const dropMat = new THREE.MeshStandardMaterial({
      color: "#d8e4f2",
      metalness: 0.96,
      roughness: 0.06,
      emissive: "#111b2c",
      emissiveIntensity: 0.35,
    });
    this.dropletMesh = new THREE.Mesh(dropGeo, dropMat);
    this.exteriorGroup.add(this.dropletMesh);

    // Subtle scientific reflection rim & strong-interaction lattice halo
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.012, 12, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.45,
      }),
    );
    halo.rotation.y = Math.PI / 2;
    this.exteriorGroup.add(halo);

    // Dual subtle studio rim lights so the chrome droplet reflects crisp scientific highlights
    const rimA = new THREE.PointLight("#e3b469", 4.5, 16);
    rimA.position.set(3.5, 2.5, 3.2);
    const rimB = new THREE.PointLight("#6ec4db", 4.2, 16);
    rimB.position.set(-3.2, -1.8, 3.4);
    this.exteriorGroup.add(rimA, rimB);

    // 2) Nuclear Pasta 3D phase geometries (gnocchi, spaghetti, lasagna, anti-lasagna, uniform-core)
    this.pastaMeshes = {
      gnocchi: this.buildGnocchi(),
      spaghetti: this.buildSpaghetti(),
      lasagna: this.buildLasagna(),
      "anti-lasagna": this.buildAntiLasagna(),
      "uniform-core": this.buildUniformCore(),
    };
    for (const g of Object.values(this.pastaMeshes)) {
      g.visible = false;
      this.pastaGroup.add(g);
    }

    // Bounding cubic simulation cell (fm-scale wireframe)
    const boxEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(2.8, 2.8, 2.8)),
      new THREE.LineBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.28,
      }),
    );
    this.pastaGroup.add(boxEdges);

    this.group.add(this.exteriorGroup, this.pastaGroup);
  }

  private pastaMat(color: string): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.32,
      metalness: 0.25,
      emissive: color,
      emissiveIntensity: 0.18,
    });
  }

  private buildGnocchi(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.SphereGeometry(0.24, 20, 14);
    const mat = this.pastaMat("#e3b469");
    for (const x of [-0.85, 0, 0.85]) {
      for (const y of [-0.85, 0, 0.85]) {
        for (const z of [-0.85, 0, 0.85]) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z);
          g.add(m);
        }
      }
    }
    return g;
  }

  private buildSpaghetti(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(0.18, 0.18, 2.6, 20);
    const mat = this.pastaMat("#d9985b");
    for (const x of [-0.82, 0, 0.82]) {
      for (const z of [-0.82, 0, 0.82]) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 0, z);
        g.add(m);
      }
    }
    return g;
  }

  private buildLasagna(): THREE.Group {
    const g = new THREE.Group();
    const geo = new THREE.BoxGeometry(2.55, 0.16, 2.55);
    const mat = this.pastaMat("#6ec4db");
    for (const y of [-0.95, -0.32, 0.32, 0.95]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(0, y, 0);
      g.add(m);
    }
    return g;
  }

  private buildAntiLasagna(): THREE.Group {
    const g = new THREE.Group();
    const mat = this.pastaMat("#7aa8e8");
    const bar = new THREE.BoxGeometry(2.55, 0.22, 0.38);
    const cross = new THREE.BoxGeometry(0.38, 0.22, 2.55);
    for (const y of [-0.75, 0, 0.75]) {
      for (const off of [-0.85, 0, 0.85]) {
        const b1 = new THREE.Mesh(bar, mat);
        b1.position.set(0, y, off);
        const b2 = new THREE.Mesh(cross, mat);
        b2.position.set(off, y, 0);
        g.add(b1, b2);
      }
    }
    return g;
  }

  private buildUniformCore(): THREE.Group {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.5, 2.5),
      new THREE.MeshStandardMaterial({
        color: "#a7c8f2",
        emissive: "#3b6ba8",
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.72,
        roughness: 0.2,
      }),
    );
    g.add(mesh);
    return g;
  }

  update(
    dt: number,
    elapsed: number,
    view: "exterior" | "pasta",
    logDensity: number,
  ): void {
    this.exteriorGroup.visible = view === "exterior";
    this.pastaGroup.visible = view === "pasta";
    if (view === "exterior") {
      this.dropletMesh.rotation.y += dt * 0.35;
      this.dropletMesh.position.y = Math.sin(elapsed * 1.4) * 0.08;
    } else {
      const st = evaluateNuclearPasta(logDensity);
      if (st.phase !== this.lastPhase) {
        for (const [k, g] of Object.entries(this.pastaMeshes)) {
          g.visible = k === st.phase;
        }
        this.lastPhase = st.phase;
      }
      this.pastaGroup.rotation.y += dt * 0.22;
      this.pastaGroup.rotation.x = 0.22;
    }
  }
}

export class PhotoidTimeScene {
  readonly group = new THREE.Group();
  private starMesh: THREE.Mesh;
  private photoidGroup = new THREE.Group();
  private wakeCone: THREE.Mesh;
  private shockShell: THREE.Mesh;
  private clockOuter: THREE.Mesh;
  private clockInner: THREE.Mesh;

  constructor(starMat: THREE.Material, coronaSprite: THREE.Sprite) {
    this.starMesh = new THREE.Mesh(new THREE.SphereGeometry(0.92, 40, 24), starMat);
    this.starMesh.add(coronaSprite);
    this.group.add(this.starMesh);

    // Expanding shock wave when E_k >= U_sun
    this.shockShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshBasicMaterial({
        color: "#ff9b54",
        wireframe: true,
        transparent: true,
        opacity: 0.35,
      }),
    );
    this.shockShell.visible = false;
    this.group.add(this.shockShell);

    // Incoming relativistic photoid + Lorentz-contracted radiation cone
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 12),
      new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    );
    this.wakeCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 2.8, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        wireframe: true,
      }),
    );
    this.wakeCone.rotation.z = Math.PI / 2;
    this.wakeCone.position.x = -1.45;
    this.photoidGroup.add(core, this.wakeCone);
    this.group.add(this.photoidGroup);

    // Visual twin-clock rings (outer cosmic clock vs dilated shipboard clock)
    this.clockOuter = new THREE.Mesh(
      new THREE.TorusGeometry(2.35, 0.015, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#e3b469",
        transparent: true,
        opacity: 0.36,
      }),
    );
    this.clockOuter.rotation.x = Math.PI / 2;
    this.clockInner = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.014, 10, 96),
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        transparent: true,
        opacity: 0.42,
      }),
    );
    this.clockInner.rotation.x = Math.PI / 2;
    this.group.add(this.clockOuter, this.clockInner);
  }

  update(elapsed: number, massExp: number, speedNines: number): void {
    const metrics = computePhotoidImpact(Math.pow(10, massExp), speedNines);
    // Cycle relativistic approach every 4.5s
    const cycle = (elapsed * 0.42) % 1;
    const xPos = -5.2 + cycle * 6.0;
    this.photoidGroup.position.set(xPos, 0, 0);

    // Narrow the relativistic beaming cone (~1/gamma, clamped for visual clarity)
    const beamWidth = Math.max(0.14, 1.15 / Math.pow(Math.log10(metrics.gamma + 1) + 1, 0.85));
    this.wakeCone.scale.set(beamWidth, 1, beamWidth);

    // Show stellar disruption shockwave after impact if kinetic energy approaches/exceeds U_sun
    const afterImpact = xPos > -0.3;
    const strength = Math.min(1, Math.log10(metrics.ratioToSunBinding * 100 + 1) / 3);
    this.shockShell.visible = afterImpact && strength > 0.15;
    if (this.shockShell.visible) {
      const expand = 1.0 + (xPos + 0.3) * (1.2 + strength * 1.4);
      this.shockShell.scale.setScalar(expand);
      (this.shockShell.material as THREE.MeshBasicMaterial).color.set(
        metrics.canUnbindSun ? "#ff7744" : "#e3b469",
      );
      (this.shockShell.material as THREE.MeshBasicMaterial).opacity = Math.max(
        0.04,
        0.48 - (xPos + 0.3) * 0.38,
      );
    }

    this.clockOuter.rotation.z = elapsed * 0.45;
    this.clockInner.rotation.z = elapsed * (0.45 / Math.min(30, metrics.gamma));
  }
}

export class WarpMetricOverlay {
  readonly group = new THREE.Group();
  private mesh: THREE.Mesh;
  private ship: THREE.Mesh;
  private lastKey = "";

  constructor() {
    const geo = new THREE.PlaneGeometry(5.6, 5.6, 56, 56);
    geo.rotateX(-Math.PI / 2);
    const colors = new Float32Array(geo.attributes.position.count * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        wireframe: true,
        transparent: true,
        opacity: 0.65,
      }),
    );
    this.group.add(this.mesh);

    this.ship = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.62, 16),
      new THREE.MeshStandardMaterial({
        color: "#e6ecf5",
        metalness: 0.7,
        roughness: 0.25,
      }),
    );
    this.ship.rotation.z = -Math.PI / 2;
    this.ship.position.y = 0.24;
    this.group.add(this.ship);
  }

  update(beta: number, elapsed: number): void {
    const key = beta.toFixed(2);
    this.ship.position.y = 0.22 + Math.sin(elapsed * 2.2) * 0.04;
    if (key === this.lastKey) return;
    this.lastKey = key;

    const geo = this.mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;
    const cContract = new THREE.Color("#6ec4db");
    const cFlat = new THREE.Color("#334663");
    const cExpand = new THREE.Color("#e3b469");
    const cTmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const theta = warpExpansionField(x, z, 1.15, 2.8, beta);
      const y = Math.max(-1.25, Math.min(1.25, theta * 0.42));
      pos.setY(i, y);
      if (y < 0) {
        cTmp.copy(cFlat).lerp(cContract, Math.min(1, -y * 1.3));
      } else {
        cTmp.copy(cFlat).lerp(cExpand, Math.min(1, y * 1.3));
      }
      col.setXYZ(i, cTmp.r, cTmp.g, cTmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}

export class PocketUniverseScene {
  readonly group = new THREE.Group();
  private throatMesh: THREE.Mesh;
  private pocketCore: THREE.Mesh;
  private matterStream: THREE.Points;
  private lastThroat = -1;

  constructor() {
    const geo = new THREE.BufferGeometry();
    this.throatMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: "#6ec4db",
        wireframe: true,
        transparent: true,
        opacity: 0.34,
      }),
    );
    this.group.add(this.throatMesh);

    // Self-contained Pocket Universe 647 glowing in the lower sheet
    this.pocketCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 32, 20),
      new THREE.MeshStandardMaterial({
        color: "#e3b469",
        emissive: "#8a5a18",
        emissiveIntensity: 0.65,
        roughness: 0.25,
      }),
    );
    this.pocketCore.position.y = -1.65;
    this.group.add(this.pocketCore);

    // Matter particles flowing through the throat
    const count = 220;
    const pts = new Float32Array(count * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    this.matterStream = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: "#f2d291",
        size: 0.06,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.group.add(this.matterStream);
    this.rebuildThroat(0.55);
  }

  private rebuildThroat(b0: number): void {
    const radialSegs = 28;
    const angSegs = 48;
    const rMax = 2.9;
    const verts: number[] = [];
    const indices: number[] = [];

    // Upper sheet (+z) and lower sheet (-z) joined smoothly at r = b0
    const rings = radialSegs * 2 + 1;
    for (let ir = 0; ir < rings; ir++) {
      const signed = (ir - radialSegs) / radialSegs; // -1 .. +1
      const t = Math.abs(signed);
      const r = b0 + (rMax - b0) * t * t;
      const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, b0);
      for (let ia = 0; ia <= angSegs; ia++) {
        const a = (ia / angSegs) * Math.PI * 2;
        verts.push(Math.cos(a) * r, y, Math.sin(a) * r);
      }
    }
    const stride = angSegs + 1;
    for (let ir = 0; ir < rings - 1; ir++) {
      for (let ia = 0; ia < angSegs; ia++) {
        const a = ir * stride + ia;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    this.throatMesh.geometry.dispose();
    this.throatMesh.geometry = geo;
  }

  update(elapsed: number, throatRadius: number, withdrawnPct: number): void {
    if (Math.abs(throatRadius - this.lastThroat) > 0.01) {
      this.lastThroat = throatRadius;
      this.rebuildThroat(throatRadius);
    }
    this.throatMesh.rotation.y = elapsed * 0.1;
    const scale = 0.65 + (withdrawnPct / 45) * 0.85;
    this.pocketCore.scale.setScalar(scale);
    this.pocketCore.rotation.y = elapsed * 0.4;

    const attr = this.matterStream.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    for (let i = 0; i < attr.count; i++) {
      const phase = ((i / attr.count) + elapsed * (0.08 + withdrawnPct * 0.004)) % 1;
      const signed = 1 - phase * 2; // top (+1) down through throat (0) to pocket (-1)
      const t = Math.abs(signed);
      const r = throatRadius + (2.7 - throatRadius) * t * t;
      const y = (signed >= 0 ? 1 : -1) * morrisThorneEmbeddingZ(r, throatRadius);
      const angle = i * 2.39996 + elapsed * 0.6 + phase * 3.0;
      attr.setXYZ(i, Math.cos(angle) * r, y, Math.sin(angle) * r);
    }
    attr.needsUpdate = true;
  }
}

export class RedemptionCCCScene {
  readonly group = new THREE.Group();
  private cyLines: THREE.LineSegments;
  private aeonRings: THREE.Mesh[] = [];
  private lastAlpha = -1;

  constructor() {
    this.cyLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: "#7ec8e3",
        transparent: true,
        opacity: 0.62,
      }),
    );
    this.group.add(this.cyLines);

    // Conformal Cyclic Cosmology (CCC) aeon crossover rings
    const ringColors = ["#e3b469", "#6ec4db", "#a89cf2", "#e3b469"];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.9 + i * 0.55, 0.014, 10, 96),
        new THREE.MeshBasicMaterial({
          color: ringColors[i],
          transparent: true,
          opacity: 0.34,
        }),
      );
      ring.rotation.x = Math.PI / 2 + (i - 1.5) * 0.14;
      this.group.add(ring);
      this.aeonRings.push(ring);
    }
    this.rebuildCalabiYau(0.55);
  }

  private rebuildCalabiYau(alpha: number): void {
    const n = 5;
    const uSteps = 7;
    const vSteps = 7;
    const verts: number[] = [];

    // Sample 10 symmetric Fermat quintic patches for crisp, fast interactive 60fps geometry
    for (let k1 = 0; k1 < n; k1++) {
      for (let k2 = 0; k2 < 2; k2++) {
        const grid: [number, number, number][][] = [];
        for (let iu = 0; iu <= uSteps; iu++) {
          const row: [number, number, number][] = [];
          const u = -0.85 + (iu / uSteps) * 1.7;
          for (let iv = 0; iv <= vSteps; iv++) {
            const v = (iv / vSteps) * (Math.PI / 2);
            const pt = calabiYauQuinticPoint(u, v, k1, (k1 + k2) % n, alpha, n);
            row.push([pt[0] * 1.15, pt[1] * 1.15, pt[2] * 1.15]);
          }
          grid.push(row);
        }
        for (let iu = 0; iu < uSteps; iu++) {
          for (let iv = 0; iv < vSteps; iv++) {
            const p00 = grid[iu][iv];
            const p10 = grid[iu + 1][iv];
            const p01 = grid[iu][iv + 1];
            verts.push(...p00, ...p10, ...p00, ...p01);
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    this.cyLines.geometry.dispose();
    this.cyLines.geometry = geo;
  }

  update(elapsed: number, cccProgress: number, alpha: number): void {
    if (Math.abs(alpha - this.lastAlpha) > 0.02) {
      this.lastAlpha = alpha;
      this.rebuildCalabiYau(alpha);
    }
    this.cyLines.rotation.y = elapsed * 0.24;
    this.cyLines.rotation.x = Math.sin(elapsed * 0.17) * 0.25;

    // Scale compactified manifold smoothly as dimensional cascade progresses -> conformal crossover
    const cyScale = Math.max(0.32, 1.15 - cccProgress * 0.72);
    this.cyLines.scale.setScalar(cyScale);

    for (let i = 0; i < this.aeonRings.length; i++) {
      const r = this.aeonRings[i];
      r.rotation.z = elapsed * (0.12 + i * 0.05) * (i % 2 === 0 ? 1 : -1);
      // Conformal rescaling pulse near crossover (cccProgress -> 1)
      const pulse = 0.75 + cccProgress * 0.55 + Math.sin(elapsed * 1.4 + i) * 0.04;
      r.scale.setScalar(pulse);
    }
  }
}
