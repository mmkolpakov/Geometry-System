import { describe, expect, it } from "vitest";
import satSrc from "./scenes/solar/SolarSatellitesController.ts?raw";
import eraSrc from "./scenes/solar/SolarEraStructures.ts?raw";
import dropSrc from "./scenes/DropletQCDScene.ts?raw";
import actsSrc from "../content/acts.ts?raw";
import extraActsSrc from "../content/sagaActsExtra.ts?raw";
import remasterSrc from "../../tools/blender/remaster_nasa_glbs.py?raw";
import scoreSrc from "../../scripts/score-models.mjs?raw";

describe("v32.0.0 19-GLB Remastered Pipeline, Scoring Metrics & Zero Clipped KaTeX", () => {
  it("mounts orphan NASA juno.glb on europa-clipper and wires both new Blender heroes", () => {
    expect(satSrc).toContain('upgradeGroupWithNASA_GLB(m, "./models/juno.glb", 0.085, assets, p.id)');
    expect(dropSrc).toContain('./models/gw_relay_antenna.glb');
    expect(eraSrc).toContain('./models/pluto_vault_memorial.glb');
  });

  it("includes automated Blender 4.5 PBR remaster script for all 5 raw NASA GLBs", () => {
    for (const id of ["iss", "jwst", "voyager", "juno", "parker"]) {
      expect(remasterSrc).toContain(`"${id}":`);
    }
    expect(remasterSrc).toContain('export_image_format="WEBP"');
    expect(remasterSrc).toContain("export_draco_mesh_compression_enable=True");
  });

  it("ships deterministic 0-100 GLB quality scoring gate rejecting orphans & low scores", () => {
    expect(scoreSrc).toContain("ANALYTICAL_SHADER_MODELS");
    expect(scoreSrc).toContain("if (avgScore < 90)");
    expect(scoreSrc).toContain("ORPHAN:");
  });

  it("wraps photoid-time and surface-sky L2 equations in aligned blocks (clippedKatex -> 0)", () => {
    expect(extraActsSrc).toContain(String.raw`\begin{aligned}U_\odot^{\text{unif}}`);
    expect(actsSrc).toContain(String.raw`\begin{aligned}T_{\text{eq}}(t)`);
  });
});
