# GOHO Web 来源、版权与开源许可证审计

审计日期：2026-11-18

范围：仅限 /Users/hoho_mini/Documents/TOE/GOHO_Web 当前工作区。

来源登记：WEB_SOURCE_REGISTER.csv

## 结论摘要

- 来源登记表共 **228 条**：181 条 Worker npm 锁定包记录，47 条网页代码、浏览器 API、服务、素材和参考项目记录。
- 网页包含 `spectrum3d/` 第三方源码子目录：对照上游当前 HEAD，16 个核对文件（含许可证）逐字节一致，`src/gl.js` 与 `src/renderer.js` 不同；原始复制 commit 尚未确认。登记为 `MODIFIED_COPY`，不宣称为原创。
- 前端是静态 HTML、CSS、JavaScript。场景通过 Three.js 0.187.0 和浏览器 WebGL 渲染；Three.js 通过 jsDelivr 在线加载。没有检测到前端框架、游戏引擎、第三方图标包、音频样本、3D 模型或 WebAssembly 文件。
- 当前代码调用 WebUSB、Web Serial、Web MIDI、Web Bluetooth、Web Audio、File System Access、Canvas/WebGL 等浏览器原生 API。它们是协议/API 使用，不是项目内捆绑的 SDK。
- 当前 CSS 不再从 Google Fonts 加载 DM Mono、Space Grotesk 或 Share Tech Mono，改用系统字体栈。前两者保留为历史依赖记录，不属于当前 release 的在线字体请求。
- 本地有 6 个图像文件，其中 5 个被页面或社区页面引用；`assets/images/goho-cat-blue.svg` 暂未找到代码引用。GIFT、猫猫和 big system 图像来自用户提供材料的背景有记录，但最终版权持有人及可公开再分发范围没有许可文件证明；蓝、红 SVG 的来源/转换过程不明。
- Worker 目录存在 181 条锁文件依赖记录。包元数据声明的许可证包括 MIT、Apache-2.0、MPL-2.0、LGPL-3.0-or-later 等。完整许可证文本和 Wrangler 最终打包产物没有逐包审计。
- 当前 Wrangler 配置的 Worker 入口为 worker/src/infra.ts。账号、论坛及游戏的另一套源码在 worker/src/index.ts 等文件中，但不是配置入口；本次没有确认这些功能已部署。Better Auth 1.7.25 被替代入口引用，不应据此声称已进入当前 Worker 部署。
- Cloudflare Pages/Workers/D1/Durable Objects/R2、jsDelivr、GitHub Raw 均登记为外部服务，不当作开源库；Google Fonts 是历史依赖，当前 CSS 不再请求。
- 有 **19 条**来源的许可证字段明确标为 UNVERIFIED。其中包含 GOHO 自有代码权利声明、图像、定制 BLE 桥接协议及若干参考项目。

## 审计范围与方法

仅检查网页仓库的 HTML、CSS、JavaScript、Worker 源文件、README、现有参考目录、依赖清单、锁文件和图像素材元数据。Worker 的 .dev.vars 未读取。worker/node_modules 仅读取包的 package.json 元数据用于许可证登记，没有把安装目录视为网页部署产物。

没有打开、读取或修改 GOHO-eurorack 项目、固件仓库或 VCV 参考目录。参考目录中提到的外部路径仅作为网页文档里的文字登记，没有在本次审计中访问。

本次没有运行构建、测试或 Cloudflare 配置写入命令。推送后通过只读 Wrangler 部署列表和 HTTP GET 核对：Pages production branch 为 `main`，source commit 为 `cf673b9`；`goho.party` 与该部署 URL 返回本次 CSS/JS 版本标记。此项只确认静态发布，不代表浏览器视觉或硬件验收。参考网页与上游仓库核验以登记的 URL、文件哈希和 commit 为依据；除明确列出的 Spectrum 3D 文件比对外，没有对所有参考项目做源代码相似性检查。

## 仓库快照

- 发布基线：`origin/main`，HEAD `e86e0f6c0e141b022613318913018361e79ccd93`（2026-11-18）。本次样式与版本缓存修改在隔离发布分支上增量应用。
- origin：https://github.com/chenhaoyt2025/goho-university.git
- 原主工作区存在其他本地修改；本次发布使用独立 worktree，没有覆盖或暂存其内容。
- 本报告描述仓库源码与可核验记录；Pages 发布状态以本次推送后的静态版本核对为准。

## 当前实现与来源分类

