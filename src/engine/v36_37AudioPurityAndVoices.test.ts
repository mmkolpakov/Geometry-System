import { describe, expect, it } from "vitest";
import auditConcertSrc from "../../scripts/audit_concert_tracks.py?raw";
import buildVoicesSrc from "../../scripts/build-tomoko-voices.py?raw";
import renderConcertSrc from "../../scripts/render_concert_tracks.py?raw";
import packageJsonSrc from "../../package.json?raw";
import { THEME_MOTIFS } from "./audio/motifs";

describe("v36.37.0 Concert DSP Purity, 9/9 Acoustic Gate & Tomoko RU Stress", () => {
  it("enforces P11+P12 on every runtime CONCERT_THEMES track and wires audit:concert into npm run check", () => {
    const pkg = JSON.parse(packageJsonSrc) as { scripts: Record<string, string> };
    expect(pkg.scripts["audit:concert"]).toContain("audit_concert_tracks.py --strict");
    expect(pkg.scripts.check).toContain("npm run audit:concert");

    // Every runtime concert theme ID must be covered by EXPECTED_TRACKS in audit_concert_tracks.py
    const themeIds = Object.keys(THEME_MOTIFS);
    expect(themeIds.length).toBeGreaterThanOrEqual(9);
    for (const id of themeIds) {
      expect(auditConcertSrc, `missing ${id}.ogg in audit_concert_tracks.py`).toContain(
        `"${id}.ogg"`,
      );
    }
    expect(auditConcertSrc).toContain("FLAGSHIP_DYNAMIC_CUES = EXPECTED_TRACKS");
    expect(auditConcertSrc).toContain("ffmpeg-static");
  });

  it("eliminates the 0.30s oscillating sustain-loop flutter and robotic -45c erhu slide in render_concert_tracks.py", () => {
    expect(renderConcertSrc).toContain("needs_loop = sustain_loop and");
    expect(renderConcertSrc).toContain("avail_s * 0.94");
    expect(renderConcertSrc).not.toContain("round((0.30 * SR) / max(per, 8.0))");
    expect(renderConcertSrc).not.toContain("2.0 ** (-45.0 / 1200.0)");
  });

  it("pins Russian Silero stress markers for photoid-time (звезд+ы) and redemption-time (э-о+нов)", () => {
    expect(buildVoicesSrc).toContain("взрыва звезд+ы.");
    expect(buildVoicesSrc).toContain("рубеже э-о+нов");
  });
});
