# Инвентаризация 3D-моделей и метрики качества (Ephemeris `v33.0.0`)

Документ фиксирует полный реестр всех 19 production-моделей `.glb`, оставшихся процедурных сборок Three.js, источники перекрёстного опыления (NASA 3D Resources Public Domain) и количественные метрики **базовой ремастеризации (`v31.0.0` → `v32.0.0`, без изменений GLB в `v33.0.0`)**.

---

## 1. Сводные метрики: `v31.0.0` → `v32.0.0`

| Метрика | `v31.0.0` | `v32.0.0` | Дельта |
|---|---:|---:|---:|
| Всего `.glb` в `public/models/` | `17` | **`19`** | `+2` героя Blender |
| `remastered` (Cycles AO + Normal + WebP + Draco) | `12 / 17` (`70.6%`) | **`19 / 19` (`100%`)** | **`+29.4 п.п.`** |
| Неиспользуемые модели (`orphans`) | `1` (`juno.glb`) | **`0`** | **`-1`** (`juno.glb` → `europa-clipper`) |
| Всего примитивов (draw calls) | `160` | **`65`** | **`-59.4%` (`-95`)** |
| Всего треугольников (5 NASA GLB) | `372 703` | **`99 012`** | **`-73.4%` (`3.8×` легче)** |
| Суммарный вес `.glb` (5 NASA GLB) | `2 415.1 KB` | **`1 618.0 KB`** | **`-797.1 KB` (`-33.0%`)** |
| Суммарный вес всех `.glb` | `5 368 KB` | **`4 733.1 KB`** | **`-634.9 KB`** |
| Средняя оценка `npm run audit:models` | ~`74 / 100` | **`98.9 / 100`** | **`+24.9`** |
| Обрезка формул в матрице `73/73` (`clippedKatex`) | `4` | проверка в smoke | цель `0` |
| Бюджет `dist/` (GitHub Pages) | `19.85 MB` | `<= 22.00 MB` | жёсткий gate |

---

## 2. Полный реестр всех 19 `.glb`-моделей (проверяется `npm run audit:models`)

Методология оценки (`scripts/score-models.mjs`, `0–100`):
- **Draw-call efficiency (`25`)**: `<= 4` prims → 25 · `<= 8` → 20 · `<= 16` → 14 · `<= 24` → 8 · `> 24` → 2
- **Byte & tri budget (`25`)**: Draco `+10` · `<= 450 KB` `+10` · `<= 45k tris` `+5`
- **PBR completeness (`25`)**: `normalTexture` `+10` · `occlusionTexture` `+10` · WebP-only или аналитический шейдер `+5`
- **Pipeline hygiene (`15`)**: `remastered` `+8` · glTF2+Draco `+4` · `mats <= 8` `+3`
- **Active mount coverage (`10`)**: смонтирован в `src/engine/` `+10` · orphan `0`

