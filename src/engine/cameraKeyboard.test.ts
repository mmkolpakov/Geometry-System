import { describe, expect, it } from "vitest";
import { keyboardCameraDelta } from "./cameraRig";

describe("keyboard camera controls", () => {
  it("maps orbit arrows to small spherical deltas", () => {
    expect(keyboardCameraDelta("ArrowLeft")).toEqual({ theta: -0.12, phi: 0, zoom: 0 });
    expect(keyboardCameraDelta("ArrowUp")).toEqual({ theta: 0, phi: -0.09, zoom: 0 });
  });

  it("maps both keyboard layouts of plus and minus to zoom", () => {
    expect(keyboardCameraDelta("Equal")?.zoom).toBe(1);
    expect(keyboardCameraDelta("NumpadSubtract")?.zoom).toBe(-1);
  });

  it("ignores unrelated keys", () => {
    expect(keyboardCameraDelta("KeyM")).toBeNull();
  });
});
