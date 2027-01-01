const { z } = require("zod");
const fs = require("node:fs");
const { bundle } = require("../desktop/schema.cjs");
const schema = z.toJSONSchema(bundle, { io: "input" });
fs.writeFileSync(
  "docs/bundle.schema.json",
  JSON.stringify(schema, null, 2) + "\n",
);