| 分类 | 条数 | 本次观察 |
|---|---:|---|
| ORIGINAL_IMPLEMENTATION | 1 | 网页和 Worker 自有源码集合；项目权利声明缺失 |
| LINKED_DEPENDENCY | 55 | Three.js 与锁文件中非 dev 标记的包记录；实际最终 bundle 尚未核对 |
| BUILD_DEPENDENCY | 127 | Worker 锁文件中标记为 dev 的包记录 |
| PROTOCOL_IMPLEMENTATION | 9 | 浏览器原生 API/规范、DFU 与 GOHO BLE 桥接 |
| EXTERNAL_SERVICE | 9 | CDN、GitHub Raw、Cloudflare 服务和固件内容源；Google Fonts 记录已停用 |
| ASSET_USAGE | 7 | 两款历史字体记录及 5 个页面使用的本地图像素材 |
| REFERENCE_ONLY | 17 | 参考目录中的外部项目/产品及 Spectrum 3D 网页 |
| CONCEPTUAL_INSPIRATION | 1 | EVE、No Man’s Sky、Star Wars、Jurassic World |
| MODIFIED_COPY | 1 | Spectrum 3D 本地源码子树；两处与当前上游不同，原始复制版本未确定 |
| UNKNOWN | 1 | 未引用的 `assets/images/goho-cat-blue.svg` |

DIRECT_COPY、PORT：本次未发现证据。Spectrum 3D 源码子树明确登记为 MODIFIED_COPY。UNKNOWN 图像不代表被使用；它只是存在于工作区。

### 网页与硬件 API

- WebUSB 用于设备授权和 DFU/DfuSe 传输；本地没有发现 dfu-util 可执行文件或第三方 DFU JavaScript 库。
- Web Serial 用于 CDC 串口连接和命令。
- Web MIDI 用于 MIDI 消息读写。
- Web Bluetooth 用于 BLE MIDI 和 ESP32 GATT 桥接。
- 网页中的 Ableton Link 功能由网页通过自定义 BLE 特征与 ESP32 通信；网页自身不是原生 Ableton Link peer。桥接协议版本和规范没有在本仓库单独文档化。
- Web Audio 中的氛围音和节拍器由振荡器、增益等节点生成；未发现外部音频样本或音频引擎依赖。
- 3D 星系由 Three.js、程序化几何/着色器和 Canvas 生成；未发现第三方 3D 模型/贴图文件。
- 图形化面板编辑器与社区空间使用本地 JavaScript、SVG、Canvas 2D；未发现 Unity、游戏引擎或第三方游戏框架依赖。
- 当前未找到 WASM、AudioWorklet 或移植的 GOHO DSP 核心。docs/WEB_SYNTH_HANDOFF.md 是后续集成约定，不是已实现 DSP 的证据。

### Worker 与多人功能

- worker/package.json 和 worker/package-lock.json 共登记 181 个 npm 包记录，其中 better-auth 1.7.25 是直接运行依赖，其他包包括开发、测试、工具、传递及可选平台包。
- worker/wrangler.jsonc 配置 goho-party-api，入口是 src/infra.ts，绑定 TEST D1、SQLite Durable Object RoomHub、TEST R2。配置文件目前是未跟踪文件。
- worker/src/infra.ts 实现健康检查、TEST 探针和聊天室入口；实际远程服务状态没有在本审计中重新核验。
- worker/src/index.ts、worker/src/room-hub.ts、worker/src/auth.ts 和社区前端包含账号、Guest、论坛、社交空间、Coin Hunt 等额外源码，但不属于当前 Wrangler 配置的入口链。不能把这些源码的存在等同于线上功能已经部署。
- chat.js 和 Community 页面源码目前是未跟踪文件；当前网页发布包是否包含它们尚未核实。

## 许可证与来源核验

### 已核实的主要第三方许可证

- **Three.js 0.187.0**：官方 r187 包元数据和许可证确认 MIT；项目按带版本号的 jsDelivr URL 加载核心与 addons。上游版本固定，但没有 commit hash 或 SRI。
- **DM Mono / Space Grotesk**：上游字体均为 SIL OFL 1.1；它们在旧版 CSS 中使用，本次 release 已移除 Google Fonts 导入，未发现本地字体二进制。
- **Spectrum 3D**：上游仓库许可证为 MIT；`spectrum3d/LICENSE` 随源码保留。当前上游 HEAD 为 `8a4e0972ba80be8de5fcf61af80155bd2019ec58`；本地 `gl.js`、`renderer.js` 有差异，差异来源和原始基线待确认。
- **Better Auth 1.7.25**：官方包元数据标注 MIT，包版权人字段为 Bereket Engida；它被未配置为当前 Worker 主入口的认证源码引用。

