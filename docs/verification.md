# iWonder 0.2.0 内测验收

2027-01-01 在 Windows x64 验证。工具版本为 Node.js 24.14.0、npm 11.9.0、Electron 45.8.3 和 Codex CLI 0.180.0。桌面交互由 Playwright 运行打包后的独立 Electron 进程，使用临时用户目录。账号实测只提交公开示例。个人书架、原有 Obsidian 库和现有 Bot 例程没有参与测试。

## 实测与模拟的边界

| 路径 | 实际做过的验证 |
|---|---|
| 第一次打开 | Windows x64 成品启动。检查图像资源、浅色和深色主题、封面保留原色、点击首图和标题、概念卡、连续返回、选段标注、原文定位、计算器和快捷键。9 种窗口宽度各检查 8 个界面 |
| 旧版升级 | 构造旧 SQLite 结构，连续启动两次新版。收藏、历史、笔记、修改过的正文和显示偏好保留。旧 Markdown 资料改为私有，补上内置概念别名和新增馆藏 |
| 真实模型 | 打包的 Windows 版从发现页打开 AI，连接本机已登录的 ChatGPT，完成关于通胀与实际利率的问答。隔离模式下收到 60 个回复片段，收录后 115 字对话保留为折叠原文，概要 64 字。这是样本结果，长度和回答质量取决于模型 |
| 对话与知识整理 | 本机兼容接口模拟流式回复、中断、取消、数学公式、重试和生成结构化内容。检查实际请求，移除当前文章后不会再发送这条引用。关闭保留原文后只保存正文。收录手写笔记保持原文且调用次数为零 |
| 订阅 | 实际从 Solidot 预览 20 条。组合刷新从 Solidot、Quanta、Our World in Data 取回 35 条。测试筛选、来源跳转入口、收录、再次刷新与重启去重。浅深两套主题中，无图首卡悬停时测得的最低文字对比分别为 5.58 和 8.66 |
| 浏览和专题 | 供稿 100 条，滚动加载、进入第 40 条、返回原位置、隐藏和还原。模拟 AI 选读及翻译时保留原文，只有选中的材料进入专题编排。手动补充、版本恢复和跨日释放精选通过 |
| 长时间线 | 2,000 个节点，覆盖重叠区间、公元前、近似时间、同页切换两条线、搜索末条、按段加载、三级跳转及返回时恢复筛选和滚动位置。窄屏长日期单独排在标题上方 |
| Obsidian | 用实际文件夹和独立测试笔记走预览、只读索引、引用与反向引用、显示彩色图片、重命名、监听外部变动、开启写回、外部改写冲突和保留双方版本。文件选择器在测试中只替换了返回路径，使用真实文件读写 |
| Agent | 用独立令牌、打包后的 stdio MCP、HTTP 和投递目录实测。验证未授权和撤销后拒绝，公共读取排除私人材料，可信供稿自动接收，未信任的进入预览，重复、覆盖与恢复按来源处理。应用退出后放入 JSON 和 Markdown，再启动处理 |
| Android 15 模拟器 | 使用隔离的 x86_64 系统镜像和 Android System WebView 124。验证安装、覆盖升级、强制停止后的系统分享、运行中分享、收藏、系统键盘写笔记、导出 Markdown 后读取核对、全局提问与移除 @、深浅切换、真实 RSS、长按 interest 查词保存例句、生词本复习、系统返回。专题搜索 755 后定位安史之乱，返回两级保留筛选。最后从模拟器读回安装文件，与交付 APK 逐字节相同 |
| 两个客户端 | 同一台机器上运行桌面成品、触屏移动网页和本机 Worker。移动端读取桌面二维码图片，配对后双向同步笔记、生词。测试供稿者发来两条，手机审阅标题和数量后收录，电脑同步可见，随后撤销授权 |
| Windows 与 Android 联调 | 正式包在本机 HTTP 配对未能连接。改用只信任回环地址临时证书的独立 HTTPS 测试包，应用代码和网页资源与该次构建逐项比对。Android 从系统文件选择器读取 Windows 配对二维码，双向编辑笔记，同步生词和分享文字。模拟供稿者提交事件、关联概念和一组可逐层跳转的时间线，受信任的数据自动进入发现与专题。撤销后请求返回 401，重启仍提示重新配对。重连后保留断开期间编辑的两份笔记。临时证书未加入系统或交付 APK |
| 同步服务 | 在回环地址实测 Streamable HTTP MCP 初始化、读取偏好、投稿、授权撤销、设备撤销、一次性邀请、冲突保留两份、重复同步、加密快照及 Vault 排除范围。Wrangler 只做本地运行及 dry-run |
| 离线与网页 | Chrome 和 Edge 断网打开单文件阅读包，触屏选择、记录导出和重复合并通过。移动网页刷新后可离线读书架、生词和时间线。桌面 Chromium 和 WebKit 载入 iOS 内置离线资源，另用模拟桥检查分享、RSS、模型配置、提问、收录、请求发音、导出、重载清除 API Key |

