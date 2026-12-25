import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hasActCosmicScar } from "../ui/SagaMapOverlay";
import {
  clearCosmicMemoryStorage,
  COSMIC_MEMORY_STORAGE_KEY,
  DEFAULT_COSMIC_MEMORY,
  readCosmicMemoryStorage,
  useObservatoryStore,
  writeCosmicMemoryStorage,
} from "./observatoryStore";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe("v36.41.0 persistent Sky Record (localStorage + SagaMap scar pips)", () => {
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  let mockStorage: MemoryStorage;

  beforeEach(() => {
    mockStorage = new MemoryStorage();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => mockStorage,
    });
    useObservatoryStore.getState().patch({ testMode: false });
    useObservatoryStore.getState().resetCosmicMemory();
  });

  afterEach(() => {
    if (originalStorageDescriptor) {
      Object.defineProperty(globalThis, "localStorage", originalStorageDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
    useObservatoryStore.getState().patch({ testMode: false });
    useObservatoryStore.getState().resetCosmicMemory();
  });

  it("persists validated v1 cosmicMemory across reloads and clears cleanly on reset", () => {
    useObservatoryStore.getState().recordCosmicMemory({
      redCoastTransmitted: true,
      photoidStarShattered: true,
      pocketMassFate: "closed-rebirth",
    });

    const loaded = readCosmicMemoryStorage(false);
    expect(loaded).toEqual({
      redCoastTransmitted: true,
      dropletFleetSilenced: false,
      photoidStarShattered: true,
      foilCollapseWitnessed: false,
      pocketMassFate: "closed-rebirth",
    });

    useObservatoryStore.getState().resetCosmicMemory();
    expect(mockStorage.getItem(COSMIC_MEMORY_STORAGE_KEY)).toBeNull();
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);
  });

  it("discards malformed JSON, wrong schema versions, and invalid enum fields safely", () => {
    mockStorage.setItem(COSMIC_MEMORY_STORAGE_KEY, "{not valid json");
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);

    mockStorage.setItem(
      COSMIC_MEMORY_STORAGE_KEY,
      JSON.stringify({ version: 99, redCoastTransmitted: true }),
    );
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);

    mockStorage.setItem(
      COSMIC_MEMORY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        redCoastTransmitted: "yes",
        dropletFleetSilenced: true,
        pocketMassFate: "corrupt-fate",
      }),
    );
    expect(readCosmicMemoryStorage(false)).toEqual({
      ...DEFAULT_COSMIC_MEMORY,
      dropletFleetSilenced: true,
      pocketMassFate: "pending",
    });
  });

  it("never reads, writes, or clears storage when testMode is active and survives throwing Safari getters", () => {
    writeCosmicMemoryStorage(
      { ...DEFAULT_COSMIC_MEMORY, redCoastTransmitted: true },
      false,
    );
    expect(readCosmicMemoryStorage(true)).toEqual(DEFAULT_COSMIC_MEMORY);

    writeCosmicMemoryStorage(
      { ...DEFAULT_COSMIC_MEMORY, foilCollapseWitnessed: true },
      true,
    );
    expect(readCosmicMemoryStorage(false).foilCollapseWitnessed).toBe(false);

    clearCosmicMemoryStorage(true);
    expect(mockStorage.getItem(COSMIC_MEMORY_STORAGE_KEY)).not.toBeNull();

    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new DOMException("SecurityError", "SecurityError");
      },
    });
    expect(() => readCosmicMemoryStorage(false)).not.toThrow();
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);
    expect(() =>
      writeCosmicMemoryStorage(DEFAULT_COSMIC_MEMORY, false),
    ).not.toThrow();
    expect(() => clearCosmicMemoryStorage(false)).not.toThrow();
  });

  it("maps only the 5 scarred acts to golden pips in SagaMap and hides them in testMode", () => {
    const mem = {
      redCoastTransmitted: true,
      dropletFleetSilenced: false,
      photoidStarShattered: true,
      foilCollapseWitnessed: false,
      pocketMassFate: "open-heatdeath" as const,
    };
    expect(hasActCosmicScar("red-coast", mem, false)).toBe(true);
    expect(hasActCosmicScar("droplet-qcd", mem, false)).toBe(false);
    expect(hasActCosmicScar("photoid-time", mem, false)).toBe(true);
    expect(hasActCosmicScar("pocket-universe", mem, false)).toBe(true);
    expect(hasActCosmicScar("three-suns", mem, false)).toBe(false);
    expect(hasActCosmicScar("red-coast", mem, true)).toBe(false);
  });
});
