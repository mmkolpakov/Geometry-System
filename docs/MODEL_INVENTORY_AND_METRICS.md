# Инвентаризация 3D-моделей и метрики качества (Ephemeris `v33.24.0`)

Документ фиксирует полный реестр всех **20 production-моделей `.glb`** (`100 / 100` по `npm run audit:models`), оставшихся процедурных сборок Three.js, источники перекрёстного опыления (NASA 3D Resources Public Domain) и актуальные метрики сборки.

---

## 1. Сводные метрики: `v31.0.0` → `v33.18.0`

| Метрика | `v31.0.0` | `v33.18.0` | Дельта |
|---|---:|---:|---:|
| Всего `.glb` в `public/models/` | `17` | **`20`** | `+3` героя Blender (`pocket_universe_647`, др.) |
| `remastered` (Cycles AO + Normal + WebP + Draco) | `12 / 17` (`70.6%`) | **`20 / 20` (`100%`)** | **`+29.4 п.п.`** |
| Неиспользуемые модели (`orphans`) | `1` (`juno.glb`) | **`0`** | **`-1`** (`juno.glb` → `europa-clipper`) |
| Всего примитивов (draw calls) | `160` | **`63`** | **`-60.6%` (`-97`)** |
| Всего треугольников (20 GLB) | ~`430 000` | **`233 944`** | Оптимизировано с Draco-сжатием |
| Суммарный вес всех `.glb` | `5 368 KB` | **`5 216.1 KB`** | **`-151.9 KB`** при +3 моделях и компактной Cycles-фаске Pocket 647 |
| Средняя оценка `npm run audit:models` | ~`74 / 100` | **`100 / 100`** | **`+26.0`** |
| Обрезка формул (`clippedKatex`) / перекрытия подписей | `4` | **`0`** | Чисто по матрице |
| Бюджет `dist/` (GitHub Pages) | `19.85 MB` | **`21.41 MB <= 22.00 MB`** | Жёсткий CI gate |

---

## 2. Полный реестр всех 20 `.glb`-моделей (проверяется `npm run audit:models`)

Методология оценки (`scripts/score-models.mjs`, `0–100`):
- **Draw-call efficiency (`25`)**: `<= 4` prims → 25 · `<= 8` → 20 · `<= 16` → 14 · `<= 24` → 8 · `> 24` → 2
- **Byte & tri budget (`25`)**: Draco `+10` · `<= 450 KB` `+10` · `<= 45k tris` `+5`
- **PBR completeness (`25`)**: `normalTexture` `+10` · `occlusionTexture` `+10` · WebP-only или аналитический шейдер `+5`
- **Pipeline hygiene (`15`)**: `remastered` `+8` · glTF2+Draco `+4` · `mats <= 8` `+3`
- **Active mount coverage (`10`)**: смонтирован в `src/engine/` `+10` · orphan `0`

