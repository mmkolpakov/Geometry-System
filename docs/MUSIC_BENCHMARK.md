# Concert benchmark · v36.67.0

Compare **how long an idea has to change**, not how closely a cue resembles a recording. Linked timings are album listings. Times marked ≈ are the brief’s listening windows, not verified runtimes for a particular edition or entire score. No reference recording is used in the build.

| Cue · score time | Listening reference | What should change on the return? |
|---|---|---|
| Interstellar · 2:08 | Hans Zimmer, [Cornfield Chase 2:06 (126 s), S.T.A.Y. 6:23](https://www.allmusic.com/album/interstellar-original-motion-picture-soundtrack--mw0002770179) | The piano pulse becomes a D-minor song, then supports a four-part F-Lydian organ lift. |
| Kino Pulse · 2:06.1 | Viktor Tsoi / Kino, Звезда по имени Солнце ≈3:45, Спокойная ночь ≈6:24; Alexey Rybnikov, Через тернии к звёздам ≈3:30 | A picked verse gives way to a long synth refrain. After the drumless bridge, strings answer it. |
| Solaris 80s · 2:08 | Eduard Artemyev, Solaris ≈3:15 | A moving inner voice against the organ cantus survives the change from F minor to A-flat and back. |
| Vangelis Cosmos · 2:08 | Vangelis, Blade Runner ≈3:42 | The brass line moves through E major and returns an octave higher. |
| Red Coast Elegy · 2:04 | Rybnikov, Через тернии к звёздам ≈3:30 | Low strings answer the Dorian piano before the broadcast expands into octaves. |
| Bunker Requiem · 2:04 | Max Richter, [On the Nature of Daylight 6:11](https://www.allmusic.com/album/the-blue-notebooks-mw0000808503) | Staggered string entries accumulate above a ground; the last suspension resolves before the piano is left alone. |
| Glass Minimal · 2:00 | Philip Glass, Metamorphosis ≈5:00 excerpt ([complete I–V: 30 minutes](https://philipglass.com/compositions/metamorphosis_1-5/)) | Listen for 3+3+2, then five against four, then a change of mode and register. |
| Arrival Eternity · 2:08 | Jóhann Jóhannsson, Arrival ≈3:00 | Independent glass and piano clocks converge on an E-major ninth. |
| Droplet Menace · 2:00 | Jóhannsson, Sicario ≈2:40 | Two impacts interrupt the rising bass. The returning piano leaves a hole in the opening cell. |

## Form and delivery

At 60 BPM in 4/4, a 60–75 s loop holds only 15–18¾ bars. Reserve six for the opening and five for decay and just 4–7¾ remain: not even one eight-bar harmonic cycle. Short cues work for punctuation, but not for this brief. **120–136 s (2:00–2:16)** gives 30–34 bars at that tempo. Five broad sections group six functions: intro → A → development (A′ → B/modulation) → climax → coda. Faster subdivisions carry the lyrical phrases; they are not extra 4/4 bars. Kino uses two choruses; Droplet compresses the form into four acts with a separate riser.

The nine grids sum to about **1,126 s**. Stereo Opus at **52 kbps VBR** (`-b:a 52k -vbr on -application audio -frame_duration 60 -compression_level 10`) targets **1,126 × 52,000 / 8 ≈ 7.32 MB** before container overhead. The target is not a ceiling: the nine Ogg files total **7,928,840 bytes**, leaving 14,071,160 bytes for the rest of `dist/`. Measure the final build with `npm run validate:assets` (22,000,000 bytes). Check transparency by level-matching the masters and encodes, especially piano attacks, high strings and fading reverb.

`npm run audit:concert` checks decoded dynamics (P11), transport (P12) and **P13**: ≥115 s and ≥0.08 mean L1 distance over all six quarter pairs. Each quarter uses 64 Hann-windowed spectra at 16 kHz, pooled into 16 half-octaves from 31.25 Hz to 8 kHz. Normalize energy, apply `log(1 + 1000 × share)`, then normalize to unit sum. Gain alone cannot develop a repeated phrase. Timbre changes can pass without a new melody, so audition the returns above as well as the loop seam.
