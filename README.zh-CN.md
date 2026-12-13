# Orbit Echo · 星轨

[English](README.md) | **简体中文**

**[AI 动态](https://nova-echo.chqua75.workers.dev/) · [Codex 重置](https://nova-echo.chqua75.workers.dev/#codex)**

星轨把 Nova Echo 的 AI 动态和 Codex 回响的重置记录放在同一个页面。点击顶栏即可切换，切回时保留原来的筛选条件。

- **AI 动态**收录 OpenAI、Claude、DeepSeek、Gemini 的重要发布和 AI 参与的重大科研进展。可按日期查阅、搜索、收藏或直接拖动厂商标签排序。尚待审查的 OpenAI 数学手稿标注「待复核」。
- **Codex 重置**提供计划倒计时、重置记录、日历、预测历史、时区换算和 Tibo 推文检索。预测来自第三方，个人额度以账号显示为准。
- **手机提醒**沿用原有服务。AI 订阅在星轨管理，Codex 提醒入口会打开[原站](https://pulse-radar.chesterchs.chatgpt.site/)。切换板块不会自动订阅或改变已有设置。

## 本地运行

使用 Node.js 24，在仓库根目录运行以下命令。

```sh
npm ci --prefix site
npm test --prefix site
npm run build --prefix site
npm run preview --prefix site
```

[本地预览](http://127.0.0.1:4177)展示 AI 历史选录及公开的 Codex 数据，不接受真实设备地址。生产环境的私有发布任务和凭据单独管理。

## 项目结构

- [合并站](site/README.md)包含 Vue 界面、Codex 公开数据读取、AI 动态和订阅服务。
- [Codex 原有模块](src/lib/)负责解析重置计划、时间与公开数据。原客户端、采集器和测试保留在根项目，可用 `npm ci`、`npm test`、`npm run build` 单独验证。
- [Codex 采集说明](docs/MINUTE_DISCOVERY.md) · [Bark 设置](docs/BARK_SETUP.md) · [可选 GitHub 自助提醒](docs/GITHUB_BARK.md)

独立项目。数据来源包括 [codex-reset.com](https://codex-reset.com/) 和 [AIPlanWatch](https://codex-reset.aiplanwatch.com/)。各厂商品牌仅用于标识来源。[许可证](LICENSE)。
