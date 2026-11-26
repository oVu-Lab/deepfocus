import { useEffect, useState } from "react";
import { BODIES, N } from "../data/bodies";
import { updateSave, useSave } from "../game/save";
import { BODY_TEXT, UI, fmtKmLocalized } from "../i18n";
import { Drawer } from "./Panels";
import { PostcardArt } from "./Postcard";

export function AlbumPanel({ onClose, focusId }: { onClose: () => void; focusId?: string | null }) {
  const unlockedAt = useSave((s) => s.unlockedAt);
  const lang = useSave((s) => s.lang);
  const t = UI[lang];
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
    const bt = BODY_TEXT[open.id][lang];
    const date = new Date(unlockedAt[open.id]).toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
    const i = idxOf(open.id);
    const cum = BODIES.slice(1, i + 1).reduce((a, b) => a + b.legKm, 0);
    return (
      <Drawer title={t.postcardTitle} onClose={onClose}>
        <button onClick={() => { setOpenId(null); setFlipped(false); }} className="mb-3 text-[12px] text-[#8795a3] transition hover:text-[#cfd8e0]">
          {t.backToAlbum}
        </button>
        <div className="flip-wrap">
          <button
            className={`flip ${flipped ? "is-flipped" : ""}`}
            onClick={() => setFlipped((f) => !f)}
            aria-label={flipped ? t.flipToFront : t.flipToBack}
          >
            <div className="flip-face">
              <PostcardArt kind={open.id} />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/60 to-transparent px-3 pb-2 pt-8 text-left">
                <span className="shrink-0 text-[13px] tracking-widest text-[#e1e7ee]">{bt.name}</span>
                <span className="text-right text-[11px] leading-tight text-[#aab6c2]">{bt.tagline}</span>
              </div>
            </div>
            <div className="flip-face flip-back">
              <div className="flex h-full flex-col justify-between gap-1.5 p-3.5 text-left">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[9.5px] leading-tight tracking-[0.12em] text-[#8a7b66]">{t.postcardHeader}</span>
                  <span className="shrink-0 rounded-sm border border-[#8a7b66]/50 px-1.5 py-0.5 text-[9.5px] leading-tight text-[#a18f76]">{bt.station}</span>
                </div>
                <p className="text-[12.5px] leading-[1.6] text-[#d7cdbd]">{bt.blurb}</p>
                <div className="text-[10.5px] leading-snug text-[#8a7b66]">
                  {t.arrivedOn(date)}
                  <br />
                  {t.routeDist(i === 0 ? t.originLabel : fmtKmLocalized(cum, lang))}
                </div>
              </div>
            </div>
          </button>
        </div>
        <p className="mt-3 text-center text-[11.5px] text-[#667480]">{t.flipHint}</p>
      </Drawer>
    );
  }

  return (
    <Drawer title={t.albumTitle} onClose={onClose}>
      <p className="mb-3 text-[12px] leading-relaxed text-[#76848f]">
        {t.albumDesc(count, N)}
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        {BODIES.map((b) => {
          const got = !!unlockedAt[b.id];
          const bt = BODY_TEXT[b.id][lang];
          return (
            <button
              key={b.id}
              disabled={!got}
              onClick={() => {
                setOpenId(b.id);
                setFlipped(false);
              }}
              className="group text-left disabled:cursor-default"
              aria-label={got ? t.viewPostcardAria(bt.name) : t.lockedAria}
            >
              <div className={`aspect-[8/5] overflow-hidden rounded-lg border transition ${got ? "border-white/10 group-hover:border-[#8fb0c9]/40" : "border-white/[0.05]"}`}>
                <PostcardArt kind={b.id} locked={!got} />
              </div>
              <div className={`mt-1 px-0.5 text-[12px] ${got ? "text-[#aebac5]" : "text-[#4f5b66]"}`}>{got ? bt.name : t.lockedLabel}</div>
            </button>
          );
        })}
      </div>
    </Drawer>
  );
}
