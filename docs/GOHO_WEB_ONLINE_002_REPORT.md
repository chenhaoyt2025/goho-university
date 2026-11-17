# GOHO WEB-ONLINE-002 验收记录

## 2026-11-17：程序侧正式 handoff 与网页合同升级

- 收到并核验 `/Users/hoho_mini/Documents/GOHO-eurorack/build/online_modular/goho-online-handoff.zip`；SHA-256：`b3f2df3fc1fb1b9a44b84182616a185264aec48d757d750e20e09176e4ddaea7`。ZIP CRC 通过；包内 `SHA256SUMS.txt` 的 36 项全部通过；5 个运行产物的大小和 hash 与 manifest 相符。
- 程序侧 manifest 的构建提交是 `6f6acd6b9031b501d19abf0c6afe27b877c8d180`；包中注明的实际开始提交 `e09f046009cf7c550ebdd30a7ceb4bc327a14207` 是该构建提交的祖先。当前只读查看到程序仓库 HEAD 为 `104d06573e597416e850a1825cedc52f62e58c69`；没有修改程序仓库。
- 新契约：Module Catalog v2；Graph Schema v1、Web DSP ABI v1、WebUSB v1 保持不变。Stable `parameter_id` 只用于编辑器、Web Patch v2 和映射；硬件 Graph v1、WebUSB `SET_PARAMETER`、DSP ABI setter 均发送短 `protocol_parameter_key`。
- 网页模型升级至本地草稿 v3，旧 v1/v2 草稿会迁移，旧短键转换为稳定 ID；未知参数和映射作为遗留数据保留并阻止部署。Web Patch v1 可导入，导出为 v2；映射同时保存稳定 ID 和 Graph v1 短键投影。
- AudioWorklet 初始化现在把主线程校验过 hash 的 WASM `ArrayBuffer` 转移给处理器，再用 `wasmBinary` 初始化 Emscripten；不再让 worklet 自行取另一份 WASM 文件。
- 更新后的 WASM 为 56,699 bytes，SHA-256 `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531`；glue 为 31,025 bytes，SHA-256 `98d20489ad8f9269e1274e1de5a6e6c733d0b06ca710c056c00b6d98cff3cd40`。
- Node 自动化测试：PASS，38/38；覆盖 Catalog v2 alias 校验、v1 草稿/映射迁移、未知参数保留、Graph v1 短键投影、WASM 实际调用、AudioWorklet WASM 转移和 WebUSB v1 向量。
- 本轮未做浏览器播放、扬声器验收或实体 WebUSB 测试，依照用户要求暂缓；未推送至 `main`，未部署 Pages。
- 程序侧 manifest 中所列的 Native/WASM parity、MCU clean build 等结果是 handoff manifest 报告的结果；本轮没有重跑这些程序侧构建。

旧版交接包描述和旧 WASM hash 见下方历史记录；以上记录取代“ONLINE-002 handoff 尚未到达”的状态。

## 范围与保护

- 项目：`GOHO_Web` 隔离 worktree `/private/tmp/goho-next019-webusb-graph-prototype`
- 分支：`feature/goho-next019-webusb-graph-prototype`
- 修改范围：程序侧 ONLINE handoff 原样存档于 `docs/goho/interop/`、网页集成位于 `lab/graph-prototype/`，并更新本报告。
- 未修改正式 Pages 部署、主站资源、GOHO 固件源码仓库或库/SDK/第三方目录。
- 未操作用户正在使用的 Safari，也未部署到 `goho.party`。

## WASM 与交接包

- 网页使用旧版正式交接合同：Catalog v1、Graph Config v1、Web DSP ABI v1、WebUSB v1。
- WASM：54,347 bytes，SHA-256 `a883983ba67c4fdafb62bc927283100b17ebc437bd9ad9acb9baacdcc22429b7`。
- Emscripten glue：32,058 bytes，SHA-256 `d95e0a1e710db9173b5cf59879e5c4d881f5bc0954ed988ae3b087b746ea951b`。
- 交接包来源提交：`5943fe3838ac2e01d2d524158c1c62115583b375`；WASM 固定内存为 8 MiB。
- ONLINE-002 新交接包尚未到达。源码仓库相关文件在 2026-11-17 18:51 与 19:12 仍有新改动，而当前 ZIP 时间为 17:12；本轮不把旧 ZIP 当作最新合同，也没有复制或改写源码仓库内容。
- GOHO 自有 DSP/WASM 公开分发状态仍是 `TODO / UNVERIFIED`。只允许 localhost 验证，不允许公开部署。

## 本轮修复与行为验证

