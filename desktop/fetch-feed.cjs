const { feedUrl, parseFeed } = require("./feeds.cjs");
const { publicResponse } = require("./public-network.cjs");
async function fetchFeed({ url, topic }, existing) {
  url = feedUrl(url);
  const response = await publicResponse(
    new URL(url),
    AbortSignal.timeout(15000),
    "application/rss+xml, application/atom+xml, application/xml, text/xml",
  ).catch(() => {
    throw Error("订阅源连接失败，请检查网络和公开地址");
  });
  if (response.statusCode !== 200) {
    response.destroy();
    throw Error("订阅源返回 " + response.statusCode + "，请使用最终订阅地址");
  }
  const chunks = [];
  let n = 0;
  for await (const chunk of response) {
    n += chunk.length;
    if (n > 3000000) throw Error("订阅文件超过 3 MB");
    chunks.push(chunk);
  }
  return parseFeed(
    Buffer.concat(chunks).toString("utf8"),
    url,
    topic,
    existing,
  );
}
module.exports = { fetchFeed };
