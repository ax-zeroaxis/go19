# 十九 · 围棋（开发版）

19×19 中文手机 PWA，基于 Web KaTrain 的 KataGo 本地神经网络与 MCTS。无远程 AI 服务。默认小模型，搜索 16/32/64/128 visits，不对应段位。中国式面积计分、白贴 7.5 目、简单劫、禁自杀、手动标记死棋、悔棋、棋谱导出、离线缓存。未实现完整超劫裁决。

## 构建

Git + Node.js 24，首次联网。运行 npm test、npm run build、npm run serve。构建自动克隆上游、获取依赖及模型。可用 KATRAIN_REF 固定上游版本。完整构建和手机推理尚待验证。

## GitHub Pages

Settings → Pages → Source → GitHub Actions。在 Actions 中运行 Build and deploy Go19。首次联网打开网页，等 AI 和缓存就绪后添加到主屏幕。iOS 可能清理缓存；需重新联网加载。WebGPU 不可用时可切换 WASM 或 CPU。

上游：[Web KaTrain](https://github.com/Sir-Teo/web-katrain)（MIT）、[KataGo](https://github.com/lightvector/KataGo)（MIT）。构建保留上游许可及第三方声明。
