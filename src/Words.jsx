import React, { useState } from "react";
import { BookMarked, Volume2, ArrowUpRight } from "lucide-react";
import { useApp, Modal, Icon, Empty } from "./shared";
import { offline, mobile } from "./portable";
import data from "./lexicon.json?raw";
let dictionary;
const irregular = {
  fell: "fall",
  fallen: "fall",
  grown: "grow",
  grew: "grow",
  got: "get",
  was: "be",
  were: "be",
  are: "be",
  is: "be",
  made: "make",
  had: "have",
  has: "have",
  bought: "buy",
  went: "go",
  children: "child",
  thought: "think",
  wrote: "write",
  written: "write",
  better: "good",
  took: "take",
  brought: "bring",
};
function find(term) {
  dictionary ??= JSON.parse(data);
  const word = term.toLowerCase().trim();
  const stem = word.replace(/(ing|ed)$/, "");
  const candidates = [
    irregular[word],
    word,
    word.replace(/ies$/, "y"),
    word.replace(/s$/, ""),
    word.replace(/es$/, ""),
    stem,
    stem + "e",
    stem.replace(/(.)\1$/, "$1"),
  ];
  for (const name of candidates)
    if (name && Object.hasOwn(dictionary, name))
      return { name, entry: dictionary[name] };
  return { name: word, entry: [] };
}
export function Dictionary({ word, close }) {
  const { lib, patch, byId, go, invoke, notice, ask, state } = useApp();
  const { ref, quote } = word,
    x = byId.get(ref);
  const term =
    word.word
      .replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "")
      .trim()
      .slice(0, 120) || word.word.slice(0, 120);
  const {
    name,
    entry: [sound, cn, en],
  } = find(term);
  const saved = (lib.words || []).find(
    (w) => w.word.toLowerCase() === term.toLowerCase() && w.ref === ref,
  );
  function speak() {
    if (state.native) return invoke("speak", term);
    if (!window.speechSynthesis) return notice("设备没有可用的语音引擎");
    const utterance = new SpeechSynthesisUtterance(term);
    utterance.lang = "en-US";
    utterance.rate = 0.88;
    utterance.onerror = () => notice("无法发音，请检查英语语音包");
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }
  return (
    <Modal title="英汉词典" close={close}>
      <div className="row wordTitle">
        <h2>{term}</h2>
        <Icon label="发音" onClick={speak}>
          <Volume2 />
        </Icon>
      </div>
      <small>
        {name !== term.toLowerCase() && cn ? "原形 " + name + "　" : ""}
        {sound && "/" + sound + "/"}
      </small>
      <p className="definition">
        {cn || "本地词典未收录这个词组，可结合上下文提问。"}
      </p>
      {en && (
        <details className="definitions">
          <summary>英文释义</summary>
          <small className="pre">{en}</small>
        </details>
      )}
      {quote && <blockquote>{quote}</blockquote>}
      {x && (
        <button
          className="link"
          onClick={() => {
            close();
            go(ref, "read", false, quote);
          }}
        >
          {x.title}
          <ArrowUpRight />
        </button>
      )}
      <div className="actions wrap footer">
        <button
          className="primary"
          onClick={() => {
            patch({
              words: saved
                ? lib.words.filter((w) => w.id !== saved.id)
                : [
                    {
                      id: crypto.randomUUID(),
                      word: term,
                      ref,
                      quote: quote || "",
                      time: Date.now(),
                    },
                    ...(lib.words || []),
                  ],
            });
            notice(saved ? "已从生词本移除" : "已加入书架 · 生词本");
          }}
        >
          <BookMarked />
          {saved ? "移出生词本" : "加入生词本"}
        </button>
        {!offline && (
          <button
            className="soft"
            onClick={() => {
              close();
              ask(
                x,
                quote || term,
                "「" +
                  term +
                  "」在这里是什么意思？请给出词性、搭配和整句译文。",
              );
            }}
          >
            语境释义
          </button>
        )}
        {!offline && !mobile && (
          <button className="link" onClick={() => invoke("dictionary", term)}>
            欧路词典
            <ArrowUpRight />
          </button>
        )}
      </div>
      <small>本地释义来自 ECDICT · MIT</small>
    </Modal>
  );
}
export function WordList({ q }) {
  const { lib, lookup, byId } = useApp();
  const list = (lib.words || []).filter((w) =>
    (w.word + w.quote).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      {/^[a-z][a-z' -]{0,89}$/i.test(q.trim()) && (
        <button
          className="file"
          onClick={() => lookup({ word: q.trim(), quote: "" })}
        >
          查本地词典 · {q.trim()}
          <ArrowUpRight />
        </button>
      )}
      {list.length ? (
        list.map((w) => (
          <button className="noteLine" key={w.id} onClick={() => lookup(w)}>
            <b>{w.word}</b>
            <small>{byId.get(w.ref)?.title}</small>
            <p>{w.quote}</p>
          </button>
        ))
      ) : (
        <Empty>
          {q
            ? "生词本里没有匹配的记录"
            : "选中英文查词，或在上方输入单词。保存后可在这里回顾原句。"}
        </Empty>
      )}
    </>
  );
}