| Модель | Размер (KB) | Примитивы | Треугольники | PBR / Карты | Происхождение и лицензия | Где смонтирована | Балл |
|---|---:|---:|---:|---|---|---|---:|
| `asian_fleet_ring_carrier.glb` | `286.6` | `2` | `10 008` | `NAW` (5 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts` (Акт 04) | **`100`** |
| `bunker_oneill.glb` | `259.4` | `4` | `12 596` | `NAW` (9 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (Бункеры / Halo City) | **`100`** |
| `cassini.glb` | `234.7` | `4` | `9 199` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (`new-horizons`) | **`100`** |
| `curvature_halo.glb` | `272.0` | `2` | `8 316` | `NAW` (5 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `spacecraftModels.ts` (Акты 06 / 07 / 08 «Halo») | **`100`** |
| `dreadnought_hero.glb` | `295.1` | `2` | `9 372` | `NAW` (5 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `droplet_strongforce.glb` | `15.0` | `1` | `9 088` | `mirror-glsl` | Ephemeris Blender 4.5 + `DROPLET_MIRROR` | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `gravity_gw_frigate.glb` | `282.3` | `2` | `8 252` | `NAW` (5 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts`, `SolarEraStructures.ts` | **`100`** |
| `gw_relay_antenna.glb` | `126.8` | `4` | `5 448` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts` (Акт 04, антенны Меченосца) | **`100`** |
| `iss.glb` | `390.0` | `4` | `29 978` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (МКС) | **`100`** |
| `juno.glb` | `347.4` | `4` | `17 998` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (`europa-clipper`) | **`100`** |
| `jwst.glb` | `350.7` | `4` | `14 997` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (JWST L2) | **`100`** |
| `natural_selection_cruiser.glb` | `258.9` | `2` | `6 008` | `NAW` (5 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `DropletQCDScene.ts`, `SolarEraStructures.ts`, `DimensionsScene.ts` | **`100`** |
| `parker.glb` | `338.3` | `3` | `17 998` | `NAW` (6 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (Parker) | **`100`** |
| `pluto_vault_memorial.glb` | `100.6` | `4` | `2 160` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts`, `DimensionsScene.ts` (музей Плутона) | **`100`** |
| `pocket_universe_647.glb` | `401.1` | `2` | `13 424` | `NAW` (6 WebP) | Ephemeris Blender 4.5 + Poly Haven CC0 PBR | `PocketUniverseScene.ts` (Акт 09, Вселенная 647) | **`100`** |
| `space_elevator_terminal.glb` | `206.8` | `4` | `11 976` | `NAW` (9 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (космолифты) | **`100`** |
| `staircase_sail_probe.glb` | `98.1` | `4` | `2 948` | `NAW` (6 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarEraStructures.ts` (зонд «Лестница») | **`100`** |
| `tiangong_css.glb` | `239.0` | `4` | `10 928` | `NAW` (12 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SolarSatellitesController.ts` (Тяньгун) | **`100`** |
| `trisolaris_citadel.glb` | `411.3` | `3` | `16 664` | `NAW` (9 WebP) | Ephemeris Blender 4.5 (CC0/MIT) | `SurfaceSkyScene.ts` (Акт 03, 1024² Cycles-фаски) | **`100`** |
| `voyager.glb` | `417.1` | `4` | `17 998` | `NAW` (8 WebP) | NASA 3D Resources (PD), ремастер Blender 4.5 | `SolarSatellitesController.ts` (Voyager 1/2) | **`100`** |

> Легенда PBR: `N` = tangent `normalTexture`, `A` = `occlusionTexture`, `W` = только `image/webp`.

---

## 3. Оставшиеся процедурные сборки Three.js (осознанный инженерный выбор)

| Сборка | Файл | Почему остаётся процедурной |
|---|---|---|
| Флот Судного дня (2 000 кораблей) | `spacecraftModels.ts` | 2-уровневый `InstancedMesh` (5 draw calls вместо 2 000 отдельных GLB) |
| Группировки `Starlink` и `GLONASS` | `SolarSatellitesController.ts` | Тысячи реальных NORAD GP орбит в одном `InstancedMesh` |
| `Arktika-M 1` и `Roadster/Starman` | `orbitalModels.ts` | Компактные вторичные аппараты на орбитах |
| Колышущаяся пшеница / трава (Акт 09) | `PocketUniverseScene.ts` | 1-draw-call `InstancedMesh` с GPU-ветром (`0 KB` веса GLB) |

---

## 4. Воспроизводимость конвейера

```bash
# Ремастер 6 моделей NASA (staging -> public/models/*.glb)
blender --background --python tools/blender/remaster_nasa_glbs.py

# Ремастер всех Blender-героев, кораблей флота и Вселенной 647
blender --background --python tools/blender/build_v16_heroes.py
blender --background --python scripts/build-warships-blender.py
blender --background --python scripts/build-pocket647-blender.py

# Мастеринг 9 концертных 48 kHz VBR-треков + валидация ассетов
node scripts/build-concert-tracks.mjs
npm run audit:models
npm run validate:assets
```
