/**
 * Book II-III Crisis/Deterrence Era (Space Elevators, GW Transmitter Array, Staircase Probe,
 * Gravity & Blue Space) and Bunker Era (4 Shadow Bunker City clusters + soft volumetric umbra cones
 * + Pluto Heritage Vault). All assemblies scale cleanly across Overview and 1:1 Physical views.
 */

import * as THREE from "three";
import { SYSTEM_BODIES } from "../../../domain/systems";
import type { ObservatoryState } from "../../../state/observatoryStore";
import {
  buildBunkerCity,
  buildGWTransmitter,
  buildPlutoVaultBeacon,
  buildSpaceElevators,
  buildStaircaseProbe,
} from "../../orbitalModels";
import { UMBRA_CONE_FRAGMENT, UMBRA_CONE_VERTEX } from "../../shaders";
import { buildGravityBlueSpacePair } from "../../spacecraftModels";
import type { EngineContext } from "../../types";
import { getPlanetVisualRadius, PLANET_VISUALS, solarScalePoint, type TargetEntry } from "./solarConfig";

export class SolarEraStructures {
  readonly crisisEarthElevators: {
    group: THREE.Group;
    climbers: THREE.Mesh[];
    topRadius: number;
  };
  readonly crisisGWArray: THREE.Group;
  readonly crisisSpaceGroup = new THREE.Group();
  readonly staircaseProbe: THREE.Group;
  readonly gravityBlueSpace: THREE.Group;

  readonly bunkerGroup = new THREE.Group();
  readonly bunkerJupiterRoot = new THREE.Group();
  readonly bunkerSaturnRoot = new THREE.Group();
  readonly bunkerUranusRoot = new THREE.Group();
  readonly bunkerNeptuneRoot = new THREE.Group();
  readonly plutoVaultGroup: THREE.Group;

  private readonly umbraCones = new Map<string, { mesh: THREE.Mesh; baseRadius: number }>();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();

  constructor(
    group: THREE.Group,
    earthInertialGroup: THREE.Group,
    plutoRoot: THREE.Group,
    ctx: EngineContext,
    targets: Map<string, TargetEntry>,
  ) {
    const { assets } = ctx;

    this.crisisEarthElevators = buildSpaceElevators(
      0.145,
      assets.metalNormalTex,
      "space-elevator",
    );
    this.crisisEarthElevators.group.visible = false;
    earthInertialGroup.add(this.crisisEarthElevators.group);
    targets.set("space-elevator", {
      object: earthInertialGroup,
      flyDist: (physical) => (physical ? 0.045 : 0.82),
      bias: "default",
    });

    this.crisisGWArray = buildGWTransmitter(
      assets.metalNormalTex,
      assets.envMap,
      "gw-earth",
    );
    this.crisisGWArray.scale.setScalar(0.18);
    this.crisisGWArray.position.set(0.24, 0.08, 0.1);
    this.crisisGWArray.visible = false;
    earthInertialGroup.add(this.crisisGWArray);
    targets.set("gw-earth", {
      object: this.crisisGWArray,
      flyDist: (physical) => (physical ? 0.032 : 0.58),
      bias: "default",
    });

    this.staircaseProbe = buildStaircaseProbe(
      assets.metalNormalTex,
      assets.envMap,
      "staircase-probe",
    );
    this.staircaseProbe.userData.baseAu = { x: 1.85, y: 1.35, z: 0.22 };
    this.crisisSpaceGroup.add(this.staircaseProbe);

    this.gravityBlueSpace = buildGravityBlueSpacePair(
      assets.metalNormalTex,
      assets.envMap,
      assets.hullPBR,
      "gravity-bluespace",
    );
    this.gravityBlueSpace.userData.baseAu = { x: -4.2, y: 5.8, z: -0.35 };
    this.crisisSpaceGroup.add(this.gravityBlueSpace);

    this.crisisSpaceGroup.visible = false;
    group.add(this.crisisSpaceGroup);
    targets.set("staircase-probe", {
      object: this.staircaseProbe,
      flyDist: (physical) => (physical ? 0.07 : 0.92),
      bias: "default",
    });
    targets.set("gravity-bluespace", {
      object: this.gravityBlueSpace,
      flyDist: (physical) => (physical ? 0.085 : 1.05),
      bias: "default",
    });

    const jupOffsets: [number, number, number][] = [
      [0, 0.12, 0],
      [-0.24, -0.09, 0.18],
      [0.24, -0.08, -0.16],
    ];
    for (let i = 0; i < 3; i++) {
      const city = buildBunkerCity(
        assets.metalNormalTex,
        assets.envMap,
        "bunker-jupiter",
        i === 0 ? "#ffd480" : "#80d8f8",
      );
      city.scale.setScalar(0.82);
      city.position.set(...jupOffsets[i]);
      this.bunkerJupiterRoot.add(city);
    }

    const haloCity = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "halo-city",
      "#9ce4ff",
    );
    haloCity.scale.setScalar(0.82);
    this.bunkerSaturnRoot.add(haloCity);

