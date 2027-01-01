# iWonder 的内容与交互

## 信息如何形成

| 类型 | 入口和存储 | 阅读方式 |
|---|---|---|
| 原文 source、original | 保留一份来源正文，或作为正文下面的原文快照。url 留下外部出处 | 原文可折叠，网址可以跳到外部浏览器 |
| 事件 event | RSS、Agent 或收件箱简报。date 是报道日期，occurred 是可选发生日期 | 信息流卡片，update 解释本次新增进展 |
| 文章 article | 收录的记录、手写笔记快照、Markdown 或 Agent 内容 | 可独立阅读的正文，关联概念、来源与专题 |
| 概念 concept | 有稳定 ID，可用不同语言的 aliases、english 及标题指向 | 虚线点开小卡，在多义词处选择目标，读完逐层返回 |
| 专题 topic | 供稿或「创建专题」生成的专题页。其他条目的 topics 也会形成动态合集 | 专题入口、阅读目录、来源、概念关系和编排好的控件 |
| 时间线 timeline | 可以是独立条目或专题里的一个 block | 一个视图只出现一条主线，进入子线会切换页面 |
| 对话、笔记、生词 | 分别在 library.chats、notes、words 本机保存 | 历史可回看，会话可改名或删除。笔记可编辑 Markdown，生词保留阅读语境 |

客户端只实现校验、权限、展示与跳转。人或 Agent 决定如何选材和组织，不自动判断某段历史应该归到哪个朝代。时间线节点支持点、区间、重叠、公元前和不确定日期，按提供的顺序显示。专题目录可以按时间线筛选，输入节点名或年代可以直接打开对应的一条线，并带入匹配条件。点「查看全部」恢复整条线。长线分段显示，返回时恢复上层筛选和位置。还提供目录、集合、引用与表格控件。交互演示由内置组件实现，供稿不能注入脚本执行。

## 常用操作的差异

| 动作 | 结果 |
|---|---|
| 收藏 | 记录当前条目 ID，关注该条目的后续更新 |
| 写笔记 | 保留自己写的文字、原文 ID 与选段快照，不调用模型 |
| 收录对话 | 生成一篇独立文章。连接模型时提炼问题、结论、依据和未解决的问题，默认折叠保留完整问答。取消原文只影响这份新文章 |
| 收录文章或事件 | 把选中材料整理成书架快照，保留来源地址。可关闭原文。没有模型时沿用已有摘要或摘录 |
| 收录手写笔记 | 保留笔记正文，用已有概念做匹配，不改写原笔记。之后改笔记不改变已收录快照 |
| 收录已有概念、时间线、专题 | 保持原 ID 和控件，加入已收录列表，无需再次生成 |
| 生成专题 | 最多 24 份材料。手动排序或选择 AI 编排。模型只收到明确挑选的标题、日期、来源、摘要和每份正文前 2500 字。未选择的跳转目标会使生成失败。确认后可补充材料并保留先前版本 |
| 生成精选 | 从最多 60 条可见 RSS 候选中选取至多 12 条，生成独立于来源的中文标题和简报。可一键清除。后续出现比本次精选日更新的报道时，旧精选让出首屏，文章内仍能查看导读。没有调用模型时按来源日期和供稿者的精选标记浏览 |

「设置 → 收录」按类别控制是否默认保留原文和保留天数。自动过期默认关闭，按本机写入或更新的时间计算。会保护书架收藏、已收录条目、笔记、词例、会话、专题控件、已完成收件箱的关联内容。手工隐藏和隐藏来源只作用于展示。自动清理保留最近 25000 个已过期 RSS 标识，避免订阅再次出现同一旧文。可信供稿的自动接收只代表进入信息流，是否作为长期书架材料仍由个人决定。

## AI、Agent 和文件夹