### Worker npm 锁文件

181 个锁定包都从本地包元数据或 lockfile 的 license 字段提取到了许可证声明。下表是声明值统计，不表示对每个许可证全文、源代码或产物做了法律审查：

| 声明 | 数量 |
|---|---:|
| MIT | 124 |
| MIT OR Apache-2.0 | 4 |
| Apache-2.0 | 22 |
| LGPL-3.0-or-later | 10 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT | 1 |
| Apache-2.0 AND LGPL-3.0-or-later | 3 |
| CC0-1.0 | 1 |
| MPL-2.0 | 12 |
| ISC | 2 |
| BSD-3-Clause | 1 |
| 0BSD | 1 |

包含 LGPL/MPL 的条目特别需要以最终打包文件核查其是否进入任何分发产物。锁文件本身既不能证明它们已部署，也不能证明它们未部署。

### 参考项目

docs/REFERENCE_CATALOG.md 中登记的 NoodleRack、RemoteFM1、Hortator、Tessera、Alchemy Lab、Grainkontrol、VCV、Lambda Synthetics、Chrome Music Lab、Tiliqua、Coding Inspire、Daisy Programmer、YenGear 和 Claude artifact 均作为 REFERENCE_ONLY。本地源码扫描没有发现其实现被复制进项目。参考目录里部分许可证信息来自 2026-11-14 的既有检查，可能已经过时；未来如要复用代码、音频或图片，必须针对具体文件和版本重新核实。

影视/游戏作品只登记为 CONCEPTUAL_INSPIRATION。没有发现其受版权保护的影视图像、模型、音乐或音效文件存放在本仓库。

## 合规风险

1. **项目自身版权和许可：LEGAL_REVIEW_REQUIRED。** 根目录没有发现项目 LICENSE/COPYING/NOTICE。私有仓库不自动说明代码可以公开复制、再分发或商用。
2. **图像素材权属：LEGAL_REVIEW_REQUIRED。** GIFT 和猫猫图像是用户提供材料，但提供材料本身不能证明用户是版权持有人或允许向所有访客再分发。蓝色 SVG 的原始来源及制作过程未记录。
3. **固件下载：LEGAL_REVIEW_REQUIRED。** 网页从另一个仓库下载固件；本审计未打开该仓库或各固件许可文件。每个固件需要独立确认授权。
4. **Worker 依赖：LEGAL_REVIEW_REQUIRED before distributing a bundle。** npm 元数据包含 MPL、LGPL 和 Apache/LGPL 组合许可证。应针对实际打包清单确认包含关系，并保留相应许可证及 NOTICE。
5. **第三方源码基线：** Spectrum 3D 本地源码与当前上游有两处差异，且原始复制 commit 未记录；后续改动前应确认差异来源并保留 MIT 许可。
6. **CDN：** Three.js 依赖 jsDelivr，URL 固定 0.187.0 但没有完整性哈希。
7. **自定义桥接协议：** GOHO BLE 特征 UUID、命令字节和固件端对应实现没有在网页仓库内形成版本化接口说明。固件端的许可证和版权不在本审计范围内。
8. **部署差异：** 未检查 Cloudflare Dashboard 配置或 API/Worker 运行状态；只读核对了 Pages production branch、部署 source commit 及正式域名静态版本标记，不代表完整浏览器或硬件验收。

## 尚未检查

- Cloudflare 账号中的实际 Pages、Worker、D1、Durable Objects、R2 发布状态、服务条款与内容。
- 生产环境浏览器网络请求、HTTP 缓存或 CDN 实际交付文件。
- npm 包每个上游仓库的 commit 和完整 LICENSE/NOTICE 正文，以及 Wrangler 实际 bundle 的 SBOM。
- GOHO-firmware 中每个固件文件的来源、版本、许可证及再分发授权。
- 图片原始创作者及授权文件。
- Web API 在具体浏览器中的兼容性和设备行为。

## 新增文件

- docs/provenance/WEB_PROVENANCE_REPORT.md
- docs/provenance/WEB_SOURCE_REGISTER.csv
- docs/provenance/WEB_THIRD_PARTY_NOTICES.md
- docs/provenance/WEB_PROVENANCE_PENDING.md