本机单次压力样本含 10,000 个生成的概念和 21 条馆藏。分 20 批写入 942 ms，读出 66 ms，打包程序拉起到首页 930 ms，搜索末条 19 ms，进入含 500 个关联概念的专题 79 ms。计时含自动化操作，不能用于推算其他设备表现。

## 平台状态

- **Windows x64** 用解压目录里的程序运行。测试模式启用离屏渲染，系统窗口按钮、实际屏幕缩放下的拖动、默认浏览器登录跳转及文件对话框仍需真人体验。建议把整个目录放在普通应用目录下。曾遇到系统临时目录 ACL 阻止 Electron 启动，验证中没有放宽系统权限。
- **Apple Silicon** 使用独立的 iWonder.app 启动入口，内含原始 Electron.app 和阅读资源。检查 Mach-O 架构、可执行位、框架链接、Info.plist、图标、运行时逐项 CRC、应用资源与 Windows 版 ASAR 一致性。未在 macOS 启动，未进行 Developer ID 签名、公证或钥匙串测试。
- **Android** 以内部测试密钥签名。验证 v2 / v3 签名、resources.arsc 对齐、DEX、ZIP 完整性和网页资源逐项一致性。在模拟器复现并修复软键盘遮住「完成」、深色系统栏对比度、长标题挤压、设备被撤销后状态不明确和未安装语音引擎时长期等待的问题。设备没有英语语音引擎，已检查错误提示，未试听发音。未在实体手机安装。
- **iOS** 交付离线 Xcode 工程。检查 Swift 语法树、工程引用、权限清单、内置脚本哈希和压缩包。尚未在 Xcode 编译、签名、运行模拟器或真机，没有可安装 IPA。

## 包与源码

Windows 压缩包解压到独立目录再启动，检查 CLI 示例、入门页、旧版升级、读写、对话、资料库和时间线。源码包解压到独立目录，安装锁文件依赖后运行下列检查。内测版的 25 项基础测试与成品交互测试分开统计。设备撤销用例会主动触发 HTTP 401，另有普通断网后仍允许自动重试的用例。

## 运行检查

需要保持当前桌面和全屏播放时，运行 `npm run check:background`。它运行单元测试、构建和无头浏览器中的桌面阅读器、离线版与手机网页端测试。桌面阅读器使用模拟通信接口和测试文章，验证节目筛选、图注、放大、目录、连续切换语言与字号后的段落位置、公式和尾注。即使设置了 IW_CLOUD_TEST，也跳过需要启动 Electron 的跨端配对。桌面窗口、重启、恢复、打包应用和跨端配对由完整验收单独覆盖。

### Mac 图文阅读核验

2027-01-01 在 Apple Silicon 上通过阅读器的网络与缓存代码复测了 NASA APOD、IT之家和 Smithsonian 的公开页面。三篇均先返回正文，随后分别读到 2、6、20 张配图。Smithsonian 缩略图的映射地址例外仅匹配实际使用的图片主机。Solidot 实网连接超时，松散文本、行内链接和换行分段只通过本地样例验证。

MIT Technology Review 的公开订阅在正文中夹有两个 XML 不允许的退格符。替换后实测读入 10 条，结构错误和 DTD 仍会拒绝。ArchDaily 样本中，5 篇有正文，19 篇的出版方元数据明确标有受限章节。网球项目一文可读取 1,385 个字符的公开导语和 1 张图片，保留预览标记。仅出现加载动画不会触发该标记。

后台验证还覆盖了本机缓存的长文、窄窗口、暗色模式及重复打开。模拟网络中断后重新打开缓存，重试只请求未成功的插图，原文、图注和已有图片保持一致。全局与书架搜索均按原标题查回已移出推荐的内容。外部稿件、图片、个人数据库和译文均不随源码或应用包分发。Apple Silicon 测试包核对了入口架构、资源和本机临时签名，未做开发者证书签名、公证或前台启动验收。

从源码根目录执行。需要本机安装 Node.js、npm、Python 3 和 Chrome。Windows 电脑可将 IW_BROWSER 设为 msedge 测试 Edge。常规测试不会提交真实模型请求。

```sh
npm ci
npm run check:beta
npm run pack
npm run mobile
python scripts/ios.py
node tests/local-web.cjs
node tests/native-bridge.cjs
```

安装 Playwright WebKit 后，后两条会额外跑 WebKit。用打包成品做明确的联网复测时，在 Windows PowerShell 使用下列命令。真实订阅会消耗模型额度。UI 脚本使用独立的测试数据。

