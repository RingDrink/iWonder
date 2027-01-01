const book = document.getElementById("book");
export const offline = !!book;
export const mobile = import.meta.env.MODE === "mobile";
const data = book ? JSON.parse(book.textContent) : null;
export const asset = (src) => data?.assets?.[src] || src;
export function localBridge() {
  const { id, items } = data;
  const key = "iwonder-read-" + id;
  let library = data.library;
  try {
    library = JSON.parse(localStorage.getItem(key)) ?? library;
  } catch {}
  function download(name, text) {
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return {
    listen: () => () => {},
    call: async (method, arg) => {
      switch (method) {
        case "state":
          return {
            items,
            library,
            models: [],
            agent: { grants: [] },
            files: [],
          };
        case "save":
          library = arg;
          try {
            localStorage.setItem(key, JSON.stringify(arg));
          } catch {
            throw Error("浏览器存储不可用，请在关闭前导出记录。");
          }
          return;
        case "external":
          if (/^https?:\/\//i.test(arg))
            window.open(arg, "_blank", "noopener,noreferrer");
          return;
        case "export":
          download(
            "iWonder-notes.md",
            library.notes
              .map(
                (n) =>
                  "## " +
                  (items.find((x) => x.id === n.ref)?.title ||
                    n.topic ||
                    "随手记") +
                  "\n\n" +
                  (n.quote
                    ? "> " + n.quote.replaceAll("\n", "\n> ") + "\n\n"
                    : "") +
                  n.text,
              )
              .join("\n\n"),
          );
          return true;
        case "progress":
          download(
            "iWonder-progress.json",
            JSON.stringify(
              {
                format: "iwonder-progress-1",
                notes: library.notes,
                words: library.words,
                positions: library.positions,
                saved: library.saved,
                history: library.history,
              },
              null,
              2,
            ),
          );
          return true;
        default:
          throw Error("请在桌面应用中操作");
      }
    },
  };
}
