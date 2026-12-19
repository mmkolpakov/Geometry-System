# Mathematical, Numerical & Astrophysical Models (EPHEMERIS v32.0.0)

This technical note documents the physical equations, numerical integrators, astronomical datasets, 3D geometry/audio pipelines, and epistemic boundaries used in **EPHEMERIS v32.0.0** (December 2026). All domain models live under `src/domain/` and are verified by Vitest unit tests (`npm test`, 26 suites including `q1ScientificAudit.test.ts` and `v21–v32` regressions), alongside asset/model/matrix gates (`npm run validate:assets`, `npm run audit:models`, and `npm run audit:matrix`) enforcing **19 remastered Draco-compressed GLBs** (`avgScore=98.9/100`, `65` total primitives, `0` orphans), **9 concert-hall MP3 tracks**, `duplicateDecoderBytes = 0`, and the pure-GitHub-Pages budget (`dist <= 22.00 MB`). See [MODEL_INVENTORY_AND_METRICS.md](./MODEL_INVENTORY_AND_METRICS.md) for the full 19-asset inventory and before/after metrics.

---

## 1. Solar System Ephemerides & Spacecraft Vectors (`src/domain/systems.ts`, `public/data/spacecraft.json`)

- **Planets:** Heliocentric J2000 ecliptic coordinates $(x, y, z)$ in AU are evaluated client-side using [`astronomy-engine`](https://github.com/cosinekitty/astronomy) (VSOP87 analytical theory via `HelioVector` + `Rotation_EQJ_ECL`). Reference epoch positions of Mercury, Earth, and Neptune are validated against NASA/JPL Horizons vectors in `src/domain/systems.test.ts`.
- **Interstellar Spacecraft & Earth Orbitals (`public/data/orbitals.json`):** Heliocentric ICRF ecliptic state vectors for **Voyager 1 (`-31`)**, **Voyager 2 (`-32`)**, **New Horizons (`-98`)**, Pluto, **JWST (L2)**, **Europa Clipper**, and **SpaceX Roadster/Starman** at epoch `2026-12-14T00:00:00Z` are fetched from NASA/JPL Horizons alongside **NORAD GP / CelesTrak** orbital elements for **ISS**, **Tiangong**, **Arktika-M 1**, **28 GLONASS**, and **Starlink** (`scripts/bake-orbitals.mjs`, `data-pipeline/bake_observatory_data.py`). Moons and satellites run under synchronized Keplerian sub-timescales (`Satellites > Earth Spin > Moon`) tied cleanly to `solarPlaying` and `solarSpeed` without Nyquist aliasing.
- **Scale Indicator:** Overview mode applies logarithmic radial compression $r_{\text{vis}} = 1.55 + 3.15 \ln(1 + 1.35\,r_{\text{AU}})$ for legibility; toggling **Physical 1:1 Scale** switches to linear distance scaling ($0.42\,\text{u/AU}$ with $R_{\odot,\text{phys}} = 0.068 < q_{\text{Mercury}} = 0.129$), scaling moons, Saturn rings, Earth LEO constellations, JWST L2, Space Elevators, Bunkers, and dynamic camera near-limits in lockstep.
- **NASA/JPL Asteroid & Kuiper Belts (`sampleMainBeltSemiMajorAu`):**
  - **Main Belt (1,200 bodies):** Area-weighted piecewise sampling $a = \sqrt{a_0^2 + u(a_1^2 - a_0^2)}$ across the four annular bands strictly outside Jupiter's mean-motion Kirkwood resonances $a(p:q) = a_J (q/p)^{2/3}$ ($a_J = 5.204\text{ AU}$): `4:1` ($2.065\text{ AU}$), `3:1` ($2.502\text{ AU}$), `5:2` ($2.824\text{ AU}$), `7:3` ($2.957\text{ AU}$), and `2:1` ($3.278\text{ AU}$), colored by S/C/M taxonomic albedos.
  - **Hilda 3:2 Resonance Triangle (180 bodies):** $a_H = a_J(2/3)^{2/3} \approx 3.971\text{ AU}$, corotating with Jupiter's live ecliptic longitude $\lambda_J$ in three aphelion clusters $\lambda_J + 2\pi k/3$.
  - **Jupiter Trojans (260 bodies):** L4 ($\lambda_J + \pi/3$) and L5 ($\lambda_J - \pi/3$) librating tadpole clouds around $5.204\text{ AU}$.
  - **Structured 3-Zone Kuiper Belt (620 bodies):** Plutinos at $a_N(3/2)^{2/3} \approx 39.4\text{ AU}$, cold classical Cubewanos ($42.0\text{–}47.8\text{ AU}$), and inclined tholin-reddened scattered-disk bodies ($48\text{–}70\text{ AU}$).
- **Planetary & Ring Shaders (`PLANET_BESPOKE_FRAGMENT`, `SATURN_RING_FRAGMENT`):** Custom WebGL2 shaders drive Mars seasonal polar caps/dust, Venus super-rotating sulfuric cloud decks, Jupiter zonal shear + GRS highlight, Uranus/Neptune methane strata + cirrus wisps, and optical-depth Cassini/Encke ring notches alongside the calibrated CIE D65 solar photosphere and corona loops (`star.ts`).
- **Solar Gravitational Lens (L3 Context):** While Liu Cixin's solar plasma radio amplifier is fictional, General Relativity predicts a real solar gravitational focus beginning at:
  $$r_{\text{SGL}} = \frac{R_\odot^2}{2 r_s} = \frac{R_\odot^2 c^2}{4 G M_\odot} \approx 548\,\text{AU}.$$

---

## 2. 3D Three-Body Dynamics, Integrators & Statistical Decay (`src/domain/nbody3d.ts`, `src/workers/physics.worker.ts`)

### Equations of Motion
Three gravitating stars ($m_i > 0$) and a massless test planet ($m_4 = 0$) evolve in $\mathbb{R}^3$ ($G = 1$, preset-dependent Plummer softening $\varepsilon^2 = 0$ for exact choreographies and hierarchical triples, and $10^{-5}$ by default / chaotic triples):
$$\ddot{\mathbf{r}}_i = -\sum_{j \neq i} \frac{m_j (\mathbf{r}_i - \mathbf{r}_j)}{\left(|\mathbf{r}_i - \mathbf{r}_j|^2 + \varepsilon^2\right)^{3/2}}.$$

### Equal-Cost Integrator Comparison (`L3`)
- **Yoshida-4 (`yoshida4`, default):** 4th-order time-reversible symplectic splitting of $H(\mathbf{q}, \mathbf{p}) = T(\mathbf{p}) + V(\mathbf{q})$ with 4 fixed substeps per step (12 force evaluations total). Preserves symplectic structure so total energy error remains bounded over long integrations without energy drift.
- **Classical RK4 (`rk4`):** 4th-order Runge–Kutta with 3 fixed substeps per step (matching the exact 12 force evaluations per step) so students and physicists can compare secular non-symplectic drift side by side in $\log_{10}|\Delta E/E_0|$ and 3D vector angular-momentum drift $\Delta \mathbf{L}/|\mathbf{L}_0|$.
- **Tangent-vector Lyapunov & Linearly Interpolated Poincaré Section:** The Web Worker evolves twin initial conditions ($\Delta v_x$) with Benettin phase-space renormalization to estimate $\lambda$ cleanly, and linearly interpolates exact $z=0, v_z>0$ crossings onto the Poincaré section.

### Presets & Montgomery Shape Sphere ($S^2$)
1. **Chaotic Triple:** Non-hierarchical 3D bound system with an inclined circumtriple planet (`minClearance > 0`, zero clipping over 9,100+ steps).
2. **Alpha Centauri A/B/Proxima:** Real mass ratios ($1.10 : 0.907 : 0.122\,M_\odot$) in a hierarchical binary + distant red-dwarf orbit (reflecting the JWST MIRI C1/S1 candidate context around Alpha Cen A and confirmed Proxima b/d).
3. **Chenciner–Montgomery Figure-Eight (2000):** Exact published initial conditions inclined into 3D with an outer test planet.
4. **Lagrange Equilateral (1772):** Gascheau-stable rigid rotating equilateral triangle (`masses = [2.90, 0.05, 0.05]`, $\sum_{i<j} m_i m_j / M^2 = 0.0325 < 1/27$) with outer test planet.
5. **Moth I (Šuvakov & Dmitrašinović, *PRL* 2013):** Class I.A.2 periodic three-body orbit verified clip-free with bounded circumbinary/circumtriple test planet.
6. **Broucke A2 (1975):** Periodic rectilinear/curvilinear three-body orbit verified clip-free (`relE < 1e-4` over 9,100 Yoshida-4 steps).
7. **Broucke–Hénon Rosette:** Planar/3D symmetric triple rosette with outer test planet.
8. **Lidov–Kozai 3D (62°):** Inclined circumstellar planet around component C (`a_p = 0.52`, $62^\circ$ inclination) showcasing secular eccentricity-inclination oscillations.
9. **Li & Liao 3D Piano-Trio (`arXiv:2508.08568`, 2025):** Spatial 3D periodic solution verified clip-free (`relE < 1e-4` over 9,100 Yoshida-4 steps) alongside a circumtriple test planet.

- **Montgomery Shape Sphere (`computeMontgomeryShapePoint`):** Maps normalized Jacobi relative coordinates $(\boldsymbol{\rho}_1, \boldsymbol{\rho}_2)$ onto the northern hemisphere of the unit $S^2$ shape sphere $(u_1, u_2, u_3) = \frac{(|\boldsymbol{\rho}_1|^2 - |\boldsymbol{\rho}_2|^2,\, 2\boldsymbol{\rho}_1\cdot\boldsymbol{\rho}_2,\, 2|\boldsymbol{\rho}_1 \times \boldsymbol{\rho}_2|)}{|\boldsymbol{\rho}_1|^2 + |\boldsymbol{\rho}_2|^2}$ ($SO(3)$-invariant, $u_3 \in [0, 1]$), with collinear configurations along the equator and equal-mass binary collisions at `60°`, `180°`, and `300°`.

### Statistical Theory of Non-Hierarchical Decay (`runStoneLeighEnsemble`)
Following **Stone & Leigh (*Nature*, 2019)**, **Kol (2021)**, and **Ginat & Perets (*MNRAS*, 2024, `arXiv:2404.08040`)**, the `L3` ensemble worker runs an illustrative box-sampled 3D chaotic-decay Monte-Carlo experiment (160 randomized bound equal-mass triples, `ensSofteningSq = 5e-4`, `dt = 0.025`, 4 Yoshida-4 substeps) until dynamical ejection ($r_{\text{dist}} \ge \max(5.0, 5a_{\text{bin}})$, $E_{\text{esc}} > 0$, $\mathbf{r}\cdot\mathbf{v} > 0$), computes the surviving binary's eccentricity via the Laplace–Runge–Lenz vector, and overlays the empirical histogram visually against the thermal reference curve $f_{\text{thermal}}(e) = 2e$ ($\langle e \rangle = 2/3$).

---

## 3. Planetary Surface Sky & Radiative Balance (`computeSurfaceSky`)

From the test planet's spinning tangent frame (`spinRad = 0.57π + 0.22 t`, ~26° N latitude), each star's altitude, azimuth, subtended angular radius $\arcsin(R/d)$, and flux $F_i = L_i / d_{\text{AU},i}^2$ are evaluated live. Radiative equilibrium temperature (Bond albedo $A = 0.3$, neglecting greenhouse thermal inertia) uses the exact Stefan–Boltzmann constant at 1 AU ($T_{\text{BB,1AU}} = 278.33\,\text{K} \implies 254.58\,\text{K}$ at $A=0.3, F=1$):
$$T_{\text{eq}}(t) = 278.33 \left((1-A) \sum_{i=1}^3 F_i(t)\right)^{1/4}\,\text{K}.$$
Eras are classified as Frozen ($T_{\text{eq}} < 205\,\text{K}$), Stable ($205\text{–}285\,\text{K}$), or Scorching ($> 285\,\text{K}$).

---

## 4. Real 3D Solar Neighborhood, Exoplanets & Quantum No-Communication

- **Star Catalog (`public/data/stars.bin`):** 18,657 real stars packed as `Float32LE` (`[x_ly, y_ly, z_ly, temp_K, lum_scale, dist_ly]`), combining nearby parallax-selected stars ($\varpi > 25\,\text{mas}$, $< 130\,\text{ly}$) and bright sky stars ($G < 6.4$) from Caltech IRSA Gaia DR3, supplemented with Hipparcos/SIMBAD astrometry for bright saturated landmarks ($G < 3$). Exact provenance is stored in `public/data/catalog-meta.json`.
- **Planckian Star Color (`src/domain/blackbody.ts`):** Every star's color is computed from $T_{\text{eff}}$ via Kang et al. (2002) CIE 1931 2° Planckian chromaticity polynomials with smooth cubic Hermite blending across the `2222 K` and `4000 K` branch junctions ($C^1$-continuous over `[1800, 35000] K`), converted to IEC 61966-2-1 linear RGB (`kelvinToLinearRgb`) for Three.js HDR shaders.
- **Confirmed Exoplanets (`public/data/landmarks.json`):** 207 confirmed exoplanets across 115 systems within 15 pc (~49 ly), baked from the NASA Exoplanet Archive TAP (`ps`, `default_flag = 1`).
- **Dec 2026 Deep-Halo Frontier (`DESI_1917_MILESTONE`):** Explicitly separated from the `<130 ly` local Gaia DR3 volume, Act 05 documents **DESI 1917** (Aguado, Allende Prieto, Koposov, Rebolo et al., *ApJL*, Dec 18, 2026; ~14,000 ly in Pisces, `[Fe/H] ≲ -6`, `[C/Fe] ≈ +4.9`, anomalous Sr & Ba enrichment) alongside **ESA Gaia DR4** (Dec 2, 2026; 26 dormant BHs, BH21 ~650 ly, BH15 ~37.4 $M_\odot$).
- **Quantum No-Communication Theorem (`src/domain/frontier.ts`):** Exact complex-matrix evaluation of $\rho_B = \operatorname{Tr}_A[(U_A(\theta)\otimes I)|\Psi^-\rangle\langle\Psi^-|(U_A^\dagger(\theta)\otimes I)] = \frac{1}{2}I$, computing Schatten-1 trace distance $\frac{1}{2}\|\rho_B' - \rho_B\|_1 < 10^{-14}$ and explicit Bell–CHSH expectation $S = 2\sqrt{2}$.

---

## 5. Constant-Curvature Geometry, Gravitational Waves & 2026 Cosmology

- **Gauss–Bonnet Geometry (`src/domain/geometry.ts`):** Exact spherical (closed-form spherical trigonometry, SLERP, and van Oosterom–Strackee solid angle), Euclidean, and Poincaré-disk hyperbolic triangles obeying $\alpha + \beta + \gamma - \pi = K A$.
- **Quadrupole Gravitational-Wave Strain (`src/domain/frontier.ts`):** Leading-order circular-binary Peters–Mathews luminosity $P = \frac{32}{5}\frac{G^4}{c^5}\frac{(m_1 m_2)^2(m_1+m_2)}{a^5}$ and cosmological luminosity-distance strain $h_0 \approx \frac{4 G^2 m_1 m_2}{c^4 d_L a}(1+z)$ comparing LVK GWTC-5.0 (~390 events) and LISA SMBH mergers (order-of-magnitude outside ISCO $6GM/c^2$) against Sun–Jupiter (~5.20 kW) and a fictional $10^6$-ton ($10^9\text{ kg}$) starship ($h_0 \sim 10^{-55}$ at 4.344 ly).
- **2nd-Order Friedmann CPL Cosmology (`integrateCosmology`):** Integrates $\ddot{a}$ directly via 4th-order Runge–Kutta (RK4) with radiation closure $\Omega_k = 1 - \Omega_m - \Omega_{\text{DE}} - \Omega_r$ ($\Omega_r = 9.2\times 10^{-5}$) and adaptive step refinement for $a < 0.35$:
  $$\frac{\ddot{a}}{a H_0^2} = -\frac{1}{2}\left[\frac{2\Omega_r}{a^4} + \frac{\Omega_m}{a^3} + \Omega_{\text{DE}}(a)\,(1 + 3w(a))\right], \qquad w(a) = w_0 + w_a(1 - a),$$
  comparing flat $\Lambda\text{CDM}$ ($w_0=-1, w_a=0$, cosmic age ~13.8 Gyr), DESI DR2 + CMB + DESY5 (`arXiv:2503.14738`, $w_0 \approx -0.752, w_a \approx -0.86$; low-$z$ parameterization alongside ESA Euclid DR1-Foundation), and closed recollapsing ($\Omega_k < 0$) universes.

---

## 6. Higher Dimensions & QFT Parallels (`src/domain/frontier.ts`)

- **Exact $\mathbb{R}^4 \to \mathbb{R}^3$ Geometry:** Orthogonal 4D rotation matrices in $XW, YW, ZW$ planes, perspective projection, and exact 4-sphere hyperplane slicing $r(w_0) = \sqrt{\max(0, R^2 - w_0^2)}$.
- **Epistemic Boundary:** The 2D projection sweep $\pi(x, y, z) = (x, 0, z)$ illustrates information loss under projection, not a physical dimensional-collapse weapon. Real theoretical physics analogues (Coleman–De Luccia false vacuum decay, Bekenstein–Hawking / AdS-CFT holography, LVK extra-dimension damping bounds, and Schwarzschild radius scaling $r_s = 2GM/c^2$) are cited in `L3`.

---

## 7. Trilogy + Sequel Bridge Physics (`src/domain/sagaPhysics.ts`)

- **Dense QCD Nuclear Pasta & Ideal Relativistic Fermi Gas Baseline (Act 04):** Maps inner-crust baryon density $\rho \in [10^{11}, 3\times 10^{14}]\,\text{g/cm}^3$ across `gnocchi` → `spaghetti` → `lasagna` → `anti-lasagna` (inverted perforated/waffle pasta) → `uniform-core` with smooth neutron-drip free-neutron fraction $X_n(\rho)$ and exact **ideal** relativistic Fermi pressure baseline ($P_e + P_n$, prior to strong-force symmetry-energy corrections; $P_F(n_0 = 0.16\,\text{fm}^{-3}) \approx 5.6\times 10^{32}\,\text{Pa}$, inner crust $10^{31.5}\text{–}10^{32.5}\,\text{Pa}$, outer core $10^{33}\text{–}10^{34}\,\text{Pa}$):
  $$P_F = \frac{m_n^4 c^5}{24\pi^2 \hbar^3}\left[x_F(2x_F^2 - 3)\sqrt{1 + x_F^2} + 3\operatorname{arsinh}(x_F)\right].$$
- **Ultra-Relativistic Photoid & Combined SR/GR Time Dilation (Act 06):** Uses exact algebraic stabilization $1 - \beta^2 = \delta(2-\delta)$ ($\delta = 10^{-n}$) to compute Lorentz factor $\gamma$, kinetic energy $E_k = (\gamma-1)mc^2$ vs the **uniform-sphere lower bound** solar binding energy $U_\odot^{\text{unif}} = \frac{3GM_\odot^2}{5R_\odot} \approx 2.28\times 10^{41}\,\text{J}$ (centrally condensed $n=3$ polytrope $\sim 6.8\times 10^{41}\,\text{J}$), and combined proper-time dilation for local shell velocity $\beta_{\text{loc}}$:
  $$\frac{d\tau}{dt} = \sqrt{\left(1 - \frac{r_s}{r}\right)\left(1 - \beta_{\text{loc}}^2\right)}.$$
- **Physical Warp Drive Metric Shaping (Act 07):** Evaluates the Alcubierre York expansion scalar $\theta(x,z) = v_s\frac{x}{r}\frac{df}{dr}$ and contrasts the kinematic subluminal regime where **Fuchs–Helmerich–Bobrick–Martire (2024, *CQG* 41, `arXiv:2405.02709`)** positive-energy shell solutions exist against superluminal Alcubierre NEC violations.
- **Morris–Thorne Wormhole & Pocket Universe 647 Mass Ledger (Act 09):** Renders the Flamm paraboloid embedding $z(r) = \pm 2\sqrt{b_0(r - b_0)}$ and couples fractional matter withdrawal directly into the 2nd-order Friedmann RK4 integrator.
- **Calabi–Yau Quintic & Conformal Cyclic Cosmology (Act 10 · *The Redemption of Time*):** Parametric 2D/3D affine complex curve projection $z_1^5 + z_2^5 = 1 \subset \mathbb{C}^2$ (a patch of the 6D Fermat Calabi–Yau quintic in $\mathbb{CP}^4$) alongside the entropy evolution ($\sim 10^{88}\,k_B \to 10^{104}\,k_B \to S_{\text{dS}} = \frac{\pi k_B c^5}{\hbar G H_\Lambda^2} \approx 3\times 10^{122}\,k_B$) and conformal crossover framework of **Meissner & Penrose (2025, `arXiv:2503.24263`)**, explicitly tagged as a narrative bridge for Baoshu's authorized sequel *The Redemption of Time*.

---

## 8. Multi-Class Fleet CAD, Remastered NASA PBR & Concert Audio Mastering (`v27–v32`)

- **19 Remastered GLBs (`tools/blender/build_v16_heroes.py`, `tools/blender/remaster_nasa_glbs.py`, `scripts/score-models.mjs`):** All 6 NASA public-domain craft (`iss.glb`, `jwst.glb`, `voyager.glb`, `juno.glb` mounted on `europa-clipper`, `parker.glb`, `cassini.glb`) and 13 Ephemeris Blender 4.5 + CUDA Cycles hard-surface assets (`natural_selection_cruiser.glb`, `gravity_gw_frigate.glb`, `asian_fleet_ring_carrier.glb`, `dreadnought_hero.glb`, `staircase_sail_probe.glb`, `droplet_strongforce.glb`, `trisolaris_citadel.glb`, `bunker_oneill.glb`, `space_elevator_terminal.glb`, `tiangong_css.glb`, `curvature_halo.glb`, `gw_relay_antenna.glb`, `pluto_vault_memorial.glb`) are Draco-compressed, WebP-baked, and scored by `npm run audit:models` (`19/19 remastered`, `0 orphans`, `65` total primitives, `98.9/100` avg score).
- **Concert Audio Pipeline (`scripts/render_concert_tracks.py`, `scripts/build-concert-tracks.mjs`, `src/engine/cosmicAudio.ts`):** Nine CC0 VSCO 2 CE orchestral/synth themes mastered with equal-power sustain loops, Mid-Side stereo imaging, 3 acoustic IR spaces, and `-14 LUFS` EBU R128 loudness normalization (`loudnorm=I=-14:TP=-1.5:LRA=9`), smoothly transitioned in Web Audio via 32-point equal-power cosine/sine crossfade curves.
