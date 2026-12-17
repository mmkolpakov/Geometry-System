# 星历 · EPHEMERIS · ЭФЕМЕРИДЫ (v14.0)

[English](README.md) · [Русский](README.ru.md) · **简体中文**

以刘慈欣《三体》三部曲（*《三体》《黑暗森林》《死神永生》*）与宝树授权续作*《观想之宙》*为叙事线索的纯前端三维天体物理与宇宙学观测站。基于模块化 Three.js（最高 4K NASA/JPL 天体贴图与 HDR 着色器管线、NASA 官方 `.glb` 航天器模型）、由 CC0 VSCO 2 CE 真实交响录音在音乐厅混响卷积母带化的五首音轨与 Web Worker 动力学引擎构建，支持简体中文、俄语与英语切换。

[在线观测站 (GitHub Pages)](https://mmkolpakov.github.io/Geometry-System/) · [科学规范与设计契约 (DESIGN_CONTRACT.md)](DESIGN_CONTRACT.md) · [数学与物理模型文档 (docs/models.md)](docs/models.md)

---

## 架构、电影级着色器与工程优化 (v14.0)

- **概览与 1:1 真实物理尺度联动及开普勒速度层级：** 第 01 幕校准太阳半径（`0.068` < 水星近日点 `0.129`）、谷神星（`0.0038`）、冥王星地球文明博物馆（`0.24` / `0.0255`）、倾角同步地球自转的太空电梯（`23.44°`）、木星 L2“星环城”、掩体城群、格洛纳斯中轨道（`a = 0.255` 高于近地空间站）及月球/木卫亚时标，确保“人造卫星 > 地球自转 > 月球”的严格开普勒次序且无频闪。
- **第 01 幕 ↔ 第 04 幕末日战役空间连续性：** 危机纪元在木星前展示人类舰队与“水滴”并支持一键直达第 04 幕**末日战役**与反向跳转；第 04 幕背景同步呈现远方太阳、四颗伽利略卫星（`Io`、`Europa`、`Ganymede`、`Callisto`）、远景土星光环与黄道弧（执剑人模式增设月球）。
- **已验证周期三体解与蒙哥马利形状球 ($S^2$)：** 第 02 幕收录 9 组经 Yoshida-4 9,100 步数值验证无穿插（`relE < 10⁻⁴`）的三维预设，涵盖 **布鲁克 A2 (1975)**、**Broucke–Hénon 玫瑰轨**、**Lidov–Kozai 3D (62°)** 与 **Li & Liao 三维钢琴三重奏 (`arXiv:2508.08568`)**，实时绘制 $S^2$ 构型轨迹。
- **壁纸级光线追踪着色器与 4K PNG 拍照模式：** 域畸变三维**银河**暗尘缝、随 DPR 自适应十字星芒的 **18,657 颗盖亚恒星**、HDR 太阳磁耀斑纤维、瑞利+米氏散射+维纳斯带的三日天穹与高温收缩湖盆、`CubeCamera` 水滴反射与激光跳弹、**72 步史瓦西零测地线卡冈图雅**（`r_ph = 1.52 r_s`、四倍频开普勒吸积盘、爱因斯坦弧畸变背景）以及《星夜》漩涡笔触**二向箔**；按 `H` 或 `P` 进入纯净视图并一键保存无 UI 界面 **4K PNG 壁纸**。
- **按需代码分割与零闪烁移动端适配：** 第 02–10 幕场景与控制面板全部通过动态 `import()` 与 `React.lazy` 懒加载，阴影贴图按需重绘，曲面引力波完全在顶点着色器计算，移动端顶栏收拢为两行 `≤ 92 px` 且三维标注严格不越界。
- **基于 CC0 真实交响录音母带化的五首音乐厅级配乐：** 内置 *随场景切换*、*星际穿越 (管风琴)*、*范吉利斯 Cosmos (CS-80)*、*Kino 脉冲*、*飞向太空 / 80s* 与 *极简主义*，采用 VSCO 2 CE 真实室内乐团多采样加音乐厅脉冲响应卷积母带，并由零延迟 Web Audio 桥接实现无缝淡入淡出。

---

## 渐进式认知分层 (`L1` / `L2` / `L3`)

十个幕次共用同一套实时三维场景，只随层级切换推导深度与科学遥测数据：

- **`基础`（直观科普）：** 无公式直接交互——太阳系真实光速尺度、三体微扰、自由仰望三星地平线、水滴探测器与中子星核面食相变、宇宙总质量账本。
- **`模型`（高中 / 本科物理）：** KaTeX 展示牛顿引力、辐射平衡、史瓦西时间膨胀、高斯-博内曲率与莫里斯-索恩虫洞方程，配合实时二维 Gaia 赫罗图与弗里德曼演化曲线。
- **`前沿`（科研级 · 2026年12月）：** 等力计算成本下的辛算法 **Yoshida-4** 对比 **RK4**、庞加莱截面、**Stone–Leigh–Kol–Ginat–Perets** 160次混沌衰变统计对比 $f(e)=2e$、**Gaia DR3/Hipparcos** 三维星表与 **NASA 系外行星档案馆**、**JWST MIRI 半人马座α星 A (C1/S1)**、相对论核面食状态方程、**Bobrick–Martire–Fuchs (2024, `arXiv:2405.02709`)** 物理曲速壳层、**DESI 2025–2026 ($w_0, w_a$) + ESA Euclid** 二阶弗里德曼 RK4 积分器、**LVK GWTC-5.0 / LISA** 引力波应变基准、**量子不可通讯定理**偏迹验算、**Meissner & Penrose (2025, `arXiv:2503.24263`)** 共形循环宇宙学（CCC）及 CSV 导出。

---

## 观测站实景截图 (v11.0)

<img src="docs/images/red-coast-l1.png" alt="第01幕：真实历元太阳系与 NASA 航天器模型" width="860">

*第01幕（`L1`，RU）：VSOP87 实测轨道与 NASA GLB 探测器（`ISS`、`JWST`、`旅行者1/2号`、`新视野号`、`木卫二快船`）、主小行星带及纪元切换。*

<img src="docs/images/three-suns-l3.png" alt="第02幕：三维混沌三体系统、引力势阱、Yoshida-4 与庞加莱截面" width="860">

*第02幕（`L3`，EN）：三颗无相互穿插的黑体恒星与对应的三维引力势阱 $\Phi(x,z)$，下方实时对比 Yoshida-4 与 RK4 漂移及衰变统计。*

<img src="docs/images/surface-sky.png" alt="第03幕：三体行星地表山脊与冰川湖泊上方的三颗恒星" width="860">

*第03幕（`L1`，RU）：三颗定向光照恒星照亮山地、反射湖盆与多级巨大摆金字塔，天色与气温随斯特藩-玻尔兹曼辐射平衡实时变化。*

<img src="docs/images/droplet-qcd.png" alt="第04幕：实时 CubeCamera 镜面水滴、PBR 战舰编队与中子星 QCD 核面食" width="860">

*第04幕（`L2`，RU）：具备 `CubeCamera` 实时环境反射的镜面“水滴”清晰映出木星条纹与星空，对照末日战役战舰方阵与核面食相变。*

<img src="docs/images/dark-forest-gaia.png" alt="第05幕：18,657 颗真实 Gaia 恒星、无线电波球面与二维赫罗图" width="860">

*第05幕（`L2`，EN）：18,657 颗 Gaia/Hipparcos 真实三维恒星、1936–2026 年向外扩散的地球无线电波球面与联动二维赫罗图。*

<img src="docs/images/photoid-time.png" alt="第06幕：相对论光粒光锥、卡冈图雅吸积盘与双时钟" width="860">

*第06幕（`L2`，EN）：相对论光粒光行差激波锥（$1/\gamma$）、精确多普勒与引力红移加权的卡冈图雅吸积盘，以及狭义与广义相对论联合时间膨胀时钟。*

<img src="docs/images/warp-2024.png" alt="第07幕：Bobrick-Martire-Fuchs 2024 物理曲速泡度规与 DESI 2026 宇宙学" width="860">

*第07幕（`L3`，EN）：三维曲速压缩/膨胀壳层对比 Bobrick–Martire–Fuchs (2024) 正能量亚光速解与超光速 NEC 破缺，附 DESI/Euclid 宇宙学与 LVK/LISA 应变对照。*

<img src="docs/images/dimensions-zh.png" alt="第08幕：四维超立方体切片、蓝色空间号伏击水滴与二向箔二维画卷坍缩" width="860">

*第08幕（`L2`，简体中文 · 第三部）：实例化四维超立方体与四维球截面揭示水滴密封内部，叠加星夜油画风格二向箔二维化扫描与曲率逃逸中的星环号。*

<img src="docs/images/pocket-647.png" alt="第09幕：通往647号小宇宙的莫里斯-索恩虫洞与宇宙质量账本" width="860">

*第09幕（`L2`，RU）：莫里斯-索恩虫洞嵌入曲面与引力透镜入口，滑块直接联动弗里德曼宇宙坍缩重启阈值。*

<img src="docs/images/redemption-ccc.png" alt="第10幕：十维卡拉比-丘流形投影与 Meissner-Penrose 2025 共形循环宇宙" width="860">

*第10幕（`L3`，简体中文 · 第四部）：卡拉比-丘五次流形（$z_1^5 + z_2^5 = 1$）参数投影，以及 Meissner & Penrose (2025) 世代熵增演化。*

---

## 跨越三部曲与续作的十个幕次

| 幕次 | 卷册 | 物理内核与三维交互 | 科学边界 |
| --- | --- | --- | --- |
| **01. 红岸尺度** | 第一至三部 | 实时 VSOP87 太阳系、**2026年12月 NORAD/CelesTrak 与 JPL Horizons 实测轨道**（`ISS` GLB、`天宫空间站`、`北极-M`、`格洛纳斯`、`星链`、`JWST` GLB、`Starman`、`Europa Clipper`/`Juno` GLB、`旅行者1/2号` GLB、`新视野号`/`Cassini` GLB），支持切换**危机/掩体纪元** | 已验证物理 |
| **02. 三体混沌** | 第一部 | Web Worker 三维 N 体（混沌三星、半人马座α A/B/比邻星 + JWST C1/S1、8字解、拉格朗日解、飞蛾一号 I.A.2）、关联势阱 $\Phi(x,z)$、Yoshida-4 vs RK4、双星 $\Delta v_x$、庞加莱截面、Stone–Leigh 系综 | 2026 科学前沿 |
| **03. 行星天穹** | 第一部 | 自由视角三日天穹、PBR 玄武岩山脊、微风湖泊与**多级黑曜石巨型钟摆金字塔**、实时斯特藩-玻尔兹曼 $T_{\text{eq}}$ | 已验证物理 |
| **04. 水滴与强核力** | 第二部 | `CubeCamera` 实时镜面反射 3.5米“水滴”、PBR 贴图恒星战舰方阵与**末日战役拦截** + **核面食**相变及 $P_F$ | 2026 科学前沿 |
| **05. 太阳邻域与黑暗森林** | 第二部 | 18,657 颗 Gaia/Hipparcos 恒星、207 颗系外行星、1936–2100 无线电球面、联动**赫罗图**、$2d/c$ 通信延迟与量子不可通讯偏迹证明 | 2026 科学前沿 |
| **06. 光粒与时间膨胀** | 第三部 | 切伦科夫冲击锥、超阈值恒星瓦解与行星脱离 ($E_k \ge U_\odot$)、史瓦西零测地线光线追踪黑洞（卡冈图雅）与光子环 + 狭/广义相对论时钟 | 已验证物理 |
| **07. 曲率、曲速 (2024)、引力波与宇宙学** | II–III | 闭合球面网格与体积 `TubeGeometry` 测地线、**Bobrick–Martire–Fuchs (2024)** 物理曲速泡、四极 $h_+$ 环、LVK GWTC-5.0 / LISA 基准、二阶弗里德曼 RK4 积分器 | 2026 科学前沿 |
| **08. 四维碎片与二维投影** | III | 实例化金属圆柱连杆 4D 超立方体、四维球切片 $r(w_0)$、太阳系 3D → 2D 投影扫描，对照伪真空衰变与 AdS/CFT 全息原理 | 科幻与科学之桥 |
| **09. 647号小宇宙** | III–IV | **莫里斯-索恩虫洞喉部** + 引力透镜球体，实时接入宇宙临界密度 $\rho_c$ 坍缩判据 | 科幻与科学之桥 |
| **10. 观想之宙：十维与 CCC** | IV（宝树） | **卡拉比-丘五次流形** ($z_1^5+z_2^5=1$) 与 **Meissner & Penrose (2025)** 共形循环宇宙熵演 | 第四部 · 科学之桥 |

---

## 快捷键与本地运行

- `←` / `→` — 切换幕次 · `M` — 打开或关闭**全系列星图** · `1` / `2` / `3` — 切换 `L1` / `L2` / `L3` · `H` / `P` — 纯净演示视图与 4K PNG 壁纸保存 · 点击场景内行星或恒星即可平滑飞掠。

```sh
git clone https://github.com/mmkolpakov/Geometry-System.git
cd Geometry-System
npm ci
npm run dev           # 启动本地观测站 http://localhost:3000
npm run bake:data     # 更新 Gaia / NASA Exoplanet Archive / JPL Horizons 数据集
npm run bake:orbitals # 更新 ISS / 天宫 / 格洛纳斯 / 星链 / JWST 实时轨道数据
npm run validate:assets # 校验 GLB Draco 解码、行星纹理、五首 MP3 与 dist <= 22 MB 预算
npm run check           # TypeScript + 62 项 Vitest 单测 + Vite 打包 + 资产校验 + 7 项 Playwright 测试
```

构建产物为纯静态文件（`dist/`，硬性上限 `<= 22 MB`），推送到 `main` 分支即自动部署至 **GitHub Pages**（[deploy.yml](.github/workflows/deploy.yml)）；离线 **Blender 4.5 LTS** 资产管线位于 [`tools/blender/README.md`](tools/blender/README.md)。

## 许可与致谢

MIT License ([LICENSE](LICENSE))。NASA 行星纹理、3D GLB 模型与第三方声明见 [public/textures/CREDITS.txt](public/textures/CREDITS.txt)、[public/models/CREDITS.txt](public/models/CREDITS.txt) 与 [public/THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt)。