| Модель | Размер (KB) | Примитивы | Треугольники | PBR / Карты | Происхождение и лицензия | Где смонтирована | Балл |
|---|---:|---:|---:|---|---|---|---:|
| `iss.glb` | `373.4` | `5` | `30 013` | `NAW` (10 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (МКС) | **`95`** |
| `jwst.glb` | `351.0` | `7` | `15 005` | `NAW` (14 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (JWST L2) | **`95`** |
| `voyager.glb` | `355.2` | `4` | `17 998` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (Voyager 1/2) | **`100`** |
| `juno.glb` | `278.8` | `4` | `17 998` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (`europa-clipper`) | **`100`** |
| `parker.glb` | `259.6` | `3` | `17 998` | `NAW` (6 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (Parker) | **`100`** |
| `cassini.glb` | `123.4` | `1` | `9 199` | `NAW` (2 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (`new-horizons`) | **`100`** |
| `trisolaris_citadel.glb` | `306.6` | `3` | `13 944` | `NAW` (9 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SurfaceSkyScene.ts` (Акт 03) | **`100`** |
| `dreadnought_hero.glb` | `393.6` | `2` | `2 356` | `NAW` (4 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `natural_selection_cruiser.glb` | `382.2` | `2` | `1 128` | `NAW` (4 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `gravity_gw_frigate.glb` | `385.2` | `2` | `1 852` | `NAW` (4 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `asian_fleet_ring_carrier.glb` | `393.7` | `2` | `2 560` | `NAW` (4 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts` (Акт 04) | **`100`** |
| `staircase_sail_probe.glb` | `74.3` | `4` | `1 036` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (зонд «Лестница») | **`100`** |
| `droplet_strongforce.glb` | `15.0` | `1` | `9 088` | `mirror-glsl` | Ephemeris Blender 4.5 + `DROPLET_MIRROR` | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `bunker_oneill.glb` | `167.8` | `4` | `7 488` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (Бункеры / Halo City) | **`100`** |
| `space_elevator_terminal.glb` | `157.2` | `6` | `4 268` | `NAW` (8 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (космолифты) | **`95`** |
| `tiangong_css.glb` | `181.8` | `4` | `8 836` | `NAW` (8 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarSatellitesController.ts` (Тяньгун) | **`100`** |
| `curvature_halo.glb` | `398.4` | `2` | `3 536` | `NAW` (4 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `spacecraftModels.ts` (Акт 07 / 08 «Halo») | **`100`** |
| `gw_relay_antenna.glb` | `75.7` | `5` | `3 864` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts` (Акт 04, антенны Меченосца) | **`95`** |
| `pluto_vault_memorial.glb` | `60.2` | `4` | `1 176` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (Акт 01, музей Плутона) | **`100`** |

> Легенда PBR: `N` = tangent `normalTexture`, `A` = `occlusionTexture`, `W` = только `image/webp`.

---

## 3. Оставшиеся процедурные сборки Three.js (осознанный инженерный выбор)

| Сборка | Файл | Почему остаётся процедурной |
|---|---|---|
| Флот Судного дня (2 000 кораблей) | `spacecraftModels.ts` | 2-уровневый `InstancedMesh` (5 draw calls вместо 2 000 отдельных GLB) |
| Группировки `Starlink` и `GLONASS` | `SolarSatellitesController.ts` | Тысячи реальных NORAD GP орбит в одном `InstancedMesh` |
| `Arktika-M 1` и `Roadster/Starman` | `orbitalModels.ts` | Компактные вторичные аппараты на орбитах; при желании — кандидаты `v33` |
| Ядерная паста (5 фаз КХД) | `droplet/NuclearPastaModule.ts` | Параметрические изоповерхности от плотности коры $\rho$ |
| 4D-политопы / Расслоение Хопфа / Калаби–Яу / Кротовая нора | `DimensionsScene.ts`, `PocketUniverseScene.ts`, `RedemptionCCCScene.ts` | Непрерывная живая математика ($\mathbb{R}^4 \to \mathbb{R}^3$, Flamm, квинтика Ферма) |
| Fallback-конструкторы (`buildISSStation`, `buildJWSTObservatory`, `buildGWTransmitter`, `buildPlutoVaultBeacon`, etc.) | `orbitalModels.ts`, `spacecraftModels.ts` | Мгновенный первый кадр без мерцания до асинхронной загрузки Draco GLB |

---

## 4. Кандидаты на дальнейшее перекрёстное опыление (`v33+`)

1. **NASA `Hubble Space Telescope (B).glb`** и **`Deep Space Network 70-meter.glb`** (подтверждены в `nasa/NASA-3D-Resources`) — радиотелескоп «Красного берега» и культовая орбитальная обсерватория.
2. **NASA `Gateway`** / **`Lunar Reconnaissance Orbiter (B)`** — детализация окололунного присутствия.
3. **Замена stand-in** `cassini.glb` → собственный GLB **`New Horizons`** и `juno.glb` → собственный GLB **`Europa Clipper`** при появлении компактных официальных GLB с подходящей лицензией.
4. **Автоматический прогон `npm run audit:models`** встроен в релизный цикл рядом с `npm run validate:assets`.
