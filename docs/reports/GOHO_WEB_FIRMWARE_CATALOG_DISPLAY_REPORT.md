# GOHO Web 固件目录显示优化报告

日期：2026-12-12  
状态：`DEPLOYED`

## 实施结果

- `application-test` 仅在管理员模式、`adminOnly: true`、`status: TEST` 三项同时成立时列出。
- 普通模式隐藏所有 `status: TEST` 和 `adminOnly` 条目；管理员仍可访问测试版和旧版本回退项。
- 产品目录只显示清单 `name`，版本选项只显示清单 `version`。不再附加 `TEST`，也不从 `displayVersion`、`releaseLabel`、`id` 或文件名拼装标签。
- 本次只改网页目录筛选与显示；下载路径、SHA-256/长度校验、固件写入流程及 CDC/MIDI 设备识别实现未改动。

## 清单与回退核验

按用户指定的 `GOHO_TINYUSB_006_WEB_CATALOG_HANDOFF.md`（GOHO-eurorack commit `6080a63334b4ee6ab3f0e1e9f18d8a53b07be81e`）核验 `GOHO-firmware/main`。四个新 BIN 均为 `application-test`、`status: TEST`、`adminOnly: true`，产品名及版本分别为 `GOHO Bennu / Pluto / Rhea / Eris` 与 `0.4.0B`；四项均 `default: false`、`recommended: false`。逐个通过 GitHub Contents API 下载并核验长度与 SHA-256：

| 正式产品名 | 显示版本 | 字节数 | SHA-256 |
|---|---:|---:|---|
| GOHO Bennu | 0.4.0B | 344056 | `9c71bfe33a5016a96b83247c5ce1992986b54f485074a6beca7ad1f49bf4970d` |
| GOHO Pluto | 0.4.0B | 331888 | `7a8362e16ba6696ea5467ade31382213cc796ce6737fd807ea19164d0b78df8a` |
| GOHO Rhea | 0.4.0B | 207448 | `686c947dec353ccca6dc62cea0f1377f9731f41e9311102a886ead0549534795` |
| GOHO Eris | 0.4.0B | 546680 | `7ec3fb1bf84c4eea6fd34b07680a715c63f221a326eb67fef12039533337680c` |

管理员菜单仍列出旧固件版本；实测 Bennu 的 `0.3.4` 回退项仍在，原 BIN 路径及完整性元数据保留。现有目录有 24 条 BIN 记录，全部标为 `TEST`，所以普通模式显示 `0 个模块 · 0 个版本`。后续将正式版标记为非测试版本并加入清单后，普通用户列表才会出现可用版本。

## 线上验收

- GitHub `main` 代码提交：`0d516e5181447f16a62e0c8819193142dd702bfa`；Cloudflare Pages 检查运行 `150367379568` 为 `completed / success`。
- 正式页面引用 `app.js?v=0.18.96`。线上 `app.js` SHA-256 为 `a238413f1c9549c852136250af6143dc13e348fb1ca7c93e6c6fa2b335898c8e`，`firmware-catalog.mjs?v=2` SHA-256 为 `8da751d4fca8d1c6d91e72c8b28c480cfac98b3852c550f2bd2024ed838b3da0`；均与本次提交文件一致。
- Safari 实际页面验收：按 `h`、`o` 后管理员目录显示 10 个产品组、24 个版本；四个 GOHO 产品名称干净，四项 `0.4.0B` 版本只显示版本字段，旧版本也只显示版本字段。切回普通模式后在线 APP 选择器禁用，显示 0 个模块、0 个版本。
- 回归断言 4/4 PASS；`app.js` 与目录模块语法检查 PASS；`git diff --check` PASS。CDC/MIDI 解析、下载长度及 SHA-256 校验测试继续通过。
- 未连接设备；未执行真实固件下载写入或实体烧录验收。

## 交付与边界

- 基线：`e859e9ab8daa488f2d96adb508deaaa3d829eccf`。
- 代码提交：`0d516e5181447f16a62e0c8819193142dd702bfa`，已推送至 `origin/main` 并部署。
- 变更文件：`app.js`、`firmware-catalog.mjs`、`index.html`、`tests/firmware-catalog.test.mjs`，以及本报告和检查点。未修改 GOHO-eurorack、GOHO-firmware、固件二进制或 GOHO 核心源码。
- 当前管理员切换仍是网页端 `ho` 键序列，不是身份认证；测试固件清单和文件所在的固件仓库为公开资源。这项改动实现列表隐藏，不构成服务器端访问控制。