    const uranusCity = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "bunker-uranus",
      "#8ce8d8",
    );
    uranusCity.scale.setScalar(0.75);
    this.bunkerUranusRoot.add(uranusCity);

    const neptuneCity = buildBunkerCity(
      assets.metalNormalTex,
      assets.envMap,
      "bunker-neptune",
      "#8eb8ff",
    );
    neptuneCity.scale.setScalar(0.75);
    this.bunkerNeptuneRoot.add(neptuneCity);

    for (const [id, rad] of [
      ["jupiter", 0.34],
      ["saturn", 0.28],
      ["uranus", 0.20],
      ["neptune", 0.20],
    ] as const) {
      const coneGeo = new THREE.CylinderGeometry(0.12 * rad, rad * 1.02, 2.2, 24, 1, true);
      coneGeo.translate(0, 1.1, 0);
      coneGeo.rotateX(Math.PI / 2);
      const umbra = new THREE.Mesh(
        coneGeo,
        new THREE.ShaderMaterial({
          vertexShader: UMBRA_CONE_VERTEX,
          fragmentShader: UMBRA_CONE_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color("#0c2444") },
            uOpacity: { value: 0.42 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      this.umbraCones.set(id, { mesh: umbra, baseRadius: rad });
      this.bunkerGroup.add(umbra);
    }

    this.plutoVaultGroup = buildPlutoVaultBeacon(
      assets.metalNormalTex,
      assets.envMap,
      "pluto-vault",
    );
    this.plutoVaultGroup.position.set(0, 0.08, 0);
    plutoRoot.add(this.plutoVaultGroup);
    this.bunkerGroup.add(
      this.bunkerJupiterRoot,
      this.bunkerSaturnRoot,
      this.bunkerUranusRoot,
      this.bunkerNeptuneRoot,
    );
    this.bunkerGroup.visible = false;
    group.add(this.bunkerGroup);

    targets.set("bunker-jupiter", {
      object: this.bunkerJupiterRoot,
      flyDist: (physical) => (physical ? 0.068 : 0.95),
      bias: "bunker",
    });
    targets.set("halo-city", {
      object: this.bunkerSaturnRoot,
      flyDist: (physical) => (physical ? 0.068 : 0.95),
      bias: "bunker",
    });
    targets.set("bunker-uranus", {
      object: this.bunkerUranusRoot,
      flyDist: (physical) => (physical ? 0.055 : 0.85),
      bias: "bunker",
    });
    targets.set("bunker-neptune", {
      object: this.bunkerNeptuneRoot,
      flyDist: (physical) => (physical ? 0.055 : 0.85),
      bias: "bunker",
    });
    targets.set("pluto-vault", {
      object: this.plutoVaultGroup,
      flyDist: (physical) => (physical ? 0.032 : 0.5),
      bias: "pluto",
    });
  }

  update(
    dt: number,
    elapsed: number,
    physical: boolean,
    planetRoots: Map<string, THREE.Group>,
    state: ObservatoryState,
  ): void {
    const hasElevators =
      state.solarEra === "crisis-deterrence" || state.solarEra === "bunker-era";
    this.crisisEarthElevators.group.visible = hasElevators;
    this.crisisGWArray.visible = state.solarEra === "crisis-deterrence";

    if (this.crisisGWArray.visible) {
      const rotor = this.crisisGWArray.userData.rotor as THREE.Group | undefined;
      const ring = this.crisisGWArray.userData.waveRing as THREE.Mesh | undefined;
      if (rotor) rotor.rotation.z += dt * 1.4;
      if (ring) {
        const pulse = 1 + 0.35 * ((elapsed * 0.9) % 1);
        ring.scale.setScalar(pulse);
        (ring.material as THREE.MeshBasicMaterial).opacity =
          0.72 * (1 - ((elapsed * 0.9) % 1));
      }
    }

    this.crisisSpaceGroup.visible = state.solarEra === "crisis-deterrence";
    this.bunkerGroup.visible = state.solarEra === "bunker-era";
    this.plutoVaultGroup.visible = state.solarEra === "bunker-era";

    if (hasElevators) {
      const { climbers, topRadius } = this.crisisEarthElevators;
      for (let i = 0; i < climbers.length; i++) {
        const cyc = (elapsed * 0.28 + i * 0.33) % 1;
        const tri = 1 - Math.abs(cyc * 2 - 1);
        climbers[i].position.x = THREE.MathUtils.lerp(0.155, topRadius * 0.94, tri);
      }
    }

    if (state.solarEra === "crisis-deterrence") {
      const spAu = this.staircaseProbe.userData.baseAu as { x: number; y: number; z: number };
      solarScalePoint(spAu.x, spAu.y, spAu.z, physical, this.staircaseProbe.position);
      this.staircaseProbe.scale.setScalar(physical ? 0.08 : 1.0);
      this.staircaseProbe.lookAt(0, 0, 0);

      const gbAu = this.gravityBlueSpace.userData.baseAu as { x: number; y: number; z: number };
      solarScalePoint(gbAu.x, gbAu.y, gbAu.z, physical, this.gravityBlueSpace.position);
      this.gravityBlueSpace.scale.setScalar(physical ? 0.08 : 1.0);
      this.gravityBlueSpace.lookAt(0, 0, 0);
    }

    if (state.solarEra === "bunker-era") {
      const bunkerPlacements: [string, THREE.Group][] = [
        ["jupiter", this.bunkerJupiterRoot],
        ["saturn", this.bunkerSaturnRoot],
        ["uranus", this.bunkerUranusRoot],
        ["neptune", this.bunkerNeptuneRoot],
      ];
      for (const [id, root] of bunkerPlacements) {
        const planet = planetRoots.get(id);
        if (!planet) continue;
        const body = SYSTEM_BODIES.solar.find((b) => b.id === id);
        const baseR = PLANET_VISUALS[id]?.radius ?? 0.25;
        const propR = getPlanetVisualRadius(id, body?.radiusKm, baseR, physical);
        const relScale = propR / baseR;
        const overviewOffset =
          id === "saturn" ? 1.28 : id === "jupiter" ? 1.12 : id === "uranus" ? 0.82 : 0.78;
        const offset = physical
          ? id === "saturn"
            ? propR * 3.1
            : propR * 2.75
          : overviewOffset;

        this.tmpDir.copy(planet.position).normalize();
        root.position.copy(planet.position).addScaledVector(this.tmpDir, offset);
        root.scale.setScalar(physical ? relScale : 1.0);
        root.lookAt(planet.position);
        for (const ch of root.children) {
          const sp = ch.userData.spinner as THREE.Group | undefined;
          if (sp) sp.rotation.z += dt * 0.45;
        }

        const coneEntry = this.umbraCones.get(id);
        if (coneEntry) {
          coneEntry.mesh.position.copy(planet.position);
          coneEntry.mesh.lookAt(this.tmpPos.copy(planet.position).add(this.tmpDir));
          coneEntry.mesh.scale.set(
            relScale,
            relScale,
            physical ? relScale * 2.2 : 1.0,
          );
        }
      }

      this.plutoVaultGroup.position.set(0, physical ? 0.0085 : 0.08, 0);
      this.plutoVaultGroup.scale.setScalar(physical ? 0.106 : 0.72);
    }
  }

  getPickCandidates(): THREE.Object3D[] {
    return [
      this.crisisEarthElevators.group,
      this.crisisGWArray,
      this.staircaseProbe,
      this.gravityBlueSpace,
      this.bunkerJupiterRoot,
      this.bunkerSaturnRoot,
      this.bunkerUranusRoot,
      this.bunkerNeptuneRoot,
      this.plutoVaultGroup,
    ];
  }
}
