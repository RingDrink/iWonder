# Agent 供稿

## 选入口

| 生产者 | 接入 | 应用关着时 |
|---|---|---|
| 本机 Codex、Claude Code、其他支持 stdio 的客户端 | 本机 MCP 或 CLI | 等待桌面应用运行 |
| 本机脚本 | 回环 HTTP | 等待桌面应用运行 |
| 能写入专用同步目录的 Agent | JSON 或 Markdown 文件 | 可先落盘，用户端下次启动时处理 |
| Grok Bot 等远程 Agent | 配置同步服务后，使用 Streamable HTTP MCP 或 HTTPS 投递 | 服务暂存，任一已配对设备同步时处理 |

iWonder 负责接收、校验、授权、去重和展示。定时与主动检索交给用户选用的 Agent。对话侧栏连接的模型只处理用户发起的任务，模型和供稿者分别授权。

## 让能操作 Mac 的 Bot 自己读取供稿要求

在「设置 → Agent」启用 Mac 供稿接口。需要 Node.js 22 或更高版本。先让 Bot 在这台 Mac 上执行 `~/.local/bin/iwonder`，确认可以读取供稿要求。「在 Grok Bot 中预填连接说明」会打开主 Bot 的输入框，发送前可检查内容。其他 Bot 只需知道这个命令的路径。

以后可以直接说「把最近两天的航天新闻投给 iWonder」。Bot 运行命令获取最新关注主题、规则、样例与提交方法。命令加 `validate` 只校验，另加 `publish` 提交，两者都从标准输入或文件接收 JSON。结果中 `queued` 表示等待收件箱审核，`duplicate` 表示已有相同待审稿件。

该入口授权给当前 Mac 系统用户下能执行命令的程序，无法区分不同 Bot。默认提交到收件箱。勾选「自动收录 Mac 供稿接口的新稿」后，后续新稿直接进入信息流，已有待审稿保持原状。两种模式都不能读取书架或覆盖已有条目。关闭自动收录后恢复审核，撤销接口会重置此选项。应用退出后接口停止，重新打开后更新临时凭据。撤销会停用该入口并移除应用安装的命令。需要单独撤销每个 Bot 时使用下面的独立令牌。只在云端运行且不能操作这台 Mac 的 Bot 仍需远程服务。

## 新闻配图

供稿时可将有使用权的原文缩略图放入条目的 `image` 字段，使用 JPEG data URL（含前缀最多 160000 个字符），用 `imageCredit` 标注图片出处。请先缩小图片并清除定位等元数据，整批 JSON 限 2 MiB。图片随条目保存和同步。图片不可用时省略这两个字段。开启「设置 → 阅读 → 自动获取原文配图」后，桌面版会在显示缺图的公开新闻时访问 HTTPS 原文页和图片网站。优先使用本机缓存，从网页分享标签或结构化数据读取配图，失败时使用主题插画。关闭后仍可显示缓存图片。

新闻会在阅读时根据概念名和别名自动匹配，保留供稿关联，已有四个关联时不再补充。可在「设置 → 阅读」开启 ChatGPT 自动补充概念卡。本机接口的公开新闻收录后，客户端将标题、摘要及其中匹配到的概念名交给 ChatGPT 分批生成卡片，使用订阅额度。未收录的稿件不触发生成。

## 本机连接

1. 桌面打开「设置 → Agent → 独立授权」，填写名称，选权限后点「生成授权」。令牌仅显示一次。默认通过收件箱预览，勾选信任后自动进入信息流。可独立允许更新自己以前的条目，读取公共内容也单独选择。
2. 展开「连接本机 MCP」，复制应用显示的文件路径。客户端命令用 `node`，参数为这个路径。Node.js 22+ 即可运行打包版。Windows 包位于 `resources/agent/`，Apple Silicon 包位于 `iWonder.app/Contents/Resources/agent/`。独立工具包解压后也有 `agent/`。
3. 在客户端的密钥设置中给服务进程提供环境变量 `IWONDER_TOKEN`。本机默认端口 47831，使用非默认测试端口时以 `IWONDER_PORT` 指定。令牌不能写入项目或贴入对话。每台机器单独生成授权，不要把一个本机令牌当成远程令牌。
4. 让 Agent 先调用 `iwonder_daily`，再提交样例。可先试 [两条关联内容](../examples/bundle.json) 和 [分层时间线](../examples/timeline.json)。在「设置 → Agent」撤销后，旧令牌立即失效。

| 工具 | 数据 |
|---|---|
| iwonder_daily | 返回关注的专题、编辑偏好与提交格式 |
| iwonder_publish | 接收 version 和 items，按授权自动接收或排队 |
| iwonder_search | 本机且有读取权限时，按 query 查最多 30 条公共内容 |
| iwonder_get | 本机且有读取权限时，按 id 读一条公共内容 |

