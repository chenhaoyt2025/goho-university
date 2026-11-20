# GOHO Web 第三方版权与许可证义务

本文件根据当前 GOHO_Web 工作区记录。它不替代上游许可证正文，也不表示所有相关代码已部署。

## 浏览器前端

### Mutable Instruments DSP (Plaits, Rings, Clouds, Warps)

- 上游：[Mutable Instruments eurorack source](https://github.com/pichenettes/eurorack)，版权作者 Emilie Gillet，MIT。
- 构建版本：`cc22af34662eb8558d10101cfdec3cebbb1add18`。
- `rack-runtime-011/builds/20261120-beads-r01/tools/rack_011/CMakeLists.txt` 从只读上游目录编译这些 DSP 源码到 Rack WASM；网页项目没有修改上游源文件。
- 再分发 WASM 时保留上游文件中的版权与 MIT 许可声明。

### Mutable Instruments Beads DSP (GOHO GIFT)

- 上游：[Mutable Instruments Beads source](https://github.com/pichenettes/eurorack/tree/master/beads)，版权作者 Emilie Gillet，MIT。
- 固定源码版本：`f4cfa7697095a28d292bff758beb51deb49b5a86`。
- 只读 Beads DSP 编译进 `goho_rack_011.wasm`，实现 GIFT 的双声道音频处理；不包含 `synth.cc`，没有修改上游源码。
- 随构建包保留 `rack-runtime-011/builds/20261120-beads-r01/tools/rack_011/LICENSE_BEADS.txt`。分发该 WASM 时继续附带版权及 MIT 许可声明。

### stmlib DSP support

- 上游：[stmlib](https://github.com/pichenettes/stmlib)，版权作者 Emilie Gillet，MIT。
- 构建使用只读的 `stmlib-e3bd7c9` 源码目录；实际编译仅链接 Rack 所需的 `dsp/atan.cc`、`dsp/units.cc` 和 `utils/random.cc`。
- `LICENSE_STMLIB.txt` 随构建包保留。原始许可证文件还提及本仓库未编译的其他第三方目录；那些内容不属于本次 WASM 依赖。

### Three.js

- 使用版本：0.187.0，来自 jsDelivr CDN。
- 许可证：MIT。
- 上游版权行：Copyright © 2010-2026 three.js authors。
- 如随网站源码、打包文件或其他副本再分发 Three.js 代码，应一并提供上游版权声明及 MIT 许可文本。
- 上游：[r187 LICENSE](https://github.com/mrdoob/three.js/blob/r187/LICENSE) · [r187 package.json](https://github.com/mrdoob/three.js/blob/r187/package.json)
- 项目位置：index.html import map、space-scene.js imports。

### Spectrum 3D source subtree

- 上游项目：[Spectrum 3D](https://github.com/lawchli/Spectrum-3D)，版权作者 `lawchli`，仓库许可证为 MIT。
- 当前上游 HEAD（2026-11-18）：`8a4e0972ba80be8de5fcf61af80155bd2019ec58`。`spectrum3d/` 中 16 个核对文件与该 HEAD 相同；`src/gl.js` 和 `src/renderer.js` 不同，原始复制版本及改动来源未核实。
- 分类：`MODIFIED_COPY`。代码通过本地 `audio-scope-waterfall.js` 导入并进入网页运行路径。
- `spectrum3d/LICENSE` 已随子树保留；再分发该源码时继续附带 MIT 版权和许可声明。不要把该目录描述为 GOHO 原创代码。

### DM Mono

- 字体版权：Copyright 2020 The DM Mono Project Authors。
- 许可证：SIL Open Font License 1.1。
- 历史依赖；当前 release CSS 已移除 Google Fonts 导入，项目中未发现本地字体文件。
- 若以后把字体文件打包或自托管，随字体文件提供版权声明及 OFL 1.1；不得单独出售字体软件，修改字体时遵守保留字体名称条款。
- 上游：[Google Fonts 元数据](https://github.com/google/fonts/blob/main/ofl/dmmono/METADATA.pb) · [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/dmmono/OFL.txt)
- 历史位置：styles.css、community/community.css。

### Space Grotesk

- 字体版权：Copyright 2020 The Space Grotesk Project Authors。
- 许可证：SIL Open Font License 1.1。
- 历史依赖；当前 release CSS 已移除 Google Fonts 导入，项目中未发现本地字体文件。
- 若以后把字体文件打包或自托管，随字体文件提供版权声明及 OFL 1.1；不得单独出售字体软件，修改字体时遵守保留字体名称条款。
- 上游：[Google Fonts 元数据](https://github.com/google/fonts/blob/main/ofl/spacegrotesk/METADATA.pb) · [OFL 1.1](https://github.com/google/fonts/blob/main/ofl/spacegrotesk/OFL.txt)
- 历史位置：styles.css、community/community.css。

## Worker npm 依赖

worker/package-lock.json 锁定 181 个包。包清单中的 license 字段已登记在 WEB_SOURCE_REGISTER.csv。当前声明统计为：

- MIT：124
- MIT OR Apache-2.0：4
- Apache-2.0：22
- LGPL-3.0-or-later：10
- Apache-2.0 AND LGPL-3.0-or-later AND MIT：1
- Apache-2.0 AND LGPL-3.0-or-later：3
- CC0-1.0：1
- MPL-2.0：12
- ISC：2
- BSD-3-Clause：1
- 0BSD：1

这些数值来自包元数据，并非逐个上游许可证正文审查。better-auth 1.7.25 的官方包许可证为 MIT，版权人字段为 Bereket Engida；当前 Wrangler 入口 worker/src/infra.ts 未引用认证模块，替代入口源码才导入它。

上游：[package metadata](https://github.com/better-auth/better-auth/blob/v1.7.25/packages/better-auth/package.json) · [MIT license](https://github.com/better-auth/better-auth/blob/v1.7.25/LICENSE.md)

Worker 依赖是否进入最终部署包尚未通过 bundle/SBOM 验证。分发任何 Worker 构建副本前，按实际 bundle 生成完整第三方 notices，并核实 MPL、LGPL 及组合许可对应义务。

## 浏览器 API、标准和服务

- WebUSB、Web Serial、Web MIDI、Web Bluetooth、Web Audio、File System Access、WebGL/Canvas 是浏览器平台 API；代码调用原生 API 不等于把其规范文本或 SDK 复制到项目。
- USB DFU 1.1 是协议规范参考；本仓库没有发现可执行 dfu-util 或第三方 DFU 库。DfuSe 扩展的确切出处仍需确认。
- Cloudflare Pages、Workers、D1、Durable Objects、R2，jsDelivr 和 GitHub Raw 是当前代码引用的外部服务。Google Fonts 是历史依赖，当前 CSS 不再请求该服务。适用服务条款与其托管内容许可证分别处理。
- 项目代码没有直接链接 Ableton Link SDK；网页通过 GOHO 的 BLE GATT 桥接与 ESP32 通信。桥接协议的所有权和版本规范未在本仓库说明。

## 用户提供素材与仅参考项目

- GIFT.png、goho-cat.png、bigsystem.png：记录为用户提供素材；没有发现权利转让、许可文本或创作者元数据。
- goho-cat-blue.svg、goho-cat-red.svg：当前来源和转换过程没有可审计记录；`assets/images/goho-cat-blue.svg` 是未发现引用的另一份文件。
- docs/REFERENCE_CATALOG.md 中的产品、网站、游戏和影视作品均只记录为参考或概念启发。没有发现其代码、图片、模型、字体或音频被复制到当前网页文件中。

如上述图片含有第三方作品，向网页访客公开提供前需取得相应授权并记录署名要求。

## 目前没有发现的义务

本地扫描未发现 Font Awesome、Material Icons、外部游戏引擎、音频样本库、模型库、WASM DSP 库或 Web MIDI/USB/Serial/Bluetooth SDK。因此没有依据为这些未发现的组件生成 notices。
