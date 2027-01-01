import React, { useState } from "react";
import { Plus, Layers, Check, ArrowUp, ArrowDown, X } from "lucide-react";
import { useApp, Modal, Find, Empty, Icon } from "./shared";
import { offline } from "./portable";

export function SubjectButton({ subject, topic }) {
  const [open, setOpen] = useState(false);
  if (offline) return null;
  const edit = subject?.id.startsWith("iw-topic-") ? subject : null;
  return (
    <>
      <button className="soft subjectButton" onClick={() => setOpen(true)}>
        {edit ? <Layers /> : <Plus />}
        {edit ? "补充专题" : "创建专题"}
      </button>
      {open && (
        <Builder prior={edit} topic={topic} close={() => setOpen(false)} />
      )}
    </>
  );
}
function Builder({ prior, topic, close }) {
  const { state, lib, items, byId, run, busy, previewPlan, invoke } = useApp();
  const model =
    state.models.find(
      (m) => m.configured && m.id === lib.prefs?.models?.subject,
    ) || state.models.find((m) => m.id === state.active);
  const sources = prior?.blocks?.find((b) => b.type === "reference")?.ids;
  const [title, setTitle] = useState(prior?.title || ""),
    [search, setSearch] = useState(""),
    [instructions, setInstructions] = useState(
      prior?.source === "我的专题" ? prior.body : "",
    );
  const [selected, setSelected] = useState(sources || []),
    [error, setError] = useState(""),
    [useAI, setAI] = useState(!!model);
  const ordered = [
    ...new Set([
      ...(topic
        ? items.filter((x) => x.topics.includes(topic)).map((x) => x.id)
        : []),
      ...lib.saved,
      ...(lib.kept || []),
      ...lib.history,
      ...items.map((x) => x.id),
    ]),
  ];
  const list = ordered
    .map((id) => byId.get(id))
    .filter(
      (x) =>
        x &&
        x.id !== prior?.id &&
        [x.title, ...(x.aliases || []), ...x.topics].some((t) =>
          t.toLowerCase().includes(search.trim().toLowerCase()),
        ),
    )
    .slice(0, 80);
  function toggle(id) {
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id));
    else if (selected.length < 24) setSelected([...selected, id]);
    else return setError("一次最多选 24 份材料");
    setError("");
  }
  function move(i, dir) {
    const ids = [...selected];
    ids.splice(i + dir, 0, ...ids.splice(i, 1));
    setSelected(ids);
  }
  async function build() {
    setError("");
    try {
      const plan = await run(
        {
          mode: "subject",
          title,
          ids: selected,
          prior: prior?.id,
          instructions,
          useAI,
        },
        "subject",
      );
      if (plan.skipped) {
        setError("与已收录的专题相同");
        return;
      }
      close();
      previewPlan({ ...plan, subject: true, assisted: useAI });
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <Modal
      title={prior ? "补充专题" : "创建专题"}
      close={() => {
        if (!busy) close();
      }}
      wide
    >
      <fieldset disabled={!!busy} className="builder">
        <input
          aria-label="专题名称"
          maxLength={120}
          placeholder="专题名称"
          value={title}
          disabled={!!prior}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Find
          value={search}
          set={setSearch}
          placeholder="按标题、别名或专题查找材料"
        />
        <div className="materialList">
          {list.map((x) => (
            <button
              key={x.id}
              aria-pressed={selected.includes(x.id)}
              onClick={() => toggle(x.id)}
            >
              {selected.includes(x.id) ? <Check /> : <Plus />}
              <span>{x.title}</span>
              <small>{x.topics[0]}</small>
            </button>
          ))}
          {!list.length && <Empty>没有匹配的材料</Empty>}
        </div>
        <small>已选 {selected.length} / 24 · 可调整阅读顺序</small>
        {!!selected.length && (
          <div className="chosenList">
            {selected.map((id, i) => (
              <div key={id} className="row">
                <span>
                  {i + 1}. {byId.get(id)?.title || "内容已移除"}
                </span>
                <Icon label="上移" disabled={!i} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Icon>
                <Icon
                  label="下移"
                  disabled={i === selected.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </Icon>
                <Icon label="移出专题" onClick={() => toggle(id)}>
                  <X />
                </Icon>
              </div>
            ))}
          </div>
        )}
        {model && (
          <label className="check">
            <input
              type="checkbox"
              checked={useAI}
              onChange={(e) => setAI(e.target.checked)}
            />
            使用 {model.model} 整理专题
          </label>
        )}
        <textarea
          aria-label="专题说明"
          maxLength={2000}
          placeholder={
            useAI
              ? "例如，按时间线串起这些事件，标出关键分歧。"
              : "写下专题引言（选填）"
          }
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
        <small>
          {useAI
            ? "会发送所选条目的标题、日期、来源、摘要和正文前 2500 字，原文附件不会发送。"
            : "按所选顺序组成阅读清单，保留每篇材料的入口。"}
        </small>
      </fieldset>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="footer row">
        {busy === "subject" ? (
          <button className="link" onClick={() => invoke("cancel")}>
            停止整理
          </button>
        ) : (
          <button className="link" onClick={close}>
            取消
          </button>
        )}
        <button
          className="primary"
          disabled={!!busy || !title.trim() || !selected.length}
          onClick={build}
        >
          {busy === "subject" ? "整理中…" : "预览专题"}
        </button>
      </div>
    </Modal>
  );
}
export function PreviewBlocks({ item }) {
  const { byId } = useApp();
  return item.blocks?.map((b, i) => (
    <section className="previewBlock" key={i}>
      <b>{b.title}</b>
      {b.points?.map((p, j) => (
        <p key={j}>
          {p.when}
          {p.end ? " — " + p.end : ""}　{p.label}
          {p.detail ? " · " + p.detail : ""}
        </p>
      ))}
      {b.rows?.map((r, j) => (
        <p key={j}>{r.join("　|　")}</p>
      ))}
      {b.ids?.map((id, j) => (
        <p key={j}>
          {j + 1}. {byId.get(id)?.title || id}
        </p>
      ))}
    </section>
  ));
}
