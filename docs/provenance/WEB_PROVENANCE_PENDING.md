# GOHO Web 来源审计待确认项

状态标签：

- UNVERIFIED：来源、许可证或版本尚无足够证据。
- LEGAL_REVIEW_REQUIRED：实际公开、再分发或商用前需确认权利/许可。
- NOT_RUN：本轮没有执行运行时、部署或产物核验。

## 需确认权利或许可证

1. LEGAL_REVIEW_REQUIRED — GOHO Web 自有代码没有根目录许可证，也没有明确的权利人/再分发声明。仓库私有状态本身不是开源许可。
2. LEGAL_REVIEW_REQUIRED — GIFT.png、goho-cat.png 和 bigsystem.png 是用户提供素材，但需确认其原作者、权利人和可公开使用范围。
3. LEGAL_REVIEW_REQUIRED — goho-cat-blue.svg 和 goho-cat-red.svg 当前没有来源、作者或转换过程记录；确认其是否基于 GOHO Cat 位图以及是否获得适当授权。
4. UNVERIFIED — `assets/images/goho-cat-blue.svg` 暂未找到引用；确认它是否为可删除的重复素材，当前保留不动。
5. LEGAL_REVIEW_REQUIRED — DFU 面板从 GOHO-firmware GitHub Raw 下载二进制；本轮没有检查仓库或逐个固件的许可证。每个固件要有单独的来源和再分发许可。
6. UNVERIFIED — GOHO ESP32 Link BLE 特征桥接协议没有在 GOHO_Web 中说明版权人、协议版本或公开许可；对应固件不在本审计范围。

## 需核对依赖发布物

1. NOT_RUN — 未对 Cloudflare Worker 最终 bundle 做 package/SBOM 追踪；181 个锁文件包不能直接等同于部署代码。
2. UNVERIFIED — Worker 锁文件中包含 MPL-2.0、LGPL-3.0-or-later 及 Apache/LGPL 组合许可证条目。发布前应按最终 bundle 识别具体包/文件并确认 notices 与源代码提供义务是否触发。
3. NOT_RUN — 前端 Three.js 从 jsDelivr 加载 0.187.0，但未设置 Subresource Integrity；本轮没有下载线上实际模块进行哈希比对。
4. UNVERIFIED — Spectrum 3D 源码子树原始复制 commit 未知；`src/gl.js` 和 `src/renderer.js` 与 2026-11-18 上游 HEAD 有差异，需确认这些差异是本地修改还是上游版本变化。
5. NOT RUN — 本次仅核对字体样式和静态资源版本标记；未在真实浏览器中做字体清晰度或不同显示器的视觉对比。

## 需核对部署状态

1. PARTIAL — 只读 Wrangler 列表确认 Pages production branch=`main`、部署 source commit=`cf673b9`；`goho.party` 和该部署 URL 已返回本次 CSS/JS 版本标记。未检查 Cloudflare Dashboard、Worker 日志或 API 行为。
2. NOT_RUN — Wrangler 配置使用 worker/src/infra.ts；worker/src/index.ts 中账号、Guest、论坛、社交空间和 Coin Hunt 代码未由当前配置入口引用。尚未核实其他部署方式是否提供这些功能。
3. UNVERIFIED — Community 前端默认请求 https://api.goho.party，但本地 Wrangler 配置没有该自定义域名声明；是否由其他账户配置路由需在线核验。
4. NOT RUN — 本轮没有验证 jsDelivr、GitHub Raw 或生产 API 的全量可用性；字体 CDN 已从当前 CSS 移除。

## 参考项目状态

docs/REFERENCE_CATALOG.md 的参考来源中，部分许可证/可访问性记录截至 2026-11-14，未在本轮重新逐项确认。尤其是：

- 商业页面、在线 demo 不表示源码开放。
- 参考项目对某些子目录可能采用不同许可证。
- 未来复用前需要确定具体文件、上游 commit、全部依赖和素材，并逐文件核查 license/NOTICE。
- EVE、No Man’s Sky、Star Wars、Jurassic World 仅为视觉/氛围启发，不可据此使用其商标、画面、模型、音乐或角色素材。

## 本次未执行

- NOT_RUN — 浏览器访问或真实硬件测试。
- NOT_RUN — 前端或 Worker 构建、自动化测试、性能测试。
- NOT RUN — Cloudflare Worker、D1、R2、Durable Objects 的实际服务与资源核验。
- NOT_RUN — 全部 npm 包逐个上游仓库/许可证正文审计。
- NOT_RUN — 与全部参考项目进行源代码相似性比对。
