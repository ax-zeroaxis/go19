# 十九 · 围棋（开发版）

19×19 中文手机 PWA，基于 Web KaTrain 的 KataGo 本地神经网络与 MCTS。无远程 AI 服务。默认小模型，搜索 16/32/64/128 visits，不对应段位。中国式面积计分、白贴 7.5 目、简单劫、禁自杀、手动标记死棋、悔棋、棋谱导出、离线缓存。未实现完整超劫裁决。

## 构建

Git + Node.js 24，首次联网。运行 npm test、npm run build、npm run serve。构建自动克隆上游、获取依赖及模型。可用 KATRAIN_REF 固定上游版本。完整构建和手机推理尚待验证。

## GitHub Pages

Settings → Pages → Source → GitHub Actions。在 Actions 中运行 Build and deploy Go19。首次联网打开网页，等 AI 和缓存就绪后添加到主屏幕。iOS 可能清理缓存；需重新联网加载。WebGPU 不可用时可切换 WASM 或 CPU。

上游：[Web KaTrain](https://github.com/Sir-Teo/web-katrain)（MIT）、[KataGo](https://github.com/lightvector/KataGo)（MIT）。构建保留上游许可及第三方声明。

## 摆谱 / 复盘

点击「摆谱 / 复盘」进入独立棋谱，黑白双方手动落子，不触发 AI 自动应手。可复制原对局、从空盘开始或导入 19 路 SGF 主线（支持普通交替落子和停一手，不支持让子、预置棋子及变例编辑；统一按中国规则分析，使用 SGF 贴目）。前后翻谱、滑动手数、从中间改着、导出完整主线。棋谱与原 AI 对局分开保存。

「分析本手」比较落子前后两次 KataGo 局面搜索；「逐手分析全谱」按顺序搜索未分析局面，可停止并保留本次会话结果。评分从行棋方视角计算，目差损失每目扣 10 分，限制在 0–100；胜率变化另外显示，原局面推荐着法作为参考。评分为本应用自定义，非官方 KataGo 分数，低 visits 可能波动。搜索均在本机进行，整局分析耗时取决于设备和手数；重新打开页面需重新计算评分。

### 分析 JSON 导入 / 导出

复盘面板可导出版本化 go19-analysis JSON，包括完整主线 SGF、贴目、搜索设置、各局面黑方胜率与目差、实际 visits、归属（361 点，左上角开始逐行，黑 +1 白 -1）、策略概率（最后一项停一手）、最多 12 个候选及其 PV、逐手评分。尚未计算局面为 null；引擎未提供的可选数据也为 null。可将文件导入恢复评分并继续未完成局面，无需联网或上传到服务器。保存为 JSON 后才可跨会话恢复分析。归属为预测而非单颗棋子的因果价值；没有实施反事实移除棋子分析。

内置名局：2016-03-13 AlphaGo（黑）对李世石（白）第四局，180 手，白中盘胜。主线落子来自 https://github.com/benjaminmantle/baduk-study-material/blob/master/10-whole-games/ai-era/alphago-vs-lee-sedol-2016/2016.03.13-Lee_Sedol-Alphago.sgf ，已去除评论和变例。