```powershell
$exe = (Resolve-Path release/iWonder-win32-x64/iWonder.exe).Path
$env:IW_MCP_PATH = (Resolve-Path release/iWonder-win32-x64/resources/agent/iwonder-mcp.cjs).Path
npm test
$env:IW_NETWORK_TEST = '1'
foreach ($test in @('upgrade','intake','feed','ui','beta','timeline','layout','scale','mobile')) {
  node "tests/$test.cjs" $exe
  if ($LASTEXITCODE) { throw $test }
}
$env:IW_CHATGPT_TEST = '1'
node tests/chatgpt.cjs $exe
npm run guide
```

- Android 使用独立 ADB 服务，只连接为本次验收创建的模拟器。HTTP 联调由同机桌面和浏览器执行。HTTPS 模拟器测试把回环服务端口反向转发至模拟器，用只在测试包内生效的本机证书配置。结束时关闭转发、服务和模拟器。交付物检查明确排除测试证书、私钥和测试专用网络配置。
- 服务复现、明文数据边界和跨设备联调见[同步说明](cloud.md)。实际供稿连接见[Agent 说明](agents.md)。在没有外部回稿文件时，tests/once.cjs 会停止，脚本本身不发送消息。
- Android Studio 直接打开 mobile/android，预先运行 npm run mobile。本机离线构建脚本 scripts/android.py 使用 artifacts/android 中的 JDK 21、aapt2、Android 15 编译类库、D8 与 apksig。签名私钥仅存于构建目录，源码压缩包不包含私钥。iOS 工程生成器的附加语法检查依赖 openstep-parser、tree-sitter 和 tree-sitter-swift。
- macOS 上可用 npm run pack 直接构建当前平台。在 Windows 上用 python scripts/mac-bundle.py 构建 ARM64 入口需要 Go、Windows 版 app.asar、独立工具包和 Electron 运行时。本次用 Go 1.27.5 交叉编译启动程序。scripts/archive.py 用于本地总装，依赖已生成的平台文件、入门页及带 iWonder/ 前缀的 git archive 源码包。
- 开发环境的 SQLite 模块会打印实验性提示。前端为离线使用内置词典和公式字体，Vite 会给出较大的 JS / CSS 包提示。应用首次加载会读取这些资源，查询词典时才解析词条。

## 仍需实机或外部环境

- 没有将服务部署到公网。跨公网同步、远端 Bot 在电脑关机时直接投递、生产限流和服务器恢复不在本机验证范围内。真实 Grok Bot 供稿尚未收到，未设置每日例程。
- 付费 API 服务、真实模型的持续可用性、实际计费、长时间后台运行、操作系统语音包和外部 Obsidian 插件未逐一验证。公开订阅的内容和可用性随时会变化。桌面端开启「自动获取原文配图」后，打开公开 RSS 条目时尝试加载来源网页，关闭后可手动加载。正文与插图缓存在本机，不随原始条目同步。来源只开放预览、需要脚本渲染或正文结构无法识别时，保留订阅摘要和原网页入口。
- Codex 隔离连接使用本机应用服务器的实验性接口。可通过 `codex app-server generate-json-schema --experimental --out <目录>` 核对 ThreadStartParams 与 ThreadStartResponse 中的 isolatedDynamicTools 字段。版本不兼容时停止提交材料，用户可以更新 Codex 或选择自己的 API。涉及三方服务时仍应核对服务条款与数据处理方式。

本次于 2027-01-01 核对 [Codex App Server](https://developers.openai.com/codex/app-server/)、[Electron 打包说明](https://www.electronjs.org/docs/latest/tutorial/application-distribution)、[Android Emulator 命令行](https://developer.android.com/studio/run/emulator-commandline) 和 [Go 工具链](https://go.dev/dl/)。

## 馆藏核验入口

正文中的观点和类比为本项目撰写，封面为原创示意。以下资料核于 2026-12-31。

- [欧洲南方天文台，2019-04-10](https://www.eso.org/public/news/eso1907/) 发布 M87 黑洞图像。
- [瑞典皇家科学院，2022-10-04](https://www.nobelprize.org/uploads/2022/10/press-physicsprize2022.pdf) 物理学奖与贝尔检验。
- [欧洲中央银行，2024-06-06](https://www.ecb.europa.eu/press/pr/date/2024/html/ecb.mp240606~2148ecdb3c.en.html) 利率决定。
- [瑞典皇家科学院，2024-10-09](https://www.nobelprize.org/uploads/2024/10/press-chemistryprize2024-3.pdf) 蛋白质设计和结构预测。
- [LIGO，2016-02-11](https://www.ligo.caltech.edu/news/ligo20160211) 首次直接探测引力波。
