import { build } from "vite";
import { readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";

const root = resolve(new URL("..", import.meta.url).pathname);
const shaderDir = join(root, "src/engine/shaders");
const shaderFiles = readdirSync(shaderDir).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"));
const entryPath = join(root, ".shader-audit-entry.ts");
const imports = `import * as THREE from "three";\nglobalThis.__EPHEMERIS_THREE__ = THREE;\n` + shaderFiles.map((file, index) => `import * as m${index} from ${JSON.stringify(join(shaderDir, file))};`).join("\n");
const moduleMap = shaderFiles.map((file, index) => `${JSON.stringify(file)}: m${index}`).join(",\n");
writeFileSync(entryPath, `${imports}\nglobalThis.__EPHEMERIS_SHADER_MODULES__ = {${moduleMap}};`);
let bundle;
try {
  const result = await build({
    configFile: false,
    build: {
      write: false,
      minify: false,
      rollupOptions: {
        input: entryPath,
        output: { format: "iife", name: "EphemerisShaderAudit" },
      },
    },
  });
  bundle = result.output[0].code;
} finally {
  unlinkSync(entryPath);
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1, height: 1 } });
  await page.setContent(`<!doctype html><canvas id="c"></canvas><script>${bundle}</script>`);
  const result = await page.evaluate(async () => {
    const THREE = globalThis.__EPHEMERIS_THREE__;
    if (!THREE) throw new Error("Three.js could not be loaded for the WebGL2 shader gate");
    const modules = globalThis.__EPHEMERIS_SHADER_MODULES__;
    const pairs = [];
    for (const [file, module] of Object.entries(modules)) {
      for (const [name, vertexShader] of Object.entries(module)) {
        if (!name.endsWith("_VERTEX") || typeof vertexShader !== "string") continue;
        const fragmentShader = module[name.replace(/_VERTEX$/, "_FRAGMENT")];
        if (typeof fragmentShader !== "string") continue;
        const defines =
          name === "GARGANTUA_RAYMARCH_VERTEX"
            ? { ...modules["blackHole.ts"].GARGANTUA_DEFAULT_DEFINES }
            : undefined;
        pairs.push({ id: `${file}:${name}`, vertexShader, fragmentShader, defines });
      }
    }
    const registry = modules["materialRegistry.ts"];
    if (!registry?.getRegisteredShaderSpecs) throw new Error("materialRegistry.ts missing getRegisteredShaderSpecs");
    for (const [id, spec] of registry.getRegisteredShaderSpecs()) {
      pairs.push({ id: `registry:${id}`, vertexShader: spec.vertexShader, fragmentShader: spec.fragmentShader, defines: spec.defines });
    }
    const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const psfVariants = [
      { id: "psf:default", opts: {} },
      { id: "psf:vertexColors", opts: { vertexColors: true } },
      { id: "psf:map", opts: { map: dummyTex } },
      { id: "psf:vertexColors+map", opts: { vertexColors: true, map: dummyTex, alphaTest: 0.05 } },
    ];
    const canvas = document.querySelector("#c");
    const gl = canvas.getContext("webgl2", { antialias: false });
    if (!gl) throw new Error("WebGL2 context unavailable in headless Chromium");
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false });
    renderer.setSize(1, 1, false);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.z = 3;
    const failures = [];
    for (const variant of psfVariants) {
      const errors = [];
      const originalError = console.error;
      console.error = (...args) => errors.push(args.join(" "));
      const material = registry.createRadialPsfPointsMaterial(variant.opts);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute([1, 1, 1], 3));
      const scene = new THREE.Scene();
      scene.add(new THREE.Points(geometry, material));
      try {
        renderer.compile(scene, camera);
        renderer.render(scene, camera);
        const props = renderer.properties.get(material);
        const prog = props?.currentProgram ?? props?.program;
        const linked = Boolean(prog?.program && gl.getProgramParameter(prog.program, gl.LINK_STATUS));
        if (!linked || prog?.diagnostics?.runnable === false || errors.length) {
          failures.push({ id: variant.id, error: errors.join("\n") || "program did not link" });
        }
      } catch (error) {
        failures.push({ id: variant.id, error: String(error) });
      } finally {
        console.error = originalError;
        geometry.dispose();
        material.dispose();
      }
    }
    dummyTex.dispose();
    for (const pair of pairs) {
      const errors = [];
      const originalError = console.error;
      console.error = (...args) => errors.push(args.join(" "));
      const material = new THREE.ShaderMaterial({
        vertexShader: pair.vertexShader,
        fragmentShader: pair.fragmentShader,
        defines: pair.defines ? { ...pair.defines } : undefined,
        transparent: true,
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0, 0.5, 0], 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
      const scene = new THREE.Scene();
      const usesInstancing = /\binstanceMatrix\b/.test(pair.vertexShader);
      const mesh = usesInstancing ? new THREE.InstancedMesh(geometry, material, 1) : new THREE.Mesh(geometry, material);
      if (usesInstancing) {
        mesh.setMatrixAt(0, new THREE.Matrix4());
        mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      }
      scene.add(mesh);
      try {
        renderer.compile(scene, camera);
        renderer.render(scene, camera);
        const props = renderer.properties.get(material);
        const prog = props?.currentProgram ?? props?.program;
        const linked = Boolean(prog?.program && gl.getProgramParameter(prog.program, gl.LINK_STATUS));
        if (!linked || prog?.diagnostics?.runnable === false || errors.length) {
          failures.push({ id: pair.id, error: errors.join("\n") || "program did not link" });
        }
      } catch (error) {
        failures.push({ id: pair.id, error: String(error) });
      } finally {
        console.error = originalError;
        geometry.dispose();
        material.dispose();
      }
    }
    renderer.dispose();
    return { count: pairs.length + psfVariants.length, failures };
  });
  console.log(`Compiled shader pairs: ${result.count}`);
  if (result.failures.length) {
    for (const failure of result.failures) console.error(`${failure.id}: ${failure.error}`);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
