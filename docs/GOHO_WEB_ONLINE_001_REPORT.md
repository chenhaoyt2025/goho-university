# GOHO WEB-ONLINE-001 实施报告

## 项目与 Git

- 项目主目录：`/Users/hoho_mini/Documents/TOE/GOHO_Web`
- 本次隔离 worktree：`/private/tmp/goho-next019-webusb-graph-prototype`
- 分支：`feature/goho-next019-webusb-graph-prototype`
- 基线：`64eb8d2`
- 实施提交：`ba9a9b1` — `Implement GOHO online modular audio and WebUSB prototype`
- 没有合并 `main`，没有推送或部署；正式域名与 Cloudflare Pages 未改动。
- 固件源码仓库没有被本次网页改动写入。

## 已实现

- 保留并扩展 NEXT-019 图编辑器：节点增删、拖动、连线、参数、撤销/重做、Patch 本地保存、JSON 导入导出和旧草稿迁移。迁移保留旧值，并标记无法验证的旧映射供复核。
- Web Patch 与固件 Graph Config v1 使用不同数据结构。只有受支持、校验通过的图才能生成硬件配置；不支持的数据不会静默丢弃。
- 接入程序交接包中的真实 GOHO WASM DSP 和 ABI v1 AudioWorklet 适配器。当前目录提供 OSC、Low-pass Filter、GOHO Shared Reverb、Master Volume 四类模块；目前 OSC 是正弦波实现。
- 依程序侧 manifest 校验 WASM 的大小和 SHA-256，再启动音频。程序交接包把 GOHO 自有代码的公开再分发授权标为 `TODO / UNVERIFIED`，因此浏览器只在 localhost 允许运行该 DSP，正式域名会拒绝加载。
- 已只读核对程序侧 `build/online_modular/goho-online-handoff.zip`：网页分支的交接副本现与 ZIP 内 21 个文件逐字节一致；ZIP 的 20 条 SHA-256 清单全部通过。
- 接入 WebUSB v1：动态发现 vendor bulk interface，HELLO 后核验 `GOHO-H743` 身份；支持查询能力/配置、Validate、Apply、显式 Save、参数更新及控制状态读取。Apply 与 Flash Save 状态分开处理。
- 控件映射使用交接注册表中的真实 `control_id`，不虚构 GIFT 面板坐标。由于注册表没有 x/y 坐标，当前通过具名控件映射，还没有图片热点点击映射。
- 将程序侧 Catalog、Schema、ABI、WebUSB 向量、交接 manifest、运行时文件及许可证说明复制到 `docs/goho/interop/`，方便网页侧与程序侧对照。

当前并未实现 Mutable Instruments 原版模块库、GOHO Enhanced 模块库或其他产品 DSP 的完整网页移植；现有四类节点来自程序侧在线模块交接包。它们的接入需要相应源码、Catalog 条目和可验证的 WASM/ABI 实现。

## WASM 来源与运行数据

- 来源提交：`GOHO-eurorack` manifest 标记 `5943fe3838ac2e01d2d524158c1c62115583b375`。
- WASM：54,347 字节，SHA-256 `a883983ba67c4fdafb62bc927283100b17ebc437bd9ad9acb9baacdcc22429b7`。
- Emscripten glue：32,058 字节，SHA-256 `d95e0a1e710db9173b5cf59879e5c4d881f5bc0954ed988ae3b087b746ea951b`。
- 程序交接 manifest 的 Node WASM 探针报告：48 kHz、128 帧、平均处理约 0.0041 ms、p99 约 0.0163 ms、最大约 0.3943 ms、线性内存 8 MiB。这不是浏览器 Worklet 或整页性能数据。

## 验证结果

| 检查 | 结果 |
|---|---|
| 网页侧 Node 自动化测试 | PASS，30/30 |
| WebUSB 协议官方向量、CRC、分帧和身份核验 | PASS（Node 模拟传输） |
| Patch 迁移、Graph Config 转换和硬件校验 | PASS |
| 正式 manifest 中运行时文件大小与 SHA-256 | PASS |
| 标准交接 ZIP 文件对照与内部 SHA256SUMS | PASS（21/21 文件一致，20/20 校验通过） |
| 真实 WASM 经模拟 AudioWorklet 消息通道处理并产生立体声样本 | PASS（Node shim） |
| JavaScript 语法检查 | PASS |
| 自写代码 `git diff --check` | PASS；复制的上游文档/许可证保留原格式 |
| 本地 HTTP 静态冒烟 | PASS；原型页、JS、manifest、WASM、glue、processor 返回 200，WASM 为 `application/wasm` |
| 程序侧构建脚本记录 | Native CTest 4/4、WASM 与 native parity PASS（来自程序侧构建记录） |
| 真实浏览器 AudioContext/AudioWorklet 播放 | **NOT RUN** |
| 浏览器 WebUSB 授权与实体 USB 枚举 | **NOT RUN** |
| GOHO 实体板配置、参数旋钮及 Flash 写入 | **NOT RUN** |
| 浏览器整页 CPU/内存压力测试 | **NOT RUN** |

## 程序侧需要确认

1. `GOHO_ONLINE_MODULE_CATALOG.schema.json` 尚未声明 Catalog 中实际使用的 `protocol_parameter_key`；请程序侧将 Schema 与 Catalog 字段统一。
2. 请明确 GOHO 自有 DSP/WASM 的网站公开再分发授权；在 manifest 获得明确许可前，网页保持 localhost 限制，不能上线音频资产。
3. manifest 记载请求起始提交 `d5926e…`、开工前观察到的提交 `1fc0c9…` 不同，运行产物来自 `5943fe…`。请确认这一来源链和最终发布基线。
4. 如果需要在 GIFT 图片上点选实体旋钮，请交付每个 `control_id` 对应的面板坐标/区域与方向定义；当前注册表没有这些位置数据。
5. 请安排实体 GOHO-H743 的 WebUSB 真机验收，覆盖 HELLO、能力读取、配置校验、Apply、旋钮状态和显式保存。

## 预览

在 worktree 根目录运行：

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

然后打开 `http://127.0.0.1:8765/lab/graph-prototype/`。本地预览可以启用 WASM 测试包；正式域名在授权确认前会禁用真实 DSP。
