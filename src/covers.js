import { useEffect, useState } from "react";
import { asset, offline, mobile } from "./portable";
const originals = new Set(["bell", "m87", "rates", "protein", "ligo"]);
const themes = [
  [/黎曼|数学|物理|量子|算法/, [2]],
  [/安全|漏洞|黑客|攻击|隐私|窃取|监控|加密/, [13]],
  [/芯片|半导体|英伟达|算力|GPU|数据中心/i, [5]],
  [/卫星|火箭|航天|太空|SpaceX/i, [12]],
  [/海峡|货轮|货船|航运|港口|油轮|海运/, [10]],
  [/停火|和平|和谈|人道/, [11]],
  [/国会|参议院|众议院|白宫|美国总统/, [9]],
  [/融资|收购|经济|货币|财报|估值|股价|亏损|营收/, [14, 4]],
  [/颁奖|Awards|大会|GDC|展会|演出/i, [7]],
  [/天国：|开放世界|奇幻|角色扮演/, [3]],
  [/游戏|Steam|PlayStation|Xbox|任天堂/i, [6, 3, 7]],
  [/Grok|xAI/i, [0]],
  [/Chat 与 Cowork|对话|语音|翻译/, [1]],
  [/医疗|健康|气候|生物|卫生|环境/, [15]],
  [/国际|外交|战争|军事|总统|社会/, [8, 4, 11]],
  [/AI|智能|模型|Claude|Gemini|GPT/i, [1, 2, 5, 0]],
];
function theme(x) {
  const text = [x.title, ...x.topics].join(" ");
  const choices = themes.find(([pattern]) => pattern.test(text))?.[1] || [
    4, 8, 15, 12,
  ];
  let n = 0;
  for (const c of x.id) n = (31 * n + c.charCodeAt(0)) >>> 0;
  return choices[n % choices.length];
}
export function useCover(x, thumbnail = false) {
  const original = originals.has(x?.id);
  const media = x?.reading?.figures?.length ? x.reading.key : null;
  const show = !!media || original || x?.kind === "event" || !!x?.image;
  const key =
    media ||
    (show && !original && !x.image && x.url && !offline && !mobile
      ? x.url
      : null);
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    if (!key && !x?.image) return;
    let active = true;
    async function load() {
      const src =
        x.image ||
        (media
          ? await window.iw?.call("readingImage", {
              key: media,
              index: 0,
              thumbnail,
            })
          : await window.iw?.call("cachedCover", key));
      if (!active || !src) return;
      const img = new Image();
      img.src = src;
      await img.decode();
      if (active) setLoaded({ key: key || x.image, src });
    }
    load().catch(() => {});
    return () => {
      active = false;
    };
  }, [key, media, x?.reading?.figures?.[0]?.hash, x?.image, thumbnail]);
  if (!show) return null;
  const src = loaded && loaded.key === (key || x.image) ? loaded.src : null;
  return {
    src:
      src ||
      asset(original ? "./" + x.id + ".webp" : "./news-" + theme(x) + ".webp"),
    label: src
      ? x.image
        ? x.imageCredit || x.source || "供稿配图"
        : "原文配图 · " + x.source
      : original
        ? "iWonder 原创示意图"
        : "iWonder · 主题插画",
  };
}
