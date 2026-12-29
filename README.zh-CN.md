# 星历 · EPHEMERIS · ЭФЕМЕРИДЫ

[English](README.md) · [Русский](README.ru.md) · **简体中文** · **版本 `v36.89.0`**

围绕刘慈欣《三体》三部曲（《三体》《黑暗森林》《死神永生》）与宝树授权续作《三体X·观想之宙》（英译 *The Redemption of Time*）打造的纯前端三维天体物理与宇宙学观测站。在同一个实时三维场景中呈现真实太阳系星历、三体混沌力学、相对论天体物理与现代宇宙学演化（中文 / EN / RU）。

**[打开在线观测站 →](https://mmkolpakov.github.io/Geometry-System/)**

![第 01 幕 — 太阳系与光速尺度](docs/images/red-coast-l1.png)

<details>
<summary>十大场景、智子导览与移动端界面截图（v36.89.0）</summary>

- **第 02 幕 — 三体混沌：** ![三体混沌](docs/images/three-suns-l3.png)
- **第 03 幕 — 三体地平线：** ![行星地表视角](docs/images/surface-sky.png)
- **第 04 幕 — 末日战役与水滴：** ![水滴与联合舰队](docs/images/droplet-qcd.png)
- **第 05 幕 — 太阳邻域星图：** ![盖亚星表三维星空](docs/images/dark-forest-gaia.png)
- **第 06 幕 — 光粒与时间膨胀：** ![光粒与黑洞](docs/images/photoid-time.png)
- **第 07 幕 — 空间曲率与曲速：** ![曲率与物理曲速](docs/images/warp-2024.png)
- **第 08 幕 — 四维切片与二向箔（中文）：** ![二向箔二维坍缩](docs/images/dimensions-zh.png)
- **第 09 幕 — 647 号小宇宙：** ![647 号小宇宙](docs/images/pocket-647.png)
- **第 10 幕 — 共形循环宇宙：** ![CCC 光锥与世代环](docs/images/redemption-ccc.png)
- **动态智子导览（2.5D WebGL2 + 光学视口居中）：** ![智子导览](docs/images/tomoko-narrator.png)
- **移动端响应式界面（360×780）：** ![移动端沉浸界面](docs/images/mobile-entry.png)

</details>

## 十大交互场景

第一幕时间轴涵盖 1957–2420 年，内置 43 项日/小时级高精度航天史条目（17 个历史轨道器，29 项对照 GCAT/CelesTrak 星历零漂移 `< 1 min`），支持年份滑块整年刻度直达 `"exact-flight"`、纪念窗口标识、`endIso` 与生命周期注释，以及 NASA 2026 年 3 月阿尔忒弥斯计划重组。第一性原理相机光学角尺度公式（$\theta_{\text{true}} = 2 \arctan(R_{\text{km}} / D_{\text{km}})$）统一贯穿 `solar-j2000`、`trappist-1`、`alpha-cen-ab` 与用户导入星系。

| 幕次 | 场景 | 原著线索 | 真实天体物理模型 |
|------|------|----------|------------------|
| 01 | **红岸尺度** | 1971 年红岸发射、太空电梯、掩体城、冥王星博物馆 | 第一性原理光学缩放 $\theta_{\text{true}} = 2\arctan(R/D)$ 与单次绘制 Moffat–Airy PSF 星点信标，覆盖太阳系、`TRAPPIST-1`、半人马座α A+B 及 `Kepler-186` / `ephemeris.star-system.v1`；VSOP87 / DE440 星历、2K NASA MODIS 云层与 Black Marble 夜间城市灯光、太阳 $T_{\text{eff}} = 5772\text{ K}$、43 项日/小时级航天器（含环状 `halo_city_ring.glb` 与精修 `ISS`、`JWST`、`Pluto Vault`、`阶梯帆`、`航天飞机`、`暴风雪号`、`东方一号`、`和平号`、`旅行者 1/2`、`帕克`、`天宫`） |
| 02 | **三体混沌** | 恒纪元与乱纪元历法困境 | Yoshida-4 辛积分对比 RK4、9 组三维周期解（含 Li & Liao 2025/2026）、蒙哥马利形状球 $S^2$、Stone–Leigh 衰变 |
| 03 | **行星天穹** | 巨石福柯摆柱阵、砌石大金字塔与浸泡复活 | Hillaire (2020) 球壳大气透射与多次散射 LUT、临边昏暗恒星盘、地方太阳时计时、斯特藩-玻尔兹曼辐射平衡温度 |
| 04 | **水滴与强核力** | 强互作用力镜面探测器对决太阳系联合舰队 | 锐利针尖构型 `droplet_strongforce.glb` 反射银河、木星行星反照光与三维舰体爆炸，钛合金联合舰队与“螳螂号”（*Mantis*）穿梭艇，中子星内壳核面食状态方程 |
| 05 | **黑暗森林（盖亚）** | 50 光年 `187J3X1` 咒语时间线与智子通讯限制 | 18,657 颗真实 Gaia + Hipparcos 恒星（半人马座α `4.344 ly`、比邻星 `4.2465 ly`）、207 颗系外行星、1936 无线电波球面、量子不可通讯定理 |
| 06 | **光粒与时间膨胀** | 恒星瓦解与蓝星 12 天 / 1890 万年时间差 | 相对论引力束缚瓦解（$E_k \ge U_\odot$）、核芯体积叠加等离子喷流、纯黑 `#000000` 克尔 D 形阴影与单层光子环、镂空表圈双相对论时钟 |
| 07 | **曲率与曲速** | “万有引力号”广播、死线尾迹与曲率驱动 | 弯曲空间三角形高斯-博内几何、四极引力波 $h_+$、Bobrick–Martire–Fuchs (2024) 物理曲速、无缝死线尾迹、DESI 2025–2026（含 Aguado 2026 DESI 1917，`arXiv:2612.29532`）+ Euclid |
| 08 | **四维与二向箔** | “蓝色空间号”四维伏击与二向箔二维化 | 四维多胞体与霍普夫纤维三维切片、四维液态铬水滴、虹彩二向箔、梵高星空风格木星/土星二维壁画、Eöt-Wash 与 GW170817 额外维上限 |
| 09 | **647 号小宇宙** | 归零者大宇宙质量归还广播 | `512²` Cycles AO 田园生态（`pocket_universe_647.glb`）、贴地菜园与林地树丛、镌刻归零者黑曜石门户、莫里斯-索恩虫洞与临界密度 $\rho_c$ 平衡 |
| 10 | **观想之宙** | 明确第四部（宝树《观想之宙》）正典边界、十维流形与重启 | 黄铜卡拉比-丘五次流形星盘与清晰 Meissner–Penrose (2025) 共形循环宇宙霍金环（CCC） |

## 静谧界面与三种阅读深度（同一套实时三维场景）

- **静谧观测台界面：** 桌面（`1440×900`）、平板（`1024×768`）与移动端（`360×780` / `390×844`）默认全屏呈现纯净三维星空；展开 **控制台（`C`）**（平板全高滑块无遮挡、无眉标截断，折叠态配备零依赖 GPU 合成单次轻提示并在 `prefers-reduced-motion` 下静默退化为淡金描边）或 **智子（`T`）**（移动端为 `44px` 圆形满幅肖像与始终可见的 `50dvh` 抽屉底栏，桌面端保留 `4:5` 画框比例，并由集中式 `3.6 s` `min-dwell` 字幕调度器与 `QuietPostActionTray` 定高布局实现智子卡片 `0 px` 垂直零跳动）抽屉时，相机通过视锥 `viewOffset` 自动光学居中场景，支持剧情图谱（`M`）键盘导航、3D 立体（`SBS` / 杜波依斯红青立体）与 WebXR。
- **基础（`1`）：** 零公式直觉物理与交互体验，适合初学者与中学阶段。
- **模型（`2`）：** KaTeX 核心物理方程与实时形状球、赫罗图、宇宙膨胀曲线。
- **前沿（`3`）：** 数值守恒误差诊断、2024–2026 前沿论文索引（`arXiv`）及 CSV 数据导出。

## 操控与本地运行

- **三维操作：** 鼠标左键拖拽旋转、滚轮或双指缩放（三体地表控制望远镜光学倍率）、点击天体飞近聚焦。
- **快捷键：** `←` / `→` 切换幕次 · `1` / `2` / `3` 深度 · `C` 仿真控制台 · `T` 智子导览 · `M` 剧情图谱与经典场景 · `H` 或 `P` 纯净模式并保存 4K PNG 壁纸 · `F` 浏览器全屏 · `Esc` 关闭弹窗 / 退出 3D 立体。

```bash
npm install
npm run dev
npm run build
npm test
npm run audit:matrix
npm run audit:voices
npm run update:readme-shots
```

- **质量与界面矩阵：** [测试与验证矩阵](docs/TEST_MATRIX.md) · [UX/UI 矩阵](docs/UX_UI_MATRIX.md)（通过 `npm run audit:matrix`、Vitest 与 Playwright 视觉测试自动校验）。

基于 React、TypeScript、Three.js WebGL2（`AgXToneMapping`、**72/72** 组编译 GLSL 着色器、**20/20** 项 Draco+WebP GLB 模型均分 `100/100`、`68/95` 图元、`0` 孤立资产、**26** 张离线打包纹理含 2K NASA MODIS `earth-clouds.webp` 与 Black Marble `earth-city-lights.webp`、`?gpu=` 六步渐进式 WebGPU 计算门控、`dist = 20.44 MB <= 22.00 MB`、`44/44` Vitest 文件 / `367/367` 测试通过、`266` 模块 `0` 条依赖违规、`0/0` 水平堆叠代码行）、KaTeX、动态 **智子（Tomoko）** 导览肖像（WebGL2 2.5D，含中/英/俄全部 30/30 段 48 kHz Ogg Opus 棚录语音配音，由本地 Apache-2.0 `Qwen3-TTS-12Hz-1.7B-Base` 融合俄语 `U+0301` 重音 LoRA 与沉静低女中音参考锚点重新合成，`1,085,229 B <= 1,100,000 B`，`npm run audit:voices` 与 `audit:voices-prosody` 全部 `30/30` V1/V2/V3 通过）、7 项工业标准配置导入接口（`CCSDS OMM`、`NORAD 3LE/TLE`、`REBOUND`、`Gaia/IVOA`、`CPL`、`MissionPackV1`、`StarSystemV1`）以及 9 首棚录母带（`-15.4` 至 `-14.1 LUFS`）Ogg Opus 音乐厅配乐（`7,054,508 B` / `6.73 MiB`、`1,065.7 s`，本地离线 `ACE-Music-V1-Flash Q8_0`，`9/9 audit:concert --strict PASS`，反电子蜂鸣物理 `A6` + Meta Audiobox `O1` [均值 `PC 5.28` / `CE 7.48` / `PQ 7.97`] + 本地 CED AudioSet `O2` + 动态弧线 `A5` 全部 `9/9 PASS`；完整 `A1–A6` 严格诊断为 `1/9`，其余 `A1–A4` 结构细节公开记录于 [docs/MUSIC_BENCHMARK.md](docs/MUSIC_BENCHMARK.md)）构建。天文数据源自 NASA SDO/HMI、NASA MODIS 与 Black Marble、NASA/JPL Horizons、ESA Gaia、NASA 系外行星档案馆、GCAT 与 CelesTrak。

**许可协议与强制共同作者署名：** 源代码采用 [**GNU AGPL-3.0-or-later**（含第7条强制共同作者署名条款）](LICENSE)；原创三维模型、交响配乐与文献库采用 [**CC BY-SA 4.0**](LICENSE-ASSETS.md)。任何衍生项目、修改版本或网络部署均须完整保留 [NOTICE](NOTICE) 并明确署名共同作者：**Maksim Maksimovich Kolpakov**（莫斯科物理技术学院科学编程中心，多尔戈普鲁德内）与 **Fedor Maksimovich Kolpakov**（多尔戈普鲁德内第五物理数学中学）。
