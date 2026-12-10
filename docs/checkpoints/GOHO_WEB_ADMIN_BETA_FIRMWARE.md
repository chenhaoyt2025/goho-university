# GOHO Web 管理员测试固件入口检查点

- 日期：2026-12-11
- 状态：网页已部署；代码、正式网页资源与 GitHub 固件清单已核验。
- 功能提交：`01e639b359d40db195303e555f37673b5c57068a`。
- 正式网页加载 `app.js?v=0.18.95`；线上 `app.js` 与 `firmware-catalog.mjs` 的 SHA-256 均与该提交一致。
- B01 BIN：367,100 字节；SHA-256 `cf48498eb1bd9b1c151b7bb6df87cb830fe6775a81a0695d6a8d87a129706d34`，与公开固件清单一致。
- Cloudflare Pages 检查运行 `149359344145` 为成功。
- 单元回归 4/4 PASS；JavaScript 语法及 `git diff --check` PASS。
- 浏览器管理员菜单交互与真实设备烧录均 NOT RUN；执行环境无法连接浏览器自动化主机，未连接硬件。
- 手动入口：在 goho.party 页面非输入区域依次按 `h`、`o`，再进入在线 APP → `GOHO Bennu` → `0.3.5-B01 · TEST`。管理员模式仅是前端开关，不是身份认证。
- 详细结果见 [`GOHO_WEB_ADMIN_BETA_FIRMWARE_REPORT.md`](../reports/GOHO_WEB_ADMIN_BETA_FIRMWARE_REPORT.md)。
