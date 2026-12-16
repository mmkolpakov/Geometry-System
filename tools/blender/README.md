# Blender 4.5 LTS Offline Remastering Pipeline (GitHub Pages Pure Static)

Конвейер офлайн-подготовки 3D-ассетов для домашнего ПК (**без Cloudflare, без серверного рендера, 100% статика GitHub Pages**, общий бюджет заменяемых GLB ≤ 5 МБ, весь `dist/` ≤ 15 МБ).

## 1. Требования на домашнем ПК
- **Blender 4.5 LTS**
- **Node.js >= 22.12** и `@gltf-transform/cli`:
  ```bash
  npm install -g @gltf-transform/cli
  ```
- **Khronos glTF Validator** (`gltf_validator` — опционально, рекомендуется перед коммитом)

## 2. Пошаговый запуск

```bash
# 1. Сложить исходные 6 моделей NASA (`.glb` / `.fbx` / `.obj`) в originals/
mkdir -p originals staging public/models
cp public/models/*.glb originals/

# 2. Прогнать Blender 4.5 LTS в headless-режиме (нормировка, иерархия, чистые UV, Principled BSDF, запекание)
blender --background --factory-startup --python tools/blender/remaster.py -- \
  --manifest tools/blender/manifest.json --input originals --output staging

# 3. Оптимизация и сжатие в WebP + Draco (один проход, квантизация 16/10/14)
for f in staging/*.glb; do
  base="$(basename "$f")"
  gltf-transform dedup "$f" "$f.dedup.glb"
  gltf-transform prune "$f.dedup.glb" "$f.prune.glb"
  gltf-transform webp "$f.prune.glb" "$f.webp.glb" --quality 85
  gltf-transform draco "$f.webp.glb" "public/models/$base" \
    --quantize-position 16 --quantize-normal 10 --quantize-texcoord 14
  rm -f "$f.dedup.glb" "$f.prune.glb" "$f.webp.glb"
done

# 4. Проверка бинарных заголовков, текстур и потолка dist <= 15 MB
npm run build && npm run validate:assets
```

## 3. Что делает движок Ephemeris автоматически
- `src/engine/assetRegistry.ts` загружает модели через `GLTFLoader` + локальный декодер WASM в `public/draco/`.
- Ассеты, помеченные `remastered: true` (или уже содержащие `m.map`), не затрагиваются эвристикой материалов.
- При обрыве сети или отсутствии файла движок мгновенно использует встроенные процедурные модели без ошибок в консоли.
