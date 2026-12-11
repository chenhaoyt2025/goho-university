# GOHO Web 固件目录显示检查点

- 日期：2026-12-12
- 状态：代码已推送并部署；管理员和普通模式均已在 Safari 实际检查。
- 基线：`e859e9ab8daa488f2d96adb508deaaa3d829eccf`。
- 代码提交：`0d516e5181447f16a62e0c8819193142dd702bfa`。
- 正式页面加载 `app.js?v=0.18.96`；线上 app/helper 哈希与提交文件一致。
- 管理员模式看到 10 个模块组、24 个版本；GOHO Bennu/Pluto/Rhea/Eris 的 0.4.0B 标签均只显示版本字段，旧版本仍可供回退。
- 普通模式在线 APP 列表为 0 个模块、0 个版本，因为当前清单的 24 个 BIN 项全部标记 TEST。
- 回归断言 4/4 PASS；语法检查与 `git diff --check` PASS；四个 0.4.0B BIN 的长度与 SHA-256 均已核验。
- 实体设备未连接，未执行实际烧录。管理员快捷键 `ho` 只是前端显示开关。
- 详细结果见 [`GOHO_WEB_FIRMWARE_CATALOG_DISPLAY_REPORT.md`](../reports/GOHO_WEB_FIRMWARE_CATALOG_DISPLAY_REPORT.md)。
