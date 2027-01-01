// Both clients hash the same normalized content, independent of file location.
function parseMarkdown(text, filename, date) {
  const [head, ...rest] = text.trim().split(/\r?\n/);
  const body = head.startsWith("# ")
    ? rest.join("\n").trim() || head.slice(2).trim()
    : text.trim();
  const title = (
    head.startsWith("# ") ? head.slice(2).trim() || filename : filename
  ).slice(0, 120);
  return {
    kind: "event",
    date,
    title,
    body,
    summary: body.split("\n")[0].slice(0, 130),
    topics: ["随手读"],
    source: "Markdown 导入",
  };
}
function markdownKey({ title, body }) {
  return title + "\n" + body;
}
module.exports = { parseMarkdown, markdownKey };