读取公共内容包括内置、订阅、人工导入的公开内容包和允许的供稿。私人收录、手工导入或目录自动收录的 Markdown、笔记、会话、密钥、Vault 及其本地关联内容不开放读取。本机接口使用 127.0.0.1，创建授权时未明确允许的自动收录和更新均关闭。每日规则和关注主题会提供给获授权的供稿者。在偏好中只写可与供稿者分享的内容。

## 命令行与 HTTP

在独立工具包的 iWonder 目录中执行。validate 只做单包结构检查，跨条目关系、所有权和最终落库由应用验证。

```sh
node agent/iwonder-cli.cjs validate examples/bundle.json
node agent/iwonder-cli.cjs daily
node agent/iwonder-cli.cjs put examples/bundle.json
node agent/iwonder-cli.cjs search 热岛
node agent/iwonder-cli.cjs get urban-heat
```

源码环境把上面的程序路径换成 `scripts/client.cjs`。本地 MCP 入口是 `scripts/mcp.cjs`。HTTP 客户端在 Authorization 头中使用 Bearer 令牌，提交 JSON 时 Content-Type 为 application/json。服务仅绑定 127.0.0.1，拒绝带网页 Origin 或 Sec-Fetch-Site 的请求。

| 请求 | 用途 |
|---|---|
| GET /v1/daily | 取编辑要求和格式 |
| POST /v1/items | 供稿，最多 2 MiB |
| GET /v1/items | 经授权读取公共条目 |

## 给 Grok Bot

在 [Grok Bot 的 MCP 文档](https://docs.grok.com/grok-bot/mcp) 中，Command 运行在 Bot 的云电脑，Streamable HTTP 适合连接可达的远程服务。核对日期为 2027-01-01。

- **已有专用同步目录**。让能写入该目录的 Agent 落一份 UTF-8 JSON，先写临时文件，完成后改为 .json。iWonder 在「设置 → Agent → 文件夹投递」选同一专用目录。默认在收件箱逐份预览。勾选自动收录会立刻处理目录中已有的文件，运行期间约每 30 秒检查一次。每次读取按文件名倒序的前 100 个 JSON 或 Markdown 文件，自动处理上限为每份 2 MiB。建议使用日期在前的文件名。写入权限由既有系统管理。
- **已连接同步空间**。打开「设置 → 同步 → 添加远程 Agent」。分别选择信任和允许更新，生成令牌。在 Bot 的自定义连接器中选 Remote HTTPS，填入界面给出的 MCP 地址，单独设置 Authorization 头。URL 形如 `https://<host>/v1/<room>/mcp`。远程工具仅有 daily 和 publish。远程令牌不能读书架。直接调用 HTTPS 时用同一前缀下的 /daily 和 /items，也可以让 CLI 使用界面提供的 `IWONDER_URL` 和 `IWONDER_TOKEN`。
- **未部署服务**。回环地址只对运行 iWonder 的本机有效。云端 Bot 无法用自己的 localhost 访问这台电脑。可先走本机文件或已有同步盘。详见[本地验证](cloud.md)。

一次配置后，任务可以很短。例如「每天早上 7 点填充我的 iWonder」。自定义约束放在「设置 → Agent → 整理偏好」。默认规则要求优先一手资料、保留原文出处和报道日期、注明不确定性、复用概念 ID、对持续事件写清增量，最多突出约 12 条精选，候选可更多。iWonder 不会替用户创建或修改 Bot 例程。

## 内容协议

以 [JSON Schema](bundle.schema.json) 和样例为准。version 为 1，每包 1 至 500 条，允许同一批里的前向引用。ID 使用 1 至 80 个英文字母、数字、连字符或下划线。保留应用内建的 vault-、iw-、md-、feed- 前缀给应用使用。Agent 用独立的稳定前缀。每次更新提交完整条目，沿用原 ID 和类型。

- 公共字段为 id、kind、title、topics、summary、body。正文上限六万字，original 最多五十万字，translation 可附逐段译文。source 和 url 标明出处。
- event 需要来源与 YYYY-MM-DD 格式的报道日期 date。可用 occurred 标事件日期，update 写新进展，featured 推荐精选。旧事件的增量沿用 ID，全新事件有自己的 ID。
- concept 可设置 english 和多语言 aliases。links 只指向概念，refs 可指向其他类型。article、source、topic 和 timeline 可以通过 blocks 编排内容。
- 时间线每点有 when 与 label，可给 end、detail 及目标条目 target 或专题名 topic。时间标签保留原文，允许公元前、约数、区间和重叠。由供稿者确定顺序和层级。outline、collection、reference 使用 ids，table 使用字符串二维数组 rows。控件只消费数据。
- 未授权更新、冲突 ID 或无效引用会被拦截。本机受信任供稿的相同内容会跳过。远端返回 202 代表已排队，设备收到后才会完成关系校验。审核或错误提示以用户端为准。
