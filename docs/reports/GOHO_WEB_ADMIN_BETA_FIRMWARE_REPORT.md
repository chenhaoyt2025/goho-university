# GOHO Web 管理员测试固件入口报告

> 历史记录：本报告记录 2026-12-11 当时的显示规则。目录显示已由 2026-12-12 的[固件目录显示优化报告](GOHO_WEB_FIRMWARE_CATALOG_DISPLAY_REPORT.md)更新；当前产品名和版本项应以该报告为准。

日期：2026-12-11
状态：`DEPLOYED`（网页功能已发布；浏览器交互及实体烧录未实测）

## 结果

- 读取并按 `GOHO_USB_AUDIO_RESUME09_WEB_HANDOFF.md` 接入通用 Beta/TEST 固件支持；未修改 Eurorack 或固件仓库。
- `application-test` 仅在现有管理员模式、且 `adminOnly: true` 与 `status: TEST` 均满足时显示。普通 `application` 清单保持原有行为。
- 优先显示 `displayVersion`；没有该字段时组合 `version` 与 `releaseLabel`。Bennu 显示为 `0.3.5-B01 · TEST`，不成为默认或普通自动更新版本。
- CDC 完整 Release 版本优先显示；原 MIDI 数字版本及旧 CDC 格式继续兼容。
- 在线下载在写入 GOHO UPDATE 前核对清单的文件长度与 SHA-256；Beta 项缺少任一校验字段或校验失败都会中止。
- 逻辑适用于未来符合清单字段约定的 GOHO 测试固件，没有 Bennu 专用分支。

## 来源核验

- Web Handoff：`GOHO-eurorack` 分支 `feature/goho-next019-webusb-graph-prototype`，文档提交 `b76bdbe82ee595f55c5bd66cd3de9d6260848d94`。
- 固件清单来自 `chenhaoyt2025/GOHO-firmware` 的 `main`。B01 BIN 记录为 `application-test`、`adminOnly: true`、`status: TEST`、`displayVersion: 0.3.5-B01`，`default: false`、`recommended: false`。
- GitHub Contents API 回读 BIN：367,100 字节；SHA-256 `cf48498eb1bd9b1c151b7bb6df87cb830fe6775a81a0695d6a8d87a129706d34`，与清单吻合。HEX 记录也存在，但在线磁盘入口仅展示 BIN。

## 实现文件

- `firmware-catalog.mjs`：版本解析、管理员可见性和长度/SHA-256 校验。
- `app.js`：固件列表过滤、完整版本标签、下载及写入前权限复核、CDC 版本处理。
- `index.html`：更新脚本缓存版本至 `0.18.95`。
- `_headers`：固件目录模块使用重新验证缓存策略。
- `tests/firmware-catalog.test.mjs`：目录、版本兼容及文件完整性回归用例。

## 验证

| 项目 | 结果 | 证据 |
|---|---|---|
| 单元回归 | PASS，4/4 | 管理员过滤、显示版本、CDC/MIDI 兼容、大小及 SHA-256 校验 |
| JavaScript 语法与差异检查 | PASS | `app.js` 模块语法检查、`git diff --check` |
| 固件清单和 BIN | PASS | GitHub API 回读的 B01 字段、367,100 字节及 SHA-256 一致 |
| GitHub 主分支 | PASS | `main` 指向 `01e639b359d40db195303e555f37673b5c57068a` |
| Cloudflare Pages 构建 | PASS | 检查运行 `149359344145`，`completed / success` |
| 正式网页资源 | PASS | `goho.party` 返回 `app.js?v=0.18.95`；线上 `app.js` 和 `firmware-catalog.mjs` SHA-256 均与该提交文件一致 |
| 管理员浏览器操作 | NOT RUN | 此执行环境的浏览器访问主机不可用；未声称已在页面点击验收 |
| 实体硬件烧录 | NOT RUN | 未连接设备，未写入固件 |

## 管理员入口与验收步骤

1. 打开 <https://goho.party/>。
2. 在网页非输入框区域依次按 `h`、`o`，启用现有管理员模式（此快捷键是前端开关，不是身份认证）。
3. 连接设备并进入 GOHO UPDATE 磁盘模式，打开在线 APP 列表，选择 `GOHO Bennu` → `0.3.5-B01 · TEST`。
4. 确认测试固件条目可见后，再按页面流程写入设备。烧录结果需在真实设备上另行验收。

普通模式下该测试项从列表隐藏。当前管理员模式是客户端开关；清单和固件位于公开的固件仓库，因此这属于界面筛选，不构成保密或服务器端授权。测试固件的 `TEST` 标记及非默认状态均保留。

## Git 交付

- 基线：`097814b796218773fad3ab670eac956634882a40`。
- 功能提交：`01e639b359d40db195303e555f37673b5c57068a`（已推送 `origin/main`）。
- 本报告及检查点随后以独立文档提交补充；不包含固件、凭证或其他项目文件。
