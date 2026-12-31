# Orbit Echo · 星轨

[English](README.md) | **简体中文**

**网址：[https://orbit-echo.pages.dev](https://orbit-echo.pages.dev/)**

[AI 动态](https://orbit-echo.pages.dev/) · [Codex 重置](https://orbit-echo.pages.dev/#codex) · [iPhone 设置 Bark 提醒](docs/BARK_SETUP.md)

在星轨查看 AI 发布动态和下一次 Codex 重置时间。手机、电脑都能直接打开，无需登录。点击顶栏的 **中 / EN** 可以切换语言。

![星轨桌面版的 Codex 重置时钟和日历（英文界面）](docs/images/desktop-en.png)

## Codex 什么时候重置？

选好时区，有计划时就能看到目标时间和实时倒计时。没有后续计划时，若有可靠记录，时钟会显示距上次重置、实测或确认已过多久。倒计时归零后仍需等来源确认。

<img src="docs/images/mobile-en.png" alt="手机上的 Codex 重置时钟和日历" width="280" align="right">

- 点日历里的某一天，可以对照当天的公告、来源实测和计划时间，并查看相关推文。
- 打开时间轴、历史规律或热力图，分开看**公告发布时间**和**来源实测时间**。还可以搜索 Tibo 的推文，核对原文。[了解各种时间的含义](docs/MINUTE_DISCOVERY.md)
- 在**重置提醒**里开启 Bark，分别接收计划和完成通知。可选提前 **10、15、30 或 60 分钟**提醒，也可关闭临近提醒。Tibo 临时在回复里给出剩余时间时，会立即提醒一次。若提前确认完成，尚未发出的临近提醒会取消。**Codex 重置卡**和 **Claude 重置卡**各有独立开关，默认都关闭。
- Bark 在网页关闭后仍可推送。**Bark 已接受**只代表服务收到了请求，是否送达请查看手机。**网页提醒**需要页面持续运行。

星轨已停止展示和推送 Codex 预测。个人额度、领卡资格和到账情况请查看自己的账号。

<br clear="right">

## AI 最近有什么新动态？

![星轨桌面版的 AI 动态页，包含最新发布、日历和工具入口](docs/images/ai-en.png)

- 阅读 OpenAI、Claude、DeepSeek、Gemini 的发布文章和 AI 科研进展。可以按日期筛选、搜索、收藏，点**查看官方原文**核对细节。收藏保存在当前浏览器。
- 打开**每日简报**，可选日期或前后翻阅往期。简报只在网页展示。**订阅提醒**可单独设置哪些 AI 动态通过 Bark 推送。
- **模型对比**展示标有日期的测评快照。**服务状态**可查看各家官方状态页。**GitHub 热门**按总星数排列近 30 天新建的 AI 主题仓库。

在文章、简报、重置概览或推文里点**分享**，即可保存 PNG 图片。扫描图中的二维码可打开星轨对应的板块。

## 本地预览

使用 Node.js 24，在仓库根目录运行以下命令。

```sh
npm ci --prefix site
npm test --prefix site
npm run build --prefix site
npm run preview --prefix site
```

[打开预览页](http://127.0.0.1:4177)。本地预览使用内置的 AI 历史选录和公开的 Codex 数据，不支持绑定 Bark。[开发说明](site/README.md)

星轨是独立项目，公开来源可能延迟或遗漏。[MIT 许可证](LICENSE)。
