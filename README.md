# iWonder · 0.2.0 内测版

iWonder 是一款本地优先的中文知识阅读器。可以刷订阅、读简报、查英文词、点击概念、写笔记，再把值得保留的内容收进书架。AI 可以随时打开。基础阅读不需要账号。

[下载内测版](https://github.com/RingDrink/iWonder/releases) · [Apache 2.0](LICENSE)

## 第一次打开

1. 点「发现」里的黑洞插图或标题。在正文点带虚线的「事件视界」，深入了解后逐层返回。选中文字可以批注或引用提问。
2. 点顶栏「AI」。Windows 和 Mac 可点击「连接 ChatGPT」，通过本机 Codex 使用已登录的 ChatGPT 账号。应用先检查隔离阅读能力，旧版 Codex 不支持时会给出提示。也可以在「设置 → AI 服务」填写自己的兼容 API。手机使用 HTTPS API，密钥只在本次运行中保留。
3. 在「发现 → 订阅源」点「添加组合」，再点「填充发现页」。组合含 Solidot、Quanta、Our World in Data。刷新能补充内容，「精选」可让当前模型挑选并写中文导读，继续向下滚动仍可看其他条目。有更新日期的报道后，旧精选会让出首屏。
4. 在「发现 → 英语精读」切换「对照」，选中 interest 查词、听发音、加入生词本。回到「书架 → 生词本」可重看例句。
5. 在「专题 → 中国古代史」点击唐朝，再看安史之乱。点上方路径可直接回上层。在专题页搜索 755 会定位到匹配的节点，「查看全部」可以恢复整条时间线。「创建专题」可以选材料、调整顺序、手写导语或让 AI 编排，预览后再收录。
6. 桌面点「连接资料库」选择已经在用的 Obsidian Vault，先预览再只读连接。打开「书架 → 资料库」可管理写入。没有旧资料时可选空文件夹开始。

首次看到的是带日期的馆藏和示意插图。新闻来自你选择的订阅源或 Agent。没有默认订阅、默认远程空间或内置付费密钥。

## 下载包怎么用

| 文件 | 使用方法 |
|---|---|
| iWonder-Guide.html | 带有真实界面图的离线入门指南，桌面压缩包内也有一份 |
| iWonder-Windows-x64.zip | 解压完整文件夹后打开 iWonder.exe。保留 DLL、locales、resources。请使用普通应用目录，系统临时目录的沙箱权限可能阻止启动 |
| iWonder-Mac-arm64.zip | Apple Silicon 测试包。解压后打开 iWonder.app。应用内含 ARM64 启动程序、Electron 运行时和阅读资源。尚未完成 macOS 实机测试、产品签名和公证。系统拒绝运行时保留安全设置，改用源码构建 |
| iWonder-Android.apk | Android 8 及以上的内部测试签名包，需能运行现代网页功能的 Android System WebView。已在 Android 15 模拟器安装、升级和操作，未测实体手机 |
| iWonder-iOS-Xcode.zip | 自带离线资源的 Xcode 工程。在 Mac 用 Xcode 打开 iWonder.xcodeproj，选择开发团队和目标设备后构建。未生成已签名 IPA |
| iWonder-Mobile-Web.zip | 静态移动网页。解压后用本机 HTTP 测试服务器或自己的 HTTPS 站点运行。支持离线缓存与安装到主屏幕。直接用文件预览器打开无法启用这些功能 |
| iWonder.html | 单文件离线阅读包。用支持 JavaScript 的浏览器打开，数据由当前浏览器保存。可导出记录，再从桌面或手机导入 |
| iWonder-Agent.zip | 独立 MCP 和命令行客户端，桌面包也已附带。只需本机 Node.js 22+ |
| iWonder-source.zip | 本地源码快照，含云端服务代码、移动端工程、测试与说明 |

## 阅读、对话与收录

- Ctrl / ⌘ K 搜索，Ctrl / ⌘ J 开关 AI。Alt + 方向键前后导航。桌面可拖侧栏分隔线调宽，双击还原。手机在发现页顶部下拉刷新。
- 在文章里点「提问」会附上可删除的 @ 引用。全局对话可直接提问，也能引用笔记、专题、概念、收藏和选段。发送时会提供当前引用和最近四轮对话。开始全新问题时点「新对话」。
- 对话先留在历史。「收录」在书架保存一份独立版本，默认把原文折叠在概要下面。关闭保留原文只影响这份副本。手写笔记收录时保留正文。概念和时间线沿用原结构。
- 「设置 → 收录」可按内容类型选择原文默认值、写整理要求、设置事件和 RSS 的保留期限。默认一直保留。仍被收藏、笔记、生词、专题或其他关系引用的条目受保护。
- 选择模型、生成导读、翻译和整理前请留意发送范围及额度。AI 输出需要核对，特别是日期、引用和数字。API 订阅与桌面 ChatGPT 登录是两种连接方式。已有 Grok Bot 可以走供稿接口。

## 数据与权限

桌面书架保存在 Electron 用户数据目录的 reader.sqlite。升级前建议在「设置 → 数据」导出完整备份。Windows 默认目录是 %APPDATA% 下的 iWonder，Mac 默认在 ~/Library/Application Support/iWonder。手机与移动网页在当前应用或网站数据中保存。清理网站数据、卸载或切换设备前请备份。

完整 JSON 备份是明文，含会话、个人笔记、资料库的索引正文和阅读状态。它不含模型密钥、授权令牌、Obsidian 的附件与插件配置。恢复会替换本机书架、断开空间和资料库，桌面在恢复前自动保存一份 before-restore JSON。完整备份不应发给 Agent。离线阅读包只打包公共内容，分享之前仍请检查导入的 JSON 与供稿是否适合分享。

桌面通过操作系统的安全存储保护 API 凭据。手机空间配对凭据位于应用数据内。本机 Agent 只有在授权且 iWonder 运行时才能投递。同步空间需另有服务地址，内测只做本机联调。Android 原生应用需使用设备信任的 HTTPS 服务。设备被撤销后，自动同步暂停，已下载的内容继续保留。不会自动创建 Grok Bot 定时任务。

- [Agent 接入与内容包](docs/agents.md)
- [可选同步空间及本地验证](docs/cloud.md)
- [数据类型、控件、收录与保留规则](docs/design.md)
- [构建和验证记录](docs/verification.md)

## 从源码启动

开发环境使用 Node.js 24、npm、Python 3。进入仓库根目录运行以下命令。

```sh
npm ci
npm start
```

`npm run pack` 构建当前桌面平台。移动端先运行 `npm run mobile`。Android Studio 打开 mobile/android。运行 `python scripts/ios.py` 后可用 Xcode 打开 mobile/ios。构建包内的第三方许可见 THIRD-PARTY.txt 和随附的资源许可。

## 许可证

iWonder 的项目代码采用 [Apache License 2.0](LICENSE)。第三方依赖与资源遵循各自的许可证，详见随包提供的 THIRD-PARTY.txt 和 [ECDICT 许可](public/ECDICT-LICENSE.txt)。
