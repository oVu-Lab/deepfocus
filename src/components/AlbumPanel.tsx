import { useEffect, useState } from "react";
import { BODIES, N, fmtKm } from "../data/bodies";
import { updateSave, useSave } from "../game/save";
import { Drawer } from "./Panels";
import { PostcardArt } from "./Postcard";

export function AlbumPanel({ onClose, focusId }: { onClose: () => void; focusId?: string | null }) {
  const unlockedAt = useSave((s) => s.unlockedAt);
  const [openId, setOpenId] = useState<string | null>(focusId ?? null);
  const [flipped, setFlipped] = useState(false);
  const count = Math.min(N, Object.keys(unlockedAt).length);

  useEffect(() => {
    updateSave({ seenCards: count });
  }, [count]);

  useEffect(() => {
    if (focusId) {
      setOpenId(focusId);
      setFlipped(false);
    }
  }, [focusId]);

  const open = BODIES.find((b) => b.id === openId);
  const idxOf = (id: string) => BODIES.findIndex((b) => b.id === id);

  if (open && unlockedAt[open.id]) {
    const date = new Date(unlockedAt[open.id]).toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
    // 抵达该天体的累计里程（按航线折算）
    const i = idxOf(open.id);
    const cum = BODIES.slice(1, i + 1).reduce((a, b) => a + b.legKm, 0);
    return (
      <Drawer title="明信片" onClose={onClose}>
        <button onClick={() => { setOpenId(null); setFlipped(false); }} className="mb-3 text-[12px] text-[#8795a3] transition hover:text-[#cfd8e0]">
          ← 返回图鉴
        </button>
        <div className="flip-wrap">
          <button
            className={`flip ${flipped ? "is-flipped" : ""}`}
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? "翻到正面" : "翻到背面"}
          >
            <div className="flip-face">
              <PostcardArt kind={open.id} />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-8 text-left">
                <span className="text-[13px] tracking-widest text-[#e1e7ee]">{open.name}</span>
                <span className="text-[11px] text-[#aab6c2]">{open.tagline}</span>
              </div>
            </div>
            <div className="flip-face flip-back">
              <div className="flex h-full flex-col justify-between p-4 text-left">
                <div className="flex items-start justify-between">
                  <span className="text-[11px] tracking-widest text-[#8a7b66]">深空货运 · 明信片</span>
                  <span className="rounded-sm border border-[#8a7b66]/50 px-1.5 py-0.5 text-[10px] text-[#a18f76]">{open.station}</span>
                </div>
                <p className="text-[14px] leading-[1.9] text-[#d7cdbd]">{open.blurb}</p>
                <div className="text-[11px] leading-relaxed text-[#8a7b66]">
                  抵达于 {date}
                  <br />
                  折算航程 {i === 0 ? "起点" : fmtKm(cum)}
                </div>
              </div>
            </div>
          </button>
        </div>
        <p className="mt-3 text-center text-[11.5px] text-[#667480]">点击明信片，翻到背面读一读</p>
      </Drawer>
    );
  }

  return (
    <Drawer title="明信片图鉴" onClose={onClose}>
      <p className="mb-3 text-[12px] leading-relaxed text-[#76848f]">
        每抵达一个新的天体，就会收到一张明信片。已收集 {count} / {N}
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        {BODIES.map((b) => {
          const got = !!unlockedAt[b.id];
          return (
            <button
              key={b.id}
              disabled={!got}
              onClick={() => {
                setOpenId(b.id);
                setFlipped(false);
              }}
              className="group text-left disabled:cursor-default"
              aria-label={got ? `查看${b.name}明信片` : "尚未解锁"}
            >
              <div className={`aspect-[8/5] overflow-hidden rounded-lg border transition ${got ? "border-white/10 group-hover:border-[#8fb0c9]/40" : "border-white/[0.05]"}`}>
                <PostcardArt kind={b.id} locked={!got} />
              </div>
              <div className={`mt-1 px-0.5 text-[12px] ${got ? "text-[#aebac5]" : "text-[#4f5b66]"}`}>{got ? b.name : "尚未抵达"}</div>
            </button>
          );
        })}
      </div>
    </Drawer>
  );
}
