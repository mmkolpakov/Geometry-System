import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  createRegisteredShaderMaterial,
  createRadialPsfPointsMaterial,
  getRegisteredShaderSpecs,
  registerShaderSpec,
  syncRadialPsfViewport,
} from "./materialRegistry";

describe("material registry", () => {
  it("deduplicates shader spec registration", () => {
    const id = "test.registry.dedup";
    registerShaderSpec(id, { vertexShader: "void main(){}", fragmentShader: "void main(){}" });
    registerShaderSpec(id, { vertexShader: "changed", fragmentShader: "changed" });
    expect(getRegisteredShaderSpecs().get(id)?.vertexShader).toBe("void main(){}");
  });

  it("clones uniforms for every material instance", () => {
    const id = "test.registry.uniforms";
    registerShaderSpec(id, {
      vertexShader: "void main(){}",
      fragmentShader: "void main(){}",
      uniforms: { uColor: { value: new THREE.Color("#123456") } },
    });
    const first = createRegisteredShaderMaterial(id);
    const second = createRegisteredShaderMaterial(id);
    first.uniforms.uColor.value.set("#ffffff");
    expect(second.uniforms.uColor.value.getHexString()).toBe("123456");
    first.dispose();
    second.dispose();
  });

  it("forwards shader defines from specs, material params, and call params", () => {
    const id = "test.registry.defines";
    registerShaderSpec(id, {
      vertexShader: "void main(){}",
      fragmentShader: "void main(){}",
      defines: { SPEC_DEFINE: 1 },
      materialParams: { defines: { MATERIAL_DEFINE: "material" } },
    });
    const material = createRegisteredShaderMaterial(id, {}, { defines: { PARAM_DEFINE: 2 } });
    expect(material.defines).toEqual({
      SPEC_DEFINE: 1,
      MATERIAL_DEFINE: "material",
      PARAM_DEFINE: 2,
    });
    material.dispose();
  });

  it("syncs the shared radial PSF viewport uniforms for live materials", () => {
    const material = createRadialPsfPointsMaterial();
    syncRadialPsfViewport(2160, 1);
    expect(material.uniforms.uViewportScale.value).toBe(1080);
    expect(material.uniforms.uPixelRatio.value).toBe(1);
    material.dispose();
  });

  it("applies output color-space conversion in the radial PSF fragment", () => {
    const spec = getRegisteredShaderSpecs().get("radialPsfPoints");
    expect(spec?.fragmentShader).toContain("#include <colorspace_fragment>");
  });

  it("creates radial PSF defaults with mutable material properties and disposal", () => {
    const material = createRadialPsfPointsMaterial();
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.blending).toBe(THREE.NormalBlending);
    expect(material.size).toBe(1);
    expect(material.opacity).toBe(1);
    material.size = 0.25;
    material.opacity = 0.42;
    material.color = new THREE.Color("#ff8800");
    material.sizeAttenuation = false;
    expect(material.uniforms.uSize.value).toBe(0.25);
    expect(material.uniforms.uOpacity.value).toBe(0.42);
    expect((material.color as THREE.Color).getHexString()).toBe("ff8800");
    expect(material.sizeAttenuation).toBe(false);
    material.dispose();
    expect(material.dispose).toBeTypeOf("function");
  });

  it("uses a shader material for every radial point material", () => {
    const material = createRadialPsfPointsMaterial();
    expect(material).toBeInstanceOf(THREE.ShaderMaterial);
    expect(material).not.toBeInstanceOf(THREE.PointsMaterial);
    material.dispose();
  });
});
