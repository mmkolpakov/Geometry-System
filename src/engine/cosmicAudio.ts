/**
 * Zero-asset procedural Web Audio cosmic synthesizer for Kontur Observatory.
 * Produces a restrained, scientific-documentary harmonic drone modulated by
 * active act and gravitational proximity. Strictly opt-in (off by default).
 */

import type { ActId } from "../state/observatoryStore";

const ACT_BASE_HZ: Record<ActId, number> = {
  "red-coast": 55.0,
  "three-suns": 65.41,
  "surface-sky": 73.42,
  "droplet-qcd": 98.0,
  "dark-forest": 48.99,
  "photoid-time": 87.31,
  "geometry-cosmos": 61.74,
  dimensions: 82.41,
  "pocket-universe": 58.27,
  "redemption-time": 110.0,
};

export class CosmicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private enabled = false;

  setEnabled(next: boolean, act: ActId): void {
    this.enabled = next;
    if (next) {
      this.ensureInitialized(act);
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setTargetAtTime(0.055, this.ctx.currentTime, 0.4);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.25);
    }
  }

  private ensureInitialized(act: ActId): void {
    if (this.ctx || typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 260;
    filter.Q.value = 1.2;

    const base = ACT_BASE_HZ[act];
    const oscA = ctx.createOscillator();
    oscA.type = "sine";
    oscA.frequency.value = base;

    const oscB = ctx.createOscillator();
    oscB.type = "triangle";
    oscB.frequency.value = base * 1.498;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;

    oscA.connect(filter);
    oscB.connect(subGain);
    subGain.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    oscA.start();
    oscB.start();

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.oscA = oscA;
    this.oscB = oscB;
    this.filter = filter;
  }

  update(act: ActId, tension01 = 0.2): void {
    if (!this.enabled || !this.ctx || !this.oscA || !this.oscB || !this.filter)
      return;
    const now = this.ctx.currentTime;
    const base = ACT_BASE_HZ[act];
    this.oscA.frequency.setTargetAtTime(base, now, 0.8);
    this.oscB.frequency.setTargetAtTime(
      base * (1.498 + tension01 * 0.04),
      now,
      0.8,
    );
    this.filter.frequency.setTargetAtTime(210 + tension01 * 380, now, 0.5);
  }

  triggerPulse(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(528, now);
    osc.frequency.exponentialRampToValueAtTime(264, now + 0.65);
    g.gain.setValueAtTime(0.4, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.72);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.oscA = null;
      this.oscB = null;
      this.filter = null;
    }
  }
}