- 全局对话通过顶栏或快捷键打开。从正文打开会带上可移除的当前文章标记。显式选段只带选段。引用专题合集和收藏时取最多 50 个标题和摘要。最近四轮文本会一起提供，关闭引用不会抹去过去已经发出的内容。
- 桌面 ChatGPT 通过已安装的 Codex CLI 的 app-server 登录。连接时先申请临时、只读、没有继承指令和工具的会话。每次提问也在临时空目录确认隔离状态、OpenAI 服务和只读权限，再提交材料。关闭 shell、搜索、记忆、应用、电脑控制与多 Agent 特性，拒绝额外操作请求。它使用本机登录配置，不能保证第三方服务或 Codex 自身不保留日志。兼容 API 可以单独配置，手机要求 HTTPS。保留旧版兼容配置，未新增 dsh 或 DeepSeek 订阅接入。
- 内置模型负责问答、翻译、精选、概要和专题。模型没有被赋予自行浏览来源、定时运行或管理授权的能力。外部 Agent 负责按自己的工具和指令执行主动检索、定时投递、增量更新与组件编排。
- Vault 默认只读，索引 frontmatter、标题、别名、内部链接和反向链接。隐藏目录、符号链接、无正文或超限文件会跳过。单篇索引正文最多六万字，原文快照最多五十万字。已索引的 PNG、JPEG、WebP 可在原文内显示，单张不超过 12 MiB。Canvas、Bases、PDF 等从资料库入口交给已安装的 Obsidian 打开。
- 开启写入后只在 iWonder 子目录新建或更新应用管理的文件。原有任意笔记保持原目录。用路径与内容指纹匹配移动和重命名，同时移动又改写可能被识别为新文档。已有文件被外部修改时先检查冲突，笔记可选择「保留两个版本」。删除外部文件或断开连接会保留本地索引快照。Vault 插件和查询由 Obsidian 自己运行。

## 实现边界

| 位置 | 责任 |
|---|---|
| desktop/schema.cjs、core.cjs、scope.cjs | 结构校验、SQLite、来源归属、恢复与数据范围 |
| desktop/main.cjs、services.cjs、preload.cjs | 窗口与原生控件、隔离 IPC、系统文件和凭据 |
| desktop/collect.cjs、subject.cjs、digest.cjs | 收录、专题和 RSS 精选 |
| desktop/chatgpt.cjs、provider.cjs | 订阅、兼容 API、流式响应、异常与取消 |
| desktop/vault.cjs | 后台线程索引、Markdown 写回、冲突处理 |
| desktop/replica.cjs、cloud/ | 设备配对、快照合并、可选服务和远程 MCP |
| src/、mobile/ | React 阅读组件、桌面布局、移动端 WebView 原生桥、IndexedDB 和 PWA |
| scripts/、tests/ | 构建、工具客户端、自动化验收 |

## 技术资料

以下产品资料于 2027-01-01 核对。设备运行结果与文档能力分开记录在[验证记录](verification.md)。

- [Codex App Server](https://developers.openai.com/codex/app-server/) 和 [Grok Bot MCP](https://docs.grok.com/grok-bot/mcp) 分别对应桌面账号与外部供稿。
- [Aeon Timeline 的导航](https://help.aeontimeline.com/article/115-navigating-your-timeline-ipad) 提供按日期、事件找位置的参考。iWonder 将专题入口和时间线筛选关联，窄屏用单列排版，通过跳转进入子线。
- [Obsidian 别名](https://help.obsidian.md/aliases) 与[内部链接](https://help.obsidian.md/links) 用于理解同一条目的多种名称和来源引用。正文虚线的显示文字可以不同，目标按 ID 保存。
- [Obsidian 数据存储](https://help.obsidian.md/data-storage)、[Obsidian URI](https://help.obsidian.md/Extending%2BObsidian/Obsidian%2BURI) 和 [使用条款](https://obsidian.md/terms) 对应文件互通。交付包没有嵌入 Obsidian 或分发其插件。
- [ECDICT](https://github.com/skywind3000/ECDICT) 是 59115 个本地词条的来源，随包保留 MIT 许可。[欧路 URL Scheme](https://docs.eudic.net/1/jin-jie-gong-neng/url-scheme) 用于桌面可选跳转。
- [Android 本地网页](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)、[Android TextToSpeech](https://developer.android.com/reference/android/speech/tts/TextToSpeech)、[WKWebView](https://developer.apple.com/documentation/webkit/wkwebview) 与 [AVSpeechSynthesizer](https://developer.apple.com/documentation/avfaudio/avspeechsynthesizer) 用于移动端内置资源和发音。
