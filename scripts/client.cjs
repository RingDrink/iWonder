const { validate, bundle } = require("../desktop/schema.cjs");
async function client(method, payload, route = "items") {
  const key = process.env.IWONDER_TOKEN;
  if (!key) throw Error("请通过 IWONDER_TOKEN 提供本机 Agent 令牌");
  const port = Number(process.env.IWONDER_PORT || 47831);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("端口无效");
  const target = new URL(
    process.env.IWONDER_URL || "http://127.0.0.1:" + port + "/v1/items",
  );
  if (
    target.username ||
    target.password ||
    target.search ||
    target.hash ||
    !(
      target.protocol === "https:" ||
      (target.protocol === "http:" && target.hostname === "127.0.0.1")
    )
  )
    throw Error("投递地址无效");
  target.pathname = target.pathname.replace(/items$/, route);
  const res = await fetch(target, {
    method,
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: payload ? JSON.stringify(validate(bundle, payload)) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  }).catch(() => {
    throw Error("本机接口不可用，请启动 iWonder 并确认已授权");
  });
  const value = await res.json();
  if (!res.ok) throw Error(value.error || "请求失败");
  return value;
}
async function search(q) {
  const { items } = await client("GET");
  return items
    .filter((x) =>
      [x.title, x.english, ...(x.aliases || []), x.summary, x.body, ...x.topics]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
    )
    .slice(0, 30)
    .map(({ body, original, translation, blocks, ...info }) => info);
}
module.exports = { client, search };
if (require.main === module) {
  const [command, arg] = process.argv.slice(2);
  async function main() {
    if (command === "daily") return client("GET", undefined, "daily");
    if (command === "search") return search(arg || "");
    if (command === "get")
      return (await client("GET")).items.find((x) => x.id === arg) || null;
    if (command === "put" || command === "validate") {
      const data = JSON.parse(
        require("node:fs")
          .readFileSync(arg || 0, "utf8")
          .replace(/^\uFEFF/, ""),
      );
      return command === "put"
        ? client("POST", data)
        : { items: validate(bundle, data).items.length };
    }
    throw Error(
      "用法：node scripts/client.cjs validate|put [file.json] / search [text] / get id / daily",
    );
  }
  main()
    .then((v) => console.log(JSON.stringify(v, null, 2)))
    .catch((e) => {
      console.error(e instanceof SyntaxError ? "JSON 解析失败" : e.message);
      process.exitCode = 1;
    });
}
