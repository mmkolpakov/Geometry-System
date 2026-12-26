# 星历 · EPHEMERIS · ЭФЕМЕРИДЫ

[English](README.md) · [Русский](README.ru.md) · **简体中文** · **版本 `v36.84.0`**

围绕刘慈欣《三体》三部曲（《三体》《黑暗森林》《死神永生》）与宝树授权续作《三体X·观想之宙》（英译 *The Redemption of Time*）打造的纯前端三维天体物理与宇宙学观测站。在同一个实时三维场景中呈现真实太阳系星历、三体混沌力学、相对论天体物理与现代宇宙学演化（中文 / EN / RU）。

**[打开在线观测站 →](https://mmkolpakov.github.io/Geometry-System/)**

![第 01 幕 — 太阳系与光速尺度](docs/images/red-coast-l1.png)

<details>
<summary>十大场景、智子导览与移动端界面截图（v36.84.0）</summary>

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

第一幕的时间轴从 1957 年延伸至 2420 年。八个时间节点从第一颗人造卫星跨越至掩体城市。所选日期决定可见的航天器和地球夜间灯光的亮度。短期飞行的展示时间有所延长，历史轨道的初始相位仅供示意。

| 幕次 | 场景 | 原著线索 | 真实天体物理模型 |
|------|------|----------|------------------|
| 01 | **红岸尺度** | 1971 年红岸发射、太空电梯、掩体城、冥王星博物馆 | 通用恒星系预设架构（太阳系、`TRAPPIST-1`、半人马座α A+B 及 `Kepler-186` / `ephemeris.star-system.v1` 导入）、VSOP87 / DE440 星历、柯克伍德小行星带、木星特洛伊、柯伊伯带、彗星、NASA 深空探测器与近地轨道 |
| 02 | **三体混沌** | 恒纪元与乱纪元历法困境 | Yoshida-4 辛积分对比 RK4、9 组三维周期解（含 Li & Liao 2025/2026）、蒙哥马利形状球 $S^2$、Stone–Leigh 衰变 |
| 03 | **行星天穹** | 居中大金字塔与对称双列五重石门摆阵 | Hillaire (2020) 球壳大气透射与多次散射 LUT、地方太阳时计时、斯特藩-玻尔兹曼表面辐射平衡温度 |
| 04 | **水滴与强核力** | 强互作用力镜面探测器对决太阳系联合舰队 | 液态水银镜面实时反射银河、木星与局地三维爆炸火球，多段战舰编队与击毁特效，中子星内壳核面食状态方程 |
| 05 | **黑暗森林（盖亚）** | 50 光年咒语与智子瞬时通讯限制 | 18,657 颗真实 Gaia + Hipparcos 恒星、207 颗系外行星、1936 无线电波球面、量子不可通讯定理 |
| 06 | **光粒与时间膨胀** | 恒星瓦解与蓝星 12 天 / 1890 万年时间差 | 相对论引力束缚瓦解阈值（$E_k \ge U_\odot$）、核芯裂解与体积叠加等离子喷流、暗夜凌日行星大气临边散射、史瓦西吸积盘多普勒频移与双相对论时钟 |
| 07 | **曲率与曲速** | “万有引力号”引力波广播与曲率驱动 | 高斯-博内曲面、四极引力波 $h_+$、Bobrick–Martire–Fuchs (2024) 物理曲速解、DESI 2025–2026 + Euclid |
| 08 | **四维与二向箔** | “蓝色空间号”四维伏击与二向箔二维化 | 四维超立方体/正16胞体/霍普夫纤维三维切片、正交二维投影、Eöt-Wash 扭秤与 GW170817 额外维上限 |
| 09 | **647 号小宇宙** | 归零者大宇宙质量归还广播 | 黄金时段低角度日光与田园阴影、莫里斯-索恩深空虫洞门户、宇宙临界密度 $\rho_c$ 坍缩阈值 |
| 10 | **观想之宙** | 十维宇宙记忆与大宇宙重启 | 卡拉比-丘五次流形 $M^4 \times CY_6$ 紧致化投影与 Meissner–Penrose (2025) 共形循环宇宙模型（CCC） |

## 静谧界面与三种阅读深度（同一套实时三维场景）

- **静谧观测台界面：** 桌面（`1440×900`）、平板（`1024×768`）与移动端（`360×780` / `390×844`）默认全屏呈现纯净三维星空；展开 **控制台（`C`）**（平板全高滑块无遮挡、无眉标截断，折叠态配备零依赖 GPU 合成单次轻提示并在 `prefers-reduced-motion` 下静默退化为淡金描边）或 **智子（`T`）**（移动端为 `44px` 圆形满幅肖像与始终可见的 `50dvh` 抽屉底栏，桌面端保留 `4:5` 画框比例）抽屉时，相机通过视锥 `viewOffset` 自动光学居中场景，支持剧情图谱（`M`）键盘导航、3D 立体（`SBS` / 杜波依斯红青立体）与 WebXR。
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

基于 React、TypeScript、Three.js WebGL2（`AgXToneMapping`、66 组编译 GLSL 着色器含光粒体积叠加等离子喷流、Hapke 月壤 BRDF、Hillaire 2020 大气 LUT 与 `?gpu=` 六步渐进式 WebGPU 计算门控）、KaTeX、动态 **智子（Tomoko）** 导览肖像（WebGL2 2.5D，含中/英/俄 30 段 48 kHz Ogg Opus 棚录语音配音，由本地 Apache-2.0 `Qwen3-TTS-12Hz-1.7B-Base` 合成，总计 `985.07 KiB`，通过 `npm run audit:voices` 校验）、7 项工业标准配置导入接口（`CCSDS OMM`、`NORAD 3LE/TLE`、`REBOUND`、`Gaia/IVOA`、`CPL`、`MissionPackV1`、`StarSystemV1`）以及 9 首 `-14 LUFS` Ogg Opus 音乐厅母带配乐（含第 5 轮精修的深空 C 小调冷冽管弦乐 `droplet-menace.ogg` 与 96 BPM 沉思太空后朋克 `kino-pulse.ogg`）构建。天文数据源自 NASA SDO/HMI、NASA/JPL Horizons、ESA Gaia、NASA 系外行星档案馆与 CelesTrak。

**许可协议与强制共同作者署名：** 源代码采用 [**GNU AGPL-3.0-or-later**（含第7条强制共同作者署名条款）](LICENSE)；原创三维模型、交响配乐与文献库采用 [**CC BY-SA 4.0**](LICENSE-ASSETS.md)。任何衍生项目、修改版本或网络部署均须完整保留 [NOTICE](NOTICE) 并明确署名共同作者：**Maksim Maksimovich Kolpakov**（莫斯科物理技术学院科学编程中心，多尔戈普鲁德内）与 **Fedor Maksimovich Kolpakov**（多尔戈普鲁德内第五物理数学中学）。