- AudioWorklet 现在先创建节点并安装消息监听，再发送初始化命令；之前的顺序会漏掉 ready 响应，并在真实启动时超时。
- 主线程正确解包 `MessageEvent.data`，避免收到确认消息却无法匹配请求。
- 非法或不支持的 Patch 更新会保留最后一份有效 DSP 图继续运行。
- 快速拖动同一参数时保留当前请求、合并待发送值，只下发最新的尾值。
- 计时能力检测为可选；AudioWorklet 没有高精度计时器时仍继续处理音频，耗时显示为空，不伪造数字。接口依据：[W3C Web Audio API — AudioWorkletGlobalScope](https://www.w3.org/TR/webaudio-1.1/#AudioWorkletGlobalScope)。
- 增加本地“Download diagnostics”导出，包含浏览器能力、音频状态、WASM 版本/hash、Graph 状态、WebUSB 身份和最近错误。
- 性能面板按 256 个 render block 汇总；展示采样率、实际 block 范围、WASM 内存、DSP 平均/p95/p99/最大耗时、处理错误与预算。浏览器 CPU 百分比和 XRuns 不会伪装成可用数据。

## 测试结果

| 项目 | 结果 | 证据 / 限制 |
|---|---|---|
| Node 自动化测试 | PASS：37/37 | Graph、迁移、ABI、WebUSB 向量、AudioWorklet Shim 与真实 GOHO WASM 行为 |
| WASM 产物大小与 SHA-256 | PASS | 与旧 handoff manifest 一致 |
| WASM OSC 与频率变化 | PASS | 处理器测试测得 220 Hz 到 440 Hz 的正向过零变化 |
| Filter 与 Master Volume | PASS | 实际 WASM 输出随 Chain B cutoff 和 gain 改变 |
| Reverb / 节点顺序 | PASS | 实际 WASM 输出变化；Filter/Reverb 顺序改变声音 |
| Reverb 多实例隔离 | PASS | 同一 WASM 中 3 个 C ABI context 交错处理，两个相同图输出保持一致 |
| AudioWorklet 消息初始化/确认 | PASS（Shim） | 覆盖创建、ready、Graph apply、参数、dispose；不等同浏览器实测 |
| 无高精度计时器时继续运行 | PASS（Shim） | WASM 可继续处理，耗时明确为 unavailable |
| JS 语法检查与 `git diff --check` | PASS | 当前原型目录 |
| localhost 静态 HTTP | PASS | HTML、模块、glue 返回 200；WASM 返回 `application/wasm`、54,347 bytes |
| macOS Chrome 真实 AudioWorklet/扬声器 | NOT RUN | 当前环境无 Chrome/Chromium；用户要求不操作正在使用的 Safari |
| 真实浏览器 CPU、延迟、爆音/连续播放 | NOT RUN | Node/WASM 测量不能代替真实浏览器负载 |
| 真实浏览器 UI 拖拽、撤销/重做、导入导出试听 | NOT RUN | 需要用户本机 Chrome 手测；代码逻辑和数据模型有自动化覆盖 |
| GOHO 实体 WebUSB 授权与设备读写 | NOT RUN | 当前未连接实体板；Mock Transport 与正式 v1 向量通过 |
| Apply/Readback、旋钮、Flash 保存与重启恢复 | NOT RUN | 必须连实体 GOHO H743 验收 |
| 原主站全部旧功能回归 | NOT RUN | 变更仅在 Graph Prototype；没有运行整站浏览器回归 |
| Pages 部署 | NOT RUN | 按任务要求不部署正式网站 |

硬件面板注册表提供真实 control_id，但没有可信的面板热点坐标。本轮保留具名旋钮映射，不猜图片坐标；无 `DEMO 01–04` 参与实际映射。物理旋钮方向仍未验证。

## 本机 Chrome 手动验收

1. 在终端运行：

   ```sh
   cd /private/tmp/goho-next019-webusb-graph-prototype
   python3 -m http.server 8765 --bind 127.0.0.1
   ```

2. 在 Chrome 打开 `http://127.0.0.1:8765/lab/graph-prototype/`，点 **Start Audio**。
3. 确认默认扬声器有声音；调整 OSC Frequency、Chain B Filter Cutoff、Reverb Mix/Decay 与 Master Gain，确认声音随参数变化。
4. 拖动、重排和删除节点；测试非法图保留上一份有效声音；点 Stop，再 Start；刷新后确认 Patch 恢复。
5. 在无 GOHO 硬件连接时重复软件试听，确认不依赖硬件。
6. 下载 **Download diagnostics**，并检查 Chrome DevTools Console 是否有错误。

实体硬件测试应在完成上述 Chrome 纯软件测试后，再连接 GOHO-H743；进入 Hardware/Hybrid 模式，Connect、读取 capabilities/config、Prepare、Apply、Readback、旋钮同步，最后单独测试 SAVE 与断电恢复。本报告不把此步骤记为已通过。

## Git 与下一步

- 本轮只提交到实验分支，不合并 `main`、不部署 Pages。
- 实现与测试提交：`e8cd133`（本报告由后续文档提交补充）。
- 实验分支在本报告提交后正常 push；最终分支 HEAD 见交付消息。
- 下一步需要用户用本机 Chrome 执行上面的试听验收；然后接入实体 GOHO-H743 做 WebUSB 联调。
- 收到程序 AI 正式 ONLINE-002 handoff ZIP 后，先验 SHA256SUMS、manifest、Catalog/Schema、ABI、WebUSB vectors、Panel Layout 与公开分发许可，再决定是否更新网页侧合同。
