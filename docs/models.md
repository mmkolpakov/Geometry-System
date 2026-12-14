# Mathematical, Numerical & Astrophysical Models (Kontur v2.0)

This technical note documents every physical equation, numerical integrator, astronomical dataset, and epistemic boundary used in **Kontur v2.0** (December 2026). All numerical modules live cleanly under `src/domain/` and are verified by automated unit tests (`npm test`) and Python cross-checks (`scripts/validate_nbody.py`).

---

## 1. Solar System Ephemerides & Spacecraft Vectors (`src/domain/systems.ts`, `public/data/spacecraft.json`)

- **Planets:** Heliocentric J2000 ecliptic coordinates $(x, y, z)$ in AU are evaluated client-side using [`astronomy-engine`](https://github.com/cosinekitty/astronomy) (VSOP87 analytical theory via `HelioVector` + `Rotation_EQJ_ECL`). Reference epoch positions of Mercury, Earth, and Neptune are validated against NASA/JPL Horizons vectors in `src/domain/systems.test.ts`.
- **Interstellar Spacecraft:** Real heliocentric ICRF ecliptic state vectors for **Voyager 1 (`-31`)**, **Voyager 2 (`-32`)**, and **New Horizons (`-98`)** at epoch `2026-12-14T00:00:00Z` are fetched at build time from the NASA/JPL Horizons API (`data-pipeline/bake_observatory_data.py`).
- **Scale Indicator:** Overview mode applies logarithmic radial compression $r_{\text{vis}} = 1.35 + 2.65 \ln(1 + r_{\text{AU}})$ for legibility; toggling **Physical 1:1 Scale** switches to linear distance scaling.
- **Solar Gravitational Lens (L3 Context):** While Liu Cixin's solar plasma radio amplifier is fictional, General Relativity predicts a real solar gravitational focus beginning at:
  $$r_{\text{SGL}} = \frac{R_\odot^2}{2 r_s} = \frac{R_\odot^2 c^2}{4 G M_\odot} \approx 548\,\text{AU}.$$

---

## 2. 3D Three-Body Dynamics, Integrators & Statistical Decay (`src/domain/nbody3d.ts`, `src/workers/physics.worker.ts`)

### Equations of Motion
Three gravitating stars ($m_i > 0$) and a massless test planet ($m_4 = 0$) evolve in $\mathbb{R}^3$ ($G = 1$, Plummer softening $\varepsilon^2 = 10^{-3}$):
$$\ddot{\mathbf{r}}_i = -\sum_{j \neq i} \frac{m_j (\mathbf{r}_i - \mathbf{r}_j)}{\left(|\mathbf{r}_i - \mathbf{r}_j|^2 + \varepsilon^2\right)^{3/2}}.$$

### Integrator Comparison (`L3`)
- **Yoshida-4 (`yoshida4`, default):** 4th-order time-reversible symplectic splitting of $H(\mathbf{q}, \mathbf{p}) = T(\mathbf{p}) + V(\mathbf{q})$ with close-encounter adaptive substepping. Preserves symplectic structure so total energy error remains bounded over long integrations.
- **Classical RK4 (`rk4`):** Deliberately exposed on `L2`/`L3` so students and physicists can observe non-symplectic secular energy drift live in the $\log_{10}|\Delta E/E_0|$ telemetry plot.
- **ODEX Benchmark (`src/domain/nbody.ts`):** Adaptive Gragg–Bulirsch–Stoer solver ($10^{-9}$ tolerance) retained for exact planar verification and Python cross-validation (`scripts/validate_nbody.py`).

### Presets
1. **Chaotic Triple:** Non-hierarchical 3D bound system exhibiting chaotic scrambles and rapid sensitivity to $\Delta v_x$.
2. **Alpha Centauri A/B/Proxima:** Real mass ratios ($1.10 : 0.907 : 0.122\,M_\odot$) in a hierarchical binary + distant red-dwarf orbit (with circumprimary planet context reflecting the JWST MIRI C1/S1 candidate, *ApJL* Aug 2025, and confirmed Proxima b/d).
3. **Chenciner–Montgomery Figure-Eight (2000):** Exact published initial conditions inclined into 3D.
4. **Lagrange Equilateral (1772):** Rotating rigid equilateral triangle with outer test planet.
5. **Butterfly I (Šuvakov & Dmitrašinović, *PRL* 2013):** Class I.A.1 periodic three-body orbit.

### Statistical Theory of Non-Hierarchical Decay (`runStoneLeighEnsemble`)
Following **Stone & Leigh (*Nature*, 2019)**, **Kol (2021)**, and **Ginat & Perets (*MNRAS*, 2024)**, the `L3` ensemble runner integrates 160 randomized bound 3D equal-mass triples until dynamical ejection of one star ($E_{\text{esc}} > 0$, $\mathbf{r}\cdot\mathbf{v} > 0$), computes the surviving binary's eccentricity via the Laplace–Runge–Lenz vector, and overlays the empirical density histogram against the ergodic thermal distribution $f_{\text{thermal}}(e) = 2e$ ($\langle e \rangle = 2/3$).

---

## 3. Planetary Surface Sky & Radiative Balance (`computeSurfaceSky`)

From the test planet's spinning tangent frame, each star's altitude, azimuth, angular radius, and flux $F_i = L_i / d_i^2$ are computed live. Radiative equilibrium temperature (Earth-like Bond albedo $A = 0.3$, neglecting atmospheric greenhouse inertia) follows Stefan–Boltzmann:
$$T_{\text{eq}}(t) = 278.5\left(\frac{1-A}{0.7}\right)^{1/4} \left(\sum_{i=1}^3 F_i(t)\right)^{1/4}\,\text{K}.$$
Eras are classified as Frozen ($T_{\text{eq}} < 215\,\text{K}$), Stable ($215\text{–}340\,\text{K}$), or Scorching ($> 340\,\text{K}$).

---

## 4. Real 3D Solar Neighborhood, Exoplanets & Quantum No-Communication

- **Star Catalog (`public/data/stars.bin`):** 18,657 real stars packed as `Float32LE` (`[x_ly, y_ly, z_ly, temp_K, lum_scale, dist_ly]`), combining nearby parallax-selected stars ($\varpi > 25\,\text{mas}$, $< 130\,\text{ly}$) and bright sky stars ($G < 6.4$) from the Gaia TAP archive, supplemented with Hipparcos/SIMBAD astrometry for bright saturated landmarks ($G < 3$, e.g., Alpha Centauri A/B, Sirius, Vega). Exact catalog release provenance is stored in `public/data/catalog-meta.json`.
- **Planckian Star Color (`src/domain/blackbody.ts`):** Every star's color is computed from effective temperature $T_{\text{eff}}$ (converted from Gaia $G_{\text{BP}} - G_{\text{RP}}$) using a CIE 1931 blackbody fit.
- **Confirmed Exoplanets (`public/data/landmarks.json`):** 207 confirmed exoplanets across 115 systems within 15 pc (~49 ly), baked from the NASA Exoplanet Archive TAP (`ps`, `default_flag = 1`).
- **Quantum No-Communication Theorem (`src/domain/frontier.ts`):** Exact numerical evaluation of the reduced density matrix $\rho_B = \operatorname{Tr}_A[(U_A(\theta)\otimes I)|\Psi^-\rangle\langle\Psi^-|(U_A^\dagger(\theta)\otimes I)] = \frac{1}{2}I$, verifying trace distance $< 10^{-14}$ for arbitrary local unitary operations by Alice while Bell–CHSH correlations reach $S = 2\sqrt{2}$.

---

## 5. Constant-Curvature Geometry, Gravitational Waves & 2026 Cosmology

- **Gauss–Bonnet Geometry (`src/domain/geometry.ts`):** Exact spherical (`d3-geo`), Euclidean, and Poincaré-disk hyperbolic triangles obeying $\alpha + \beta + \gamma - \pi = K A$.
- **Quadrupole Gravitational-Wave Strain (`src/domain/frontier.ts`):** Circular-binary Peters–Mathews luminosity $P = \frac{32}{5}\frac{G^4}{c^5}\frac{(m_1 m_2)^2(m_1+m_2)}{a^5}$ and characteristic strain $h \sim \frac{4 G^2 m_1 m_2}{c^4 r a}$ comparing LVK GWTC-5.0 (~390 events, O4 complete Nov 2025, IR1 Jan 2027) and LISA SMBH mergers against a fictional $10^6$-ton starship transmitter ($h \sim 10^{-60}$).
- **Friedmann CPL Cosmology (`integrateCosmology`):** Integrates
  $$\frac{H^2(a)}{H_0^2} = \frac{\Omega_m}{a^3} + \frac{\Omega_k}{a^2} + \Omega_{\text{DE}}\,a^{-3(1+w_0+w_a)}\exp\!\left(-3w_a(1-a)\right)$$
  comparing flat $\Lambda\text{CDM}$ ($w_0=-1, w_a=0$), DESI 2025–2026 evolving dark energy ($w_0 \approx -0.75, w_a \approx -0.85$; independently tested by ESA Euclid DR1-Foundation), and closed recollapsing ($\Omega_k < 0$) universes.

---

## 6. Higher Dimensions & QFT Parallels (`src/domain/frontier.ts`)

- **Exact $\mathbb{R}^4 \to \mathbb{R}^3$ Geometry:** Orthogonal 4D rotation matrices in $XW, YW, ZW$ planes, perspective projection, and exact 4-sphere hyperplane slicing $r(w_0) = \sqrt{\max(0, R^2 - w_0^2)}$.
- **Epistemic Boundary:** The 2D projection sweep $\pi(x, y, z) = (x, 0, z)$ illustrates information loss under projection, not a physical dimensional-collapse weapon. Real theoretical physics analogues (Coleman–De Luccia false vacuum decay, Bekenstein–Hawking / AdS-CFT holography, LVK extra-dimension damping bounds, and Schwarzschild radius scaling $r_s = 2GM/c^2$) are clearly tagged and cited in `L3`.

---

## 7. v3.0 Complete 4-Book Saga Models (`src/domain/sagaPhysics.ts`)

- **Dense QCD Nuclear Pasta & Neutron Degeneracy Pressure (Act 04):** Maps neutron-star inner-crust baryon density $\rho \in [10^{11}, 3\times 10^{14}]\,\text{g/cm}^3$ across `gnocchi` → `spaghetti` → `lasagna` → `anti-lasagna` → `uniform-core` phases and evaluates degenerate neutron Fermi pressure $P_F = \frac{(3\pi^2)^{2/3}\hbar^2}{5m_n}n_n^{5/3} \sim 10^{33}\,\text{Pa}$, showing why zero-pressure macroscopic strong-interaction matter cannot remain bound without neutron-star gravity.
- **Ultra-Relativistic Photoid & Combined SR/GR Time Dilation (Act 06):** Uses exact algebraic stabilization $1 - \beta^2 = \delta(2-\delta)$ ($\delta = 10^{-n}$) to compute Lorentz factor $\gamma$, kinetic energy $E_k = (\gamma-1)mc^2$ against solar gravitational binding energy $U_\odot = \frac{3GM_\odot^2}{5R_\odot} \approx 2.28\times 10^{41}\,\text{J}$, and combined proper-time dilation $d\tau/dt = \sqrt{1 - \beta^2 - r_s/r}$.
- **Physical Warp Drive Metric Shaping (Act 07):** Evaluates the York expansion scalar $\theta(x,z) = v_s\frac{x}{r}\frac{df}{dr}$ (contraction ahead, expansion behind) and contrasts the **Fuchs–Helmerich–Bobrick–Martire (2024, *CQG* 41, `arXiv:2405.02709`)** subluminal positive-energy solution against superluminal Alcubierre NEC violations.
- **Morris–Thorne Wormhole & Pocket Universe 647 Mass Ledger (Act 09):** Renders the Flamm paraboloid embedding $z(r) = \pm 2\sqrt{b_0(r - b_0)}$ and couples fractional matter withdrawal directly into `integrateCosmology` to demonstrate the critical density turnaround threshold.
- **Calabi–Yau Quintic & Conformal Cyclic Cosmology (Act 10 · Book IV):** Parametric 3D projection of Fermat quintic patches $z_1^5 + z_2^5 = 1 \subset \mathbb{C}^2$ alongside the entropy evolution and conformal crossover framework of **Meissner & Penrose (2025, `arXiv:2503.24263`)**, explicitly tagged as a narrative bridge for Baoshu's authorized sequel *The Redemption of Time*.

