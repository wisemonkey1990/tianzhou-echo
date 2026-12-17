# 项目约定（tianzhou-echo）

## 发布流程
- 每次修改完成后，自动完成「测试 → 提交 → 推送/合并 → 部署 → 线上验证」一条龙，无需逐项确认。
- 推送/合并优先使用 GitHub 插件（`tools.github.*`），有 PR 时先合并再部署。
- 部署到 Cloudflare 使用 Cloudflare 插件或现有 Worker `tianzhou` 的静态资源上传流程（`npm run build` 后上传 `dist/`），部署后检查 https://tianzhou.lightos.wiki/ 线上内容已更新。
