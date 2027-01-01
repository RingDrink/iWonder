// Build a standalone walkthrough from the public examples in the acceptance tests.
const { readFileSync, writeFileSync, existsSync } = require("node:fs");
const hasAndroid = ["home", "lookup", "timeline"].every((name) =>
  existsSync("artifacts/android-" + name + ".png"),
);
const { version } = require("../package.json");
const img = (name) =>
  "data:image/png;base64," + readFileSync(name).toString("base64");
const picture = (name, alt) =>
  '<img src="' + img("artifacts/" + name + ".png") + '" alt="' + alt + '">';
const mark = img("public/icon.png");
const page = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>第一次使用 iWonder</title><link rel="icon" href="${mark}">
<style>
*{box-sizing:border-box}html{scroll-padding-top:28px}body{margin:0 auto;width:min(980px,89%);font:16px/1.85 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;color:#191919;background:white}
header,footer{display:flex;align-items:center;justify-content:space-between;padding:26px 0;border-bottom:1px solid #ddd}
header b{font:700 25px/1.1 Georgia,serif;display:flex;align-items:center;gap:10px;letter-spacing:-.75px}
header img{width:30px}header span,footer,figcaption,small,.sub{font-size:14px;color:#636363}
h1{font-size:clamp(32px,4.7vw,52px);letter-spacing:-.04em;line-height:1.22;margin:52px 0 14px;text-wrap:balance}
h2{margin:0 0 16px;line-height:1.35;font-size:clamp(23px,3vw,29px);letter-spacing:-.04em}
h2 span{font-size:14px;vertical-align:middle;font-weight:500;margin-right:18px;letter-spacing:0;color:#777;font-variant-numeric:tabular-nums}
p{margin:0 0 12px;max-width:48em;text-wrap:pretty}nav{display:flex;gap:8px;flex-wrap:wrap;margin:25px 0 34px}
a{color:inherit;text-underline-offset:4px}nav a{display:inline-block;border-radius:7px;text-decoration:none;background:#f2f2f2;padding:7px 16px;font-size:14px}
nav a:hover,nav a:focus-visible{color:white;background:#191919}
section{margin:55px 0;border-top:1px solid #dedede;padding-top:40px}figure{margin:26px 0 0}
figure img,.phone img{width:100%;border:1px solid #dfdfdf;box-shadow:0 6px 23px #0000000b;border-radius:11px;display:block}
figcaption{margin-top:10px}ol{padding-left:1.35em;margin:12px 0 18px}li{padding:3px 0 3px 7px}li::marker{font-variant-numeric:tabular-nums;color:#666}
kbd{background:#f4f4f4;border:1px solid #ddd;border-radius:5px;white-space:nowrap;padding:2px 6px;font:13px system-ui}
.phones{display:flex;gap:3.5%;margin:26px 0 0}.phone{flex:1;min-width:0}.phone img{border-radius:20px}
details{padding:14px 0;border-bottom:1px solid #eee}summary{font-weight:600;cursor:pointer}details p{font-size:15px;margin-top:12px}footer{margin-bottom:36px;border-top:1px solid #ddd;border-bottom:none}
@media(max-width:610px){body{font-size:15px}section{padding-top:28px;margin:34px 0}header span{font-size:12px}h1{margin-top:34px}nav a{padding:6px 12px}.phones{overflow:auto;gap:18px;scroll-snap-type:x mandatory;padding-bottom:10px}.phone{flex:0 0 min(78%,275px);scroll-snap-align:start}h2 span{margin-right:10px}figure img{border-radius:6px}}
@media(prefers-color-scheme:dark){body{color:#ededed;background:#161616}header span,small,figcaption,footer,.sub,h2 span,li::marker{color:#b8b8b8}nav a,kbd{background:#303030}nav a:hover,nav a:focus-visible{background:white;color:black}header,section,footer,kbd,details,figure img,.phone img{border-color:#434343}}
</style></head><body id="top"><header><b><img alt="" src="${mark}">iWonder</b><span>内测版 ${version}　／　入门</span></header>
<main><h1>从一个好奇的问题开始</h1>
<p>打开「发现」，点开黑洞的第一张照片。读到「事件视界」时，点一下虚线，看看光为什么逃不出来。你可以一直往下读，也可以沿原路返回。</p>
<nav aria-label="入门目录"><a href="#feed">订阅</a><a href="#ask">对话与收录</a><a href="#timeline">专题</a><a href="#words">手机查词</a><a href="#vault">资料库与备份</a></nav>
<figure>${picture("discover", "发现页的黑洞示意图和继续探索列表")}<figcaption>首次启动展示带有原始日期的馆藏。想看每日更新，先添加一个来源。</figcaption></figure>
<section id="feed"><h2><span>01</span>先填满自己的发现页</h2>
<ol><li>点「发现」右上角的 <b>订阅源</b>，选择 <b>添加组合</b>。组合包含 Solidot、Quanta 和 Our World in Data。</li>
<li>点 <b>填充发现页</b>。今后点刷新图标就能补充更新。想在启动时自动刷新，可在订阅源页面开启。</li>
<li>连接模型后，点 <b>精选</b> 可以根据订阅摘要生成中文导读。向下滚动仍可浏览其他文章。清除精选会回到来源原有的标题与内容。</li></ol>
<p class="sub">网络受限时可以先读馆藏。桌面支持公开 HTTPS 订阅源，网页版还取决于来源是否允许跨站读取。</p></section>
<section id="ask"><h2><span>02</span>随时提问，值得再读的对话再收录</h2>
<p>在任意页面点顶栏 <b>AI</b>，或按 <kbd>Ctrl / ⌘ J</kbd>。桌面点 <b>连接 ChatGPT</b> 可沿用本机 Codex 登录，也可在设置里接入兼容 API。模型请求会使用对应账号的额度。</p>
<p>从文章里点「提问」会默认带上当前文章。点 <b>×</b> 去掉引用，或用 <b>@</b> 另选材料。要完全换话题，点 <b>＋</b> 开新对话，避免带上最近四轮问答。</p>
<figure>${picture("beta-chatgpt-article", "右侧是真实 ChatGPT 对话，左侧为收录到书架的概要和折叠原文")}<figcaption>在对话底部点「收录对话」。原文默认保留，可以在确认前关掉。手写笔记按原样收录。</figcaption></figure></section>
<section id="timeline"><h2><span>03</span>进入一条时间线</h2>
<p>从「专题」打开 <b>中国古代史</b>，点唐朝，再进入安史之乱。每次只看一条主线，按返回或点上方路径就能回到上一层。在专题页搜索 <b>755</b> 也能直达对应事件，点「查看全部」恢复整条线。</p>
<figure>${picture("beta-timeline", "中国古代史时间线，唐朝右侧有进入下一级的箭头")}<figcaption>自己整理时，点「创建专题」选材料。可以亲自排序、写导语，也能让模型试排，预览后再决定是否保存。</figcaption></figure></section>
<section id="words"><h2><span>04</span>把英语阅读放进日常信息流</h2>
<p>在「发现」选 <b>英语精读</b>，打开文章切到 <b>对照</b>。选中 <i>interest</i>，点「查词」，再点「加入生词本」。回到「书架 → 生词本」可以连着原句复习。听发音需要设备提供英语语音。</p>
<div class="phones">${[
  ["home", "发现与订阅源"],
  ["lookup", "词义与例句"],
  ["timeline", "唐朝时间线"],
]
  .map(
    ([name, alt]) =>
      '<div class="phone">' +
      picture((hasAndroid ? "android-" : "mobile-") + name, alt) +
      "</div>",
  )
  .join("")}</div>
<figcaption>${hasAndroid ? "图中是 Android 15 模拟器安装内测 APK 后的实际画面。" : "手机宽度下的触屏网页实测画面。"}设备系统会影响选择文字、发音和分享体验。</figcaption></section>
<section id="vault"><h2><span>05</span>带上自己的资料</h2>
<details open><summary>我已经有 Obsidian 笔记</summary><p>桌面点 <b>连接资料库</b>，选择 Vault 根目录。预览后默认只读连接，文档会出现在本机索引。需要写回时，在「书架 → 资料库」单独开启。应用管理的文件写进 iWonder 子目录。</p></details>
<details><summary>我想让 Agent 每天供稿</summary><p>打开「设置 → Agent」，选择本机授权或专用投递目录。初次可保留人工预览，确认来源后再信任。远端 Bot 需要可访问的同步目录或已配置的服务。内测包不附带公网服务，也不会替你设置定时任务。</p></details>
<details><summary>我打算换电脑或升级</summary><p>先在「设置 → 数据」导出完整备份。备份是明文，可能含笔记、原文、资料库正文和对话。请妥善保存，别把它当供稿包发给别人。恢复会替换本机书架，模型密钥和设备配对需要单独配置。</p></details>
<details><summary>我想在手机和电脑之间同步</summary><p>内测版在本机验证了配对流程，未提供公网服务。已有同步服务时，先在桌面「设置 → 同步」创建空间，再点「添加设备」。手机选择「加入空间」，导入二维码图片或粘贴配对码。配对码只交给自己的设备。授权失效后本地内容仍可阅读，重新配对需要从另一台设备获取新码。断开后如果继续改动同一篇笔记，重新同步时可能保留两份，请核对后再整理。</p></details>
<details><summary>我找不到刚才读过的内容</summary><p>点顶栏搜索或按 <kbd>Ctrl / ⌘ K</kbd>，试试标题里的词、英文名或别名。收藏会跟踪条目更新，收录的文章会在书架保留独立副本。默认不自动清理，保留期限可在「设置 → 收录」调整。</p></details>
</section></main><footer><span>iWonder　·　离线入门</span><a href="#top">回到顶部 ↑</a></footer></body></html>`;
writeFileSync("release/iWonder-Guide.html", page);
console.log("Offline guide", Buffer.byteLength(page), "bytes");
