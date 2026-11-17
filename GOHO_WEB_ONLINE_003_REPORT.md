# GOHO WEB ONLINE 003 报告

## 范围

- 保留 ONLINE-002 的 graph、Undo/Redo、Patch、WebUSB v1 和硬件映射实现；未添加模块或改动界面布局。
- 只更新 GOHO-ONLINE-003 handoff 的运行文件和 Start Audio 加载/验证流程。
- 未改固件、未部署 goho.party、未修改正式 Pages 或 Cloudflare 配置。
- 本地工程目录：`/private/tmp/goho-next019-webusb-graph-prototype`
- 实验分支：`feature/goho-next019-webusb-graph-prototype`

## Handoff 核验

- ZIP：`/Users/hoho_mini/Documents/GOHO-eurorack/build/online_modular/goho-online-handoff.zip`
- ZIP SHA-256：`a0b82ab3ec0adc1fe281edbf07027d8471c0708ca2f5f956ac83cba3f1ea4945`
- Manifest：v2；源代码/构建 commit：`3f6bff1eeb498cafb8ec0ac80f42b38bf512512a`
- `SHA256SUMS.txt`：37/37 项通过；复制到网页项目后再次核验仍为 37/37。

| 运行文件 | 大小 | SHA-256 |
|---|---:|---|
| `artifacts/goho_web_dsp.wasm` | 56,699 B | `d9d5302bf657e47a7cb27dd7682d40b3f12125f8e16b158a04e7ae0101b5b531` |
| `artifacts/goho_web_dsp.mjs` | 31,217 B | `c74ce56796c52dde4e3cd58a1d8191a58a76d0673b9b1b9762cd34be87267eaf` |
| `artifacts/goho_web_dsp_worklet_loader.mjs` | 763 B | `9012d60947572ddb1d6d2c7ae93600a0dd855b24dfe59176600a93f8d9cf42fa` |
| `artifacts/goho_web_dsp_worklet_processor.mjs` | 4,189 B | `64847aa4d83cd7d2ab2a0ee06916e457feef4b8ba06e46e010e72bda213851e9` |
| `artifacts/goho_web_dsp.map` | 38,169 B | `d86e58a2ffc8bf3dce94e169d52e99b56322fafd733234258a5cd0798aaabf53` |

## 修改

- 更新 `docs/goho/interop/` 中 handoff 文件及官方 WASM/glue/loader/processor。
- Start Audio 会在点击动作中创建并恢复 AudioContext，再进行网络读取。
- 加载前对 WASM、glue、loader、processor 检查 manifest 声明的字节数和 SHA-256。
- 每个运行资源 URL 都携带 manifest 的 build commit，并使用 `cache: no-store` 获取校验副本。
- 页面入口、AudioHost、adapter、Worklet loader、processor 和 glue 的 URL 均带版本标记；Worklet 在 ready 响应中回报 build commit，主线程拒绝版本不一致的 runtime。
- Worklet 通过首个静态依赖在 Emscripten glue 求值前补足环境标记。只在存在 `AudioWorkletProcessor` 与 `registerProcessor` 的 Worklet 上下文执行。handoff glue 仍保留 shell 断言；该断言用于拒绝 shell 环境，Worklet 通过正确识别环境而不会触发它。
- 新增真实浏览器回归页：`lab/graph-prototype/tests/start-audio-browser.html`。它调用实际 GOHO WASM，检查音频样本、OSC 频率、Filter、Reverb、Master Volume 与 Stop/Start。

handoff 中的官方 loader/processor 已原样更新并按 hash 校验。Graph 页面继续使用它自己的 loader/processor 消息协议版本，因为该协议需要 request ID、参数确认、图更新确认、指标和释放状态；直接替换为 handoff 的简化 loader/processor 会丢失 ONLINE-002 的这些运行能力。自定义 processor 静态加载并使用了 manifest 指定的 GOHO glue/WASM build。

AudioWorklet 的 `addModule()` 会在该 AudioContext 的真实 `AudioWorkletGlobalScope` 中运行处理器模块；环境标记兼容逻辑放在处理器的静态依赖中，先于 glue 执行。[W3C Web Audio API](https://www.w3.org/TR/webaudio/)

## 实际验证

| 项目 | 结果 | 说明 |
|---|---|---|
| handoff ZIP SHA 与 CRC | PASS | 已核验 |
| handoff `SHA256SUMS.txt` | PASS | 37/37 |
| 网页项目中的 handoff 副本 | PASS | 37/37 |
| Node 自动化套件 | PASS | 39/39；包含 GOHO WASM 的 OSC、Filter、Reverb、Master Volume 图形/参数处理协议测试；不是浏览器验收 |
| app Worklet 适配层隔离 realm 测试 | PASS | 实际 handoff WASM 经网页自定义 Processor 和兼容 shim 初始化；AudioWorkletGlobalScope 构造器刻意缺失；不是浏览器验收 |
| Emscripten Worklet-shaped VM 回归 | PASS | 使用程序仓库提供的隔离 realm 测试；不是浏览器验收 |
| 本地 HTTP 页面 | PASS | `http://127.0.0.1:8765/lab/graph-prototype/` 返回 HTTP 200；浏览器未操作 |
| 360 极速浏览器 Pro / Chromium 132 | handoff 报告 PASS | handoff manifest 记载其真实 AudioWorklet 收到 WASM ready/ABI v1；该结果来自程序 AI 的 manifest，本轮未独立重跑 |
| Google Chrome Start Audio 全流程 | NOT RUN | 当前环境未安装 Google Chrome 或 Chromium；未把 Node/VM 测试当作浏览器测试 |
| Console 无初始化异常 | NOT RUN | 需要在 Chrome 实际运行回归页确认 |
| 物理 WebUSB 设备 | NOT RUN | 本轮不涉及硬件验收 |

## Chrome 手动验收

在 Google Chrome 打开：

1. 主页面：`http://127.0.0.1:8765/lab/graph-prototype/`
2. 点击 `Start Audio`，确认 AudioContext 为 running 且不出现 `shell environment detected`。
3. 修改 OSC Frequency；添加 Filter 和 Reverb 后调整参数；调整 Master Volume，确认声音随参数变化。
4. 点击 Stop，再点击 Start Audio，确认能够重新启动。
5. 检查 DevTools Console 没有新的初始化异常。
6. 可运行详细检测页：`http://127.0.0.1:8765/lab/graph-prototype/tests/start-audio-browser.html`，点击 `Run browser regression`。页面需保持打开并允许音频播放。

以上步骤在 Chrome 的结果目前均为 **NOT RUN**。
