const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const { openStore } = require("../desktop/core.cjs");
const { agent } = require("../desktop/agent.cjs");
const sample = require("../examples/bundle.json");
test("MCP stdio initialization, publication, lookup and revocation", async (t) => {
  const db = openStore(":memory:", require("../desktop/seed.json"));
  const api = agent(db, () => {});
  await api.start();
  const token = api.grant("fixture", true);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [process.env.IW_MCP_PATH || require.resolve("../scripts/mcp.cjs")],
    env: { IWONDER_TOKEN: token, IWONDER_PORT: new URL(api.info().url).port },
  });
  const client = new Client({ name: "iwonder-tests", version: "1.0.0" });
  t.after(async () => {
    await client.close();
    api.stop();
    db.close();
  });
  await client.connect(transport);
  const tools = await client.listTools();
  assert.equal(tools.tools.length, 4);
  const call = async (name, args) =>
    client.callTool({ name: "iwonder_" + name, arguments: args });
  assert.match(
    JSON.parse((await call("daily", {})).content[0].text).rules,
    /来源/,
  );
  const result = await call("publish", sample);
  assert.equal(JSON.parse(result.content[0].text).added, 2);
  assert.equal(
    JSON.parse((await call("search", { query: "热岛" })).content[0].text)
      .length,
    2,
  );
  const read = await call("get", { id: "urban-heat" });
  assert.equal(JSON.parse(read.content[0].text).title, "城市热岛");
  api.revoke(api.info().grants[0].id);
  assert.equal((await call("get", { id: "bell" })).isError, true);
});
